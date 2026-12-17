import crypto from "node:crypto";
import type { RouterClient, RouterProfile } from "@/lib/router/types";
import {
  computeFactsFingerprint,
  MUTATION_RUN_LEASE_TTL_MS,
  READ_RUN_LEASE_TTL_MS,
} from "./facts-fingerprint";
import { sanitizeRouterErrorForUser } from "./error-sanitizer";
import {
  compileAndApplyPlan,
  DemoSimulatedFailureError,
} from "./compiler";
import { toProposalView, toSessionView } from "./orchestrator";
import {
  executeOrderedRollback,
  executeSandboxReset,
  type SandboxResetResult,
} from "./rollback";
import type { RouterLockStore } from "./router-lock";
import type {
  AppliedResourceRecord,
  ChangeProposalView,
  RollbackReport,
  RouterFacts,
  SessionView,
  SseEventName,
  SseEventPayloadMap,
  VerificationReport,
} from "./schemas";
import type {
  SessionStore,
  StoredProposalRecord,
  StoredSessionRecord,
} from "./session-store";
import type { SseEmitter } from "./sse";
import { runConfigVerification } from "./verifier";

function safeEmit(emit: SseEmitter): SseEmitter {
  return <E extends SseEventName>(event: E, data: SseEventPayloadMap[E]) => {
    try {
      emit(event, data);
    } catch {
      // Browser SSE connection may disconnect/refresh mid-apply;
      // backend MUST continue to safe completion or rollback.
    }
  };
}

async function readFreshStructuralFacts(
  routerClient: RouterClient,
  baselineFacts: RouterFacts | null
): Promise<RouterFacts> {
  const facts: RouterFacts = {};
  const tasks: Promise<void>[] = [];

  if (!baselineFacts || baselineFacts.topology) {
    tasks.push(
      routerClient.getTopology().then((topology) => {
        facts.topology = topology;
      })
    );
  }
  if (!baselineFacts || baselineFacts.ipAndDhcp) {
    tasks.push(
      routerClient.getIpAndDhcp().then((ipAndDhcp) => {
        facts.ipAndDhcp = ipAndDhcp;
      })
    );
  }
  if (!baselineFacts || baselineFacts.securityAndQos) {
    tasks.push(
      routerClient.getSecurityAndQos().then((securityAndQos) => {
        facts.securityAndQos = securityAndQos;
      })
    );
  }

  await Promise.all(tasks);
  return facts;
}

export type ApprovePrecheckResult =
  | {
      ok: true;
      proposal: StoredProposalRecord;
      leaseRunId: string;
    }
  | {
      ok: false;
      statusCode: number;
      code: string;
      error: string;
    };

/**
 * Synchronous 3-layer pre-apply guard run BEFORE opening SSE stream:
 * 1) Active AWAIT_APPROVAL proposal + backend-enforced 2nd confirm (HTTP 400)
 * 2) MUTATION run lease + atomic router_locks (HTTP 409 ROUTER_LOCKED)
 * 3) Pre-apply TTL + RouterOS facts_fingerprint drift check (HTTP 409 ROUTER_STATE_DRIFT)
 * 4) Optimistic CAS (version + idempotencyKey -> APPLYING)
 */
async function acquireMutationLocks(params: {
  sessionId: string;
  routerTarget: RouterProfile["id"];
  userId: string;
  store: SessionStore;
  lockStore: RouterLockStore;
}): Promise<
  | { ok: true; leaseRunId: string }
  | { ok: false; statusCode: number; code: string; error: string }
> {
  const lease = await params.store.acquireRunLease(
    params.sessionId,
    "MUTATION",
    MUTATION_RUN_LEASE_TTL_MS
  );
  if (!lease.acquired || !lease.runId) {
    return {
      ok: false,
      statusCode: 409,
      code: "SESSION_BUSY",
      error:
        "Sesi ini sedang menjalankan proses lain. Tunggu hingga selesai sebelum melanjutkan.",
    };
  }

  const lock = await params.lockStore.acquire(
    params.routerTarget,
    params.sessionId,
    params.userId
  );
  if (!lock.acquired) {
    await params.store.releaseRunLease(params.sessionId, lease.runId);
    return {
      ok: false,
      statusCode: 409,
      code: "ROUTER_LOCKED",
      error:
        "Router target sedang dikonfigurasi oleh sesi lain. Tunggu beberapa saat lalu coba lagi.",
    };
  }

  return { ok: true, leaseRunId: lease.runId };
}

export async function precheckAndAcquireApply(params: {
  session: StoredSessionRecord;
  profile: RouterProfile;
  userId: string;
  secondConfirm: boolean;
  expectedVersion?: number;
  idempotencyKey?: string;
  routerClient: RouterClient;
  store: SessionStore;
  lockStore: RouterLockStore;
}): Promise<ApprovePrecheckResult> {
  const {
    session,
    profile,
    userId,
    secondConfirm,
    expectedVersion,
    idempotencyKey,
    routerClient,
    store,
    lockStore,
  } = params;

  // Check duplicate idempotencyKey BEFORE taking any lock or touching the router
  if (idempotencyKey) {
    const duplicate = await store.findProposalByIdempotencyKey(
      session.id,
      idempotencyKey
    );
    if (duplicate) {
      return {
        ok: false,
        statusCode: 409,
        code: "PROPOSAL_CONFLICT",
        error: "Permintaan eksekusi ini sudah diproses sebelumnya.",
      };
    }
  }

  const activeProposal = await store.getActiveProposalForSession(session.id);
  if (
    !activeProposal ||
    activeProposal.status !== "AWAIT_APPROVAL" ||
    !activeProposal.plan ||
    !activeProposal.validation ||
    !activeProposal.validation.valid
  ) {
    return {
      ok: false,
      statusCode: 409,
      code: "NO_PENDING_PROPOSAL",
      error:
        "Tidak ada rencana valid yang siap diterapkan pada sesi ini. Susun atau perbarui rencana terlebih dahulu.",
    };
  }

  // Check expectedVersion BEFORE taking router_locks or calling RouterOS
  if (
    expectedVersion !== undefined &&
    activeProposal.version !== expectedVersion
  ) {
    return {
      ok: false,
      statusCode: 409,
      code: "PROPOSAL_CONFLICT",
      error:
        "Rencana sudah diperbarui ke versi lebih baru. Tinjau ulang sebelum menerapkan.",
    };
  }

  // Layer 1: Backend-enforced 2nd confirmation for HIGH RISK plans
  if (activeProposal.validation.requiresSecondConfirm && !secondConfirm) {
    return {
      ok: false,
      statusCode: 400,
      code: "SECOND_CONFIRM_REQUIRED",
      error:
        "Rencana memuat perubahan berisiko tinggi (HIGH RISK). Centang konfirmasi pemahaman risiko terlebih dahulu.",
    };
  }

  // Layer 2: Acquire MUTATION run lease + atomic router_locks (3m TTL)
  const locks = await acquireMutationLocks({
    sessionId: session.id,
    routerTarget: profile.id,
    userId,
    store,
    lockStore,
  });
  if (!locks.ok) {
    return locks;
  }
  const leaseRunId = locks.leaseRunId;

  // Layer 3: Pre-Apply TTL + Facts Fingerprint Drift Check (0 LLM calls)
  try {
    const now = new Date();
    const isExpired =
      Boolean(activeProposal.expiresAt) &&
      (activeProposal.expiresAt as Date).getTime() < now.getTime();

    let isDrifted = false;
    if (!isExpired && activeProposal.factsFingerprint) {
      const freshFacts = await readFreshStructuralFacts(
        routerClient,
        activeProposal.routerFacts
      );
      const freshFingerprint = computeFactsFingerprint(freshFacts);
      isDrifted = freshFingerprint !== activeProposal.factsFingerprint;
    }

    if (isExpired || isDrifted) {
      const reason = isExpired
        ? "Rencana konfigurasi sudah kedaluwarsa (lebih dari 15 menit). Periksa ulang router untuk menyusun rencana terbaru."
        : "Konfigurasi router berubah di luar RForge sejak rencana disusun. Periksa ulang router sebelum menerapkan perubahan.";

      await store.updateProposal(activeProposal.id, { status: "STALE" });
      await store.updateSession(session.id, {
        status: "STALE",
        activeProposalId: null,
      });
      await store.appendMessage({
        sessionId: session.id,
        proposalId: activeProposal.id,
        role: "system",
        kind: "system_notice",
        payload: { text: reason },
      });
      await store.appendAuditLog({
        sessionId: session.id,
        phase: "APPROVE",
        toolName: "pre_apply_drift_check",
        summary: reason,
        payload: { isExpired, isDrifted },
        status: "warning",
      });

      await lockStore.release(profile.id, session.id);
      await store.releaseRunLease(session.id, leaseRunId);

      return {
        ok: false,
        statusCode: 409,
        code: "ROUTER_STATE_DRIFT",
        error: reason,
      };
    }

    // Layer 4: Optimistic CAS (AWAIT_APPROVAL + version -> APPLYING)
    const cas = await store.compareAndSwapProposalForApply({
      proposalId: activeProposal.id,
      expectedVersion,
      idempotencyKey: idempotencyKey ?? null,
    });

    if (!cas.ok) {
      await lockStore.release(profile.id, session.id);
      await store.releaseRunLease(session.id, leaseRunId);

      const error =
        cas.reason === "duplicate_key"
          ? "Permintaan eksekusi ini sudah diproses sebelumnya."
          : cas.reason === "version_mismatch"
            ? "Rencana sudah diperbarui ke versi lebih baru. Tinjau ulang sebelum menerapkan."
            : "Status rencana berubah sebelum eksekusi dimulai.";

      return {
        ok: false,
        statusCode: 409,
        code: "PROPOSAL_CONFLICT",
        error,
      };
    }

    return {
      ok: true,
      proposal: cas.proposal,
      leaseRunId,
    };
  } catch (err) {
    await lockStore.release(profile.id, session.id);
    await store.releaseRunLease(session.id, leaseRunId);
    return {
      ok: false,
      statusCode: 503,
      code: "ROUTER_UNREACHABLE",
      error: sanitizeRouterErrorForUser(
        err,
        "Router tidak dapat dijangkau sebelum eksekusi. Pastikan perangkat aktif lalu coba lagi."
      ),
    };
  }
}

/**
 * Executes APPLY -> VERIFY (or Ordered Auto-Rollback on failure/hard-fail/demo simulation).
 * Always releases router_locks and MUTATION run lease in `finally`, even if client disconnects.
 */
export async function executeApprovedApply(params: {
  session: StoredSessionRecord;
  proposal: StoredProposalRecord;
  leaseRunId: string;
  profile: RouterProfile;
  secondConfirm: boolean;
  simulateFailureLastStep: boolean;
  routerClient: RouterClient;
  store: SessionStore;
  lockStore: RouterLockStore;
  emit: SseEmitter;
}): Promise<StoredSessionRecord> {
  const {
    session,
    proposal,
    leaseRunId,
    profile,
    secondConfirm,
    simulateFailureLastStep,
    routerClient,
    store,
    lockStore,
  } = params;

  const emit = safeEmit(params.emit);
  const plan = proposal.plan!;
  const validation = proposal.validation!;
  const appliedResources: AppliedResourceRecord[] = [];

  try {
    await store.appendAuditLog({
      sessionId: session.id,
      phase: "APPROVE",
      toolName: secondConfirm ? "second_confirm" : "approve_plan",
      summary: secondConfirm
        ? "Teknisi menyetujui rencana dengan konfirmasi kedua HIGH RISK."
        : "Teknisi menyetujui rencana konfigurasi.",
      payload: {
        proposalId: proposal.id,
        version: proposal.version,
        simulateFailureLastStep,
      },
      status: "ok",
    });

    await store.updateSession(session.id, {
      status: "APPLYING",
      appliedResources: [],
      verification: null,
    });
    emit("phase_changed", {
      phase: "APPLYING",
      message: "Menerapkan konfigurasi ke router...",
    });

    const persistResource = async (record: AppliedResourceRecord) => {
      appliedResources.push(record);
      await store.updateProposal(proposal.id, {
        appliedResources: [...appliedResources],
      });
      await store.updateSession(session.id, {
        appliedResources: [...appliedResources],
      });
      await store.appendAuditLog({
        sessionId: session.id,
        phase: "APPLY",
        toolName: "apply_step",
        summary: `Menerapkan ${record.label}.`,
        payload: {
          stepId: record.stepId,
          menu: record.menu,
          kind: record.kind,
          rollbackRank: record.rollbackRank,
        },
        status: "ok",
      });
    };

    try {
      await compileAndApplyPlan({
        sessionId: session.id,
        profile,
        plan,
        validation,
        routerClient,
        simulateFailureLastStep,
        onResourceApplied: persistResource,
        onStepProgress: (event) => {
          emit("step_applied", event);
        },
      });
    } catch (applyErr) {
      const isDemoSim = applyErr instanceof DemoSimulatedFailureError;
      const reason = isDemoSim
        ? applyErr.message
        : sanitizeRouterErrorForUser(
            applyErr,
            "Terjadi kegagalan saat menerapkan konfigurasi ke router."
          );

      return await runAutoRollbackAndFinalize({
        session,
        proposal,
        profile,
        appliedResources,
        triggeredBy: isDemoSim ? "demo_simulation" : "auto",
        reason,
        routerClient,
        store,
        emit,
      });
    }

    // === VERIFY PHASE (4 automated checks) ===
    await store.updateProposal(proposal.id, { status: "VERIFYING" });
    await store.updateSession(session.id, { status: "VERIFYING" });
    emit("phase_changed", {
      phase: "VERIFYING",
      message: "Memverifikasi pengaturan & koneksi internet...",
    });

    const verification = await runConfigVerification({
      sessionId: session.id,
      profile,
      plan,
      validation,
      appliedResources,
      routerClient,
    });

    await store.appendAuditLog({
      sessionId: session.id,
      phase: "VERIFY",
      toolName: "config_verifier",
      summary: `Pengujian koneksi selesai: ${verification.passedCount}/${verification.totalCount} berhasil (${verification.overall}).`,
      payload: {
        overall: verification.overall,
        passedCount: verification.passedCount,
        totalCount: verification.totalCount,
      },
      status:
        verification.overall === "pass"
          ? "ok"
          : verification.overall === "warning"
            ? "warning"
            : "error",
    });

    // Hard Failure -> Ordered Auto-Rollback!
    if (verification.overall === "hard_fail") {
      const failedCheck = verification.checks.find(
        (c) => c.severity === "hard" && c.status === "fail"
      );
      const reason = failedCheck
        ? `Verifikasi gagal (${failedCheck.title}): ${failedCheck.detail}`
        : "Verifikasi pengaturan di router gagal. Memulai Auto-Rollback.";

      return await runAutoRollbackAndFinalize({
        session,
        proposal,
        profile,
        appliedResources,
        triggeredBy: "auto",
        reason,
        verification,
        routerClient,
        store,
        emit,
      });
    }

    // PASS or EXTERNAL WARNING (keep config intact!)
    const finalStatus =
      verification.overall === "pass" ? "DONE" : "DONE_WITH_WARNING";

    const updatedProposal = await store.updateProposal(proposal.id, {
      status: finalStatus,
      appliedResources,
      verification,
    });

    const summaryText =
      finalStatus === "DONE"
        ? `Pengaturan pada ${profile.label} sudah aktif dan lulus seluruh pengujian koneksi (${verification.passedCount} dari ${verification.totalCount} berhasil).`
        : `Pengaturan pada ${profile.label} sudah aktif, namun ada peringatan koneksi eksternal (${verification.passedCount} dari ${verification.totalCount} pengujian berhasil). Anda dapat mencoba Uji Ulang atau Batalkan Konfigurasi.`;

    await store.appendMessage({
      sessionId: session.id,
      proposalId: proposal.id,
      role: "assistant",
      kind: "system_notice",
      payload: {
        text: summaryText,
        verification,
      },
    });

    const updatedSession = await store.updateSession(session.id, {
      status: finalStatus,
      activeProposalId: null,
      appliedResources,
      verification,
    });

    emit("session_finished", {
      status: finalStatus,
      session: toSessionView(updatedSession, {
        activeProposal: updatedProposal,
      }),
      proposal: toProposalView(updatedProposal),
      verification,
      rollback: null,
      summaryText,
    });

    return updatedSession;
  } finally {
    await lockStore.release(profile.id, session.id);
    await store.releaseRunLease(session.id, leaseRunId);
  }
}

async function runAutoRollbackAndFinalize(params: {
  session: StoredSessionRecord;
  proposal: StoredProposalRecord;
  profile: RouterProfile;
  appliedResources: AppliedResourceRecord[];
  triggeredBy: "auto" | "manual" | "demo_simulation";
  reason: string;
  verification?: VerificationReport | null;
  routerClient: RouterClient;
  store: SessionStore;
  emit: SseEmitter;
}): Promise<StoredSessionRecord> {
  const {
    session,
    proposal,
    appliedResources,
    triggeredBy,
    reason,
    verification = null,
    routerClient,
    store,
    emit,
  } = params;

  await store.updateProposal(proposal.id, { status: "ROLLING_BACK" });
  await store.updateSession(session.id, { status: "ROLLING_BACK" });
  emit("phase_changed", {
    phase: "ROLLING_BACK",
    message: "Membatalkan perubahan secara terurut...",
  });
  emit("rollback_started", { triggeredBy, reason });

  const rollbackReport = await executeOrderedRollback({
    routerClient,
    resources: appliedResources,
    triggeredBy,
    reason,
    onStep: (step) => {
      emit("rollback_step", step);
    },
  });

  const finalStatus = rollbackReport.completed ? "ROLLED_BACK" : "FAILED";
  const summaryText = rollbackReport.completed
    ? `${reason} Seluruh ${rollbackReport.steps.length} perubahan berhasil dibatalkan dan router kembali ke kondisi semula.`
    : `${reason} Sebagian proses pembatalan mengalami kendala — periksa router secara langsung.`;

  await store.appendAuditLog({
    sessionId: session.id,
    phase: "ROLLBACK",
    toolName: "ordered_rollback",
    summary: summaryText,
    payload: {
      triggeredBy,
      completed: rollbackReport.completed,
      stepCount: rollbackReport.steps.length,
    },
    status: rollbackReport.completed ? "ok" : "error",
  });

  const updatedProposal = await store.updateProposal(proposal.id, {
    status: finalStatus,
    verification,
  });

  await store.appendMessage({
    sessionId: session.id,
    proposalId: proposal.id,
    role: "system",
    kind: "system_notice",
    payload: {
      text: summaryText,
      rollback: rollbackReport,
    },
  });

  const updatedSession = await store.updateSession(session.id, {
    status: finalStatus,
    activeProposalId: null,
    verification,
  });

  emit("session_finished", {
    status: finalStatus,
    session: toSessionView(updatedSession, { activeProposal: updatedProposal }),
    proposal: toProposalView(updatedProposal),
    verification,
    rollback: rollbackReport,
    summaryText,
  });

  return updatedSession;
}

async function resolveAppliedProposalForAction(
  store: SessionStore,
  sessionId: string,
  proposalId?: string
): Promise<StoredProposalRecord | null> {
  if (proposalId) {
    const found = await store.getProposalById(proposalId);
    if (found && found.sessionId === sessionId) return found;
    return null;
  }
  const all = await store.listProposalsForSession(sessionId);
  for (let i = all.length - 1; i >= 0; i--) {
    const p = all[i];
    if (p.status === "DONE" || p.status === "DONE_WITH_WARNING") {
      return p;
    }
  }
  return null;
}

export async function runRetestProposal(params: {
  session: StoredSessionRecord;
  profile: RouterProfile;
  proposalId?: string;
  routerClient: RouterClient;
  store: SessionStore;
}): Promise<
  | {
      ok: true;
      session: SessionView;
      proposal: ChangeProposalView;
      verification: VerificationReport;
    }
  | { ok: false; statusCode: number; error: string }
> {
  // Acquire READ run lease so concurrent rollback/mutation returns 409 instead of racing
  const lease = await params.store.acquireRunLease(
    params.session.id,
    "READ",
    READ_RUN_LEASE_TTL_MS
  );
  if (!lease.acquired || !lease.runId) {
    return {
      ok: false,
      statusCode: 409,
      error:
        "Sesi sedang menjalankan proses lain (seperti rollback atau eksekusi). Tunggu hingga selesai sebelum menguji ulang.",
    };
  }

  try {
    const proposal = await resolveAppliedProposalForAction(
      params.store,
      params.session.id,
      params.proposalId
    );

    if (
      !proposal ||
      !proposal.plan ||
      !proposal.validation ||
      (proposal.status !== "DONE" && proposal.status !== "DONE_WITH_WARNING")
    ) {
      return {
        ok: false,
        statusCode: 409,
        error: "Tidak ada konfigurasi aktif pada sesi ini untuk diuji ulang.",
      };
    }

    const verification = await runConfigVerification({
      sessionId: params.session.id,
      profile: params.profile,
      plan: proposal.plan,
      validation: proposal.validation,
      appliedResources: proposal.appliedResources,
      routerClient: params.routerClient,
    });

    const nextStatus =
      verification.overall === "pass" ? "DONE" : "DONE_WITH_WARNING";

    const updatedProposal = await params.store.updateProposal(proposal.id, {
      status: nextStatus,
      verification,
    });

    await params.store.appendAuditLog({
      sessionId: params.session.id,
      phase: "VERIFY",
      toolName: "retest_config",
      summary: `Uji ulang selesai: ${verification.passedCount}/${verification.totalCount} berhasil.`,
      payload: { overall: verification.overall },
      status:
        verification.overall === "pass"
          ? "ok"
          : verification.overall === "warning"
            ? "warning"
            : "error",
    });

    // Only update session projection status if no newer active proposal is currently open
    const activeProposal = await params.store.getActiveProposalForSession(
      params.session.id
    );
    const updatedSession = activeProposal
      ? params.session
      : await params.store.updateSession(params.session.id, {
          status: nextStatus,
          verification,
        });

    return {
      ok: true,
      session: toSessionView(updatedSession, {
        activeProposal: activeProposal ?? updatedProposal,
      }),
      proposal: toProposalView(updatedProposal)!,
      verification,
    };
  } finally {
    await params.store.releaseRunLease(params.session.id, lease.runId);
  }
}

export async function runManualRollback(params: {
  session: StoredSessionRecord;
  profile: RouterProfile;
  userId: string;
  proposalId?: string;
  routerClient: RouterClient;
  store: SessionStore;
  lockStore: RouterLockStore;
}): Promise<
  | {
      ok: true;
      session: SessionView;
      proposal: ChangeProposalView;
      rollback: RollbackReport;
      summaryText: string;
    }
  | { ok: false; statusCode: number; code: string; error: string }
> {
  const locks = await acquireMutationLocks({
    sessionId: params.session.id,
    routerTarget: params.profile.id,
    userId: params.userId,
    store: params.store,
    lockStore: params.lockStore,
  });
  if (!locks.ok) {
    return locks;
  }

  try {
    // Re-read & validate target proposal status AFTER acquiring MUTATION lease + router_locks
    const proposal = await resolveAppliedProposalForAction(
      params.store,
      params.session.id,
      params.proposalId
    );

    if (
      !proposal ||
      (proposal.status !== "DONE" && proposal.status !== "DONE_WITH_WARNING")
    ) {
      return {
        ok: false,
        statusCode: 409,
        code: "NO_ROLLBACK_TARGET",
        error:
          "Tidak ada konfigurasi aktif yang dapat dibatalkan pada sesi ini.",
      };
    }

    await params.store.updateProposal(proposal.id, { status: "ROLLING_BACK" });
    await params.store.updateSession(params.session.id, {
      status: "ROLLING_BACK",
    });

    const rollback = await executeOrderedRollback({
      routerClient: params.routerClient,
      resources: proposal.appliedResources,
      triggeredBy: "manual",
      reason: "Pembatalan konfigurasi (Rollback Manual) diminta oleh teknisi.",
    });

    const finalStatus = rollback.completed ? "ROLLED_BACK" : "FAILED";
    const summaryText = rollback.completed
      ? `Rollback manual berhasil. Seluruh ${rollback.steps.length} perubahan telah dicabut dari ${params.profile.label}.`
      : "Rollback manual selesai sebagian — periksa router secara langsung.";

    await params.store.appendAuditLog({
      sessionId: params.session.id,
      phase: "ROLLBACK",
      toolName: "manual_rollback",
      summary: summaryText,
      payload: {
        proposalId: proposal.id,
        completed: rollback.completed,
        stepCount: rollback.steps.length,
      },
      status: rollback.completed ? "ok" : "error",
    });

    await params.store.appendMessage({
      sessionId: params.session.id,
      proposalId: proposal.id,
      role: "system",
      kind: "system_notice",
      payload: { text: summaryText, rollback },
    });

    const updatedProposal = await params.store.updateProposal(proposal.id, {
      status: finalStatus,
    });
    const updatedSession = await params.store.updateSession(params.session.id, {
      status: finalStatus,
      activeProposalId: null,
    });

    return {
      ok: true,
      session: toSessionView(updatedSession, {
        activeProposal: updatedProposal,
      }),
      proposal: toProposalView(updatedProposal)!,
      rollback,
      summaryText,
    };
  } finally {
    await params.lockStore.release(params.profile.id, params.session.id);
    await params.store.releaseRunLease(params.session.id, locks.leaseRunId);
  }
}

export async function runResetSandbox(params: {
  profile: RouterProfile;
  userId: string;
  routerClient: RouterClient;
  lockStore: RouterLockStore;
}): Promise<
  | { ok: true; result: SandboxResetResult }
  | { ok: false; statusCode: number; code: string; error: string }
> {
  if (!params.profile.isSandbox) {
    return {
      ok: false,
      statusCode: 400,
      code: "NOT_SANDBOX",
      error:
        "Reset Sandbox hanya diizinkan pada router sandbox (CHR / Mock), bukan perangkat produksi fisik.",
    };
  }

  const syntheticSessionId = crypto.randomUUID();
  const lock = await params.lockStore.acquire(
    params.profile.id,
    syntheticSessionId,
    params.userId
  );
  if (!lock.acquired) {
    return {
      ok: false,
      statusCode: 409,
      code: "ROUTER_LOCKED",
      error:
        "Router sandbox sedang dipakai oleh proses lain. Tunggu sebentar lalu coba lagi.",
    };
  }

  try {
    const result = await executeSandboxReset({
      routerClient: params.routerClient,
    });
    return { ok: true, result };
  } finally {
    await params.lockStore.release(params.profile.id, syntheticSessionId);
  }
}
