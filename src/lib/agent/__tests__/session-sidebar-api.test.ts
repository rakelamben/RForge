import { describe, expect, it, vi, beforeEach } from "vitest";
import { NextResponse } from "next/server";
import { AGENT_SESSION_STATUSES, type AgentSessionStatus } from "@/db/schema";
import {
  DrizzleSessionStore,
  InMemorySessionStore,
  toSessionListItem,
} from "@/lib/agent/session-store";
import { deriveSidebarGroup } from "@/lib/agent/facts-fingerprint";
import {
  isSessionDeletionBlocked,
  RenameSessionRequestSchema,
} from "@/lib/agent/schemas";
import * as apiAuth from "@/lib/api-auth";
import { GET as listSessionsRoute } from "@/app/api/sessions/route";
import {
  DELETE as deleteSessionRoute,
  PATCH as patchSessionRoute,
} from "@/app/api/sessions/[id]/route";

describe("Ticket 07: Session Sidebar Ownership, Safe Delete Guardrail & 3-Group Mapping", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("isolates list, rename, and delete strictly per Better Auth userId and cascades child records on delete", async () => {
    const store = new InMemorySessionStore();

    const sA1 = await store.createSession({
      userId: "user-A",
      title: "Setup Kos A",
      routerTarget: "chr-local",
      brief: "Setup kos A",
      status: "DONE",
    });
    await store.createProposal({
      sessionId: sA1.id,
      routerTarget: "chr-local",
      status: "DONE",
      goal: "Setup kos A",
    });
    await store.appendMessage({
      sessionId: sA1.id,
      role: "user",
      kind: "user",
      payload: { text: "Setup kos A" },
    });
    await store.appendAuditLog({
      sessionId: sA1.id,
      phase: "APPLY",
      toolName: "apply_step",
      summary: "OK",
      status: "ok",
    });

    const sB1 = await store.createSession({
      userId: "user-B",
      title: "Setup Kantor B",
      routerTarget: "mock",
      brief: "Setup kantor B",
      status: "AWAIT_APPROVAL",
    });

    // List returns ONLY the requesting user's sessions
    const listA = await store.listSessionsForUser("user-A");
    expect(listA.map((s) => s.id)).toEqual([sA1.id]);
    const listB = await store.listSessionsForUser("user-B");
    expect(listB.map((s) => s.id)).toEqual([sB1.id]);

    // User B cannot rename or delete User A's session
    expect(
      await store.renameSessionForUser(sA1.id, "user-B", "Dibajak")
    ).toBeNull();
    expect(await store.deleteSessionForUser(sA1.id, "user-B")).toEqual({
      ok: false,
      reason: "not_found",
    });

    // User A can rename their own session
    const renamed = await store.renameSessionForUser(
      sA1.id,
      "user-A",
      "Setup Kos Melati 12 Kamar"
    );
    expect(renamed?.title).toBe("Setup Kos Melati 12 Kamar");

    // User A deletes their own DONE session -> cascades proposals, messages & audit logs
    const deleted = await store.deleteSessionForUser(sA1.id, "user-A");
    expect(deleted).toEqual({ ok: true });
    expect(await store.listSessionsForUser("user-A")).toHaveLength(0);
    expect(await store.listProposalsForSession(sA1.id)).toHaveLength(0);
    expect(await store.listMessages(sA1.id)).toHaveLength(0);
    expect(
      store.auditLogEntries.filter((e) => e.sessionId === sA1.id)
    ).toHaveLength(0);
  });

  it("blocks DELETE with in_flight during APPLYING, VERIFYING, ROLLING_BACK, or active MUTATION run lease", async () => {
    const store = new InMemorySessionStore();

    for (const status of [
      "APPLYING",
      "VERIFYING",
      "ROLLING_BACK",
    ] as AgentSessionStatus[]) {
      const s = await store.createSession({
        userId: "u1",
        title: `Sesi ${status}`,
        routerTarget: "chr-local",
        brief: "Test",
        status,
      });
      expect(toSessionListItem(s).canDelete).toBe(false);
      expect(await store.deleteSessionForUser(s.id, "u1")).toEqual({
        ok: false,
        reason: "in_flight",
      });
    }

    // Even if status is DONE, an active MUTATION run lease (e.g. Manual Rollback in progress) blocks DELETE
    const doneSession = await store.createSession({
      userId: "u1",
      title: "Sesi DONE sedang rollback",
      routerTarget: "chr-local",
      brief: "Test",
      status: "DONE",
    });
    const lease = await store.acquireRunLease(doneSession.id, "MUTATION", 60_000);
    expect(lease.acquired).toBe(true);
    expect(await store.deleteSessionForUser(doneSession.id, "u1")).toEqual({
      ok: false,
      reason: "in_flight",
    });

    if (lease.acquired && lease.runId) {
      await store.releaseRunLease(doneSession.id, lease.runId);
    }
    expect(await store.deleteSessionForUser(doneSession.id, "u1")).toEqual({
      ok: true,
    });
  });

  it("maps every single AgentSessionStatus deterministically into the 3 operational sidebar groups", () => {
    const expected: Record<
      AgentSessionStatus,
      "running" | "needs_action" | "history"
    > = {
      CREATED: "running",
      INSPECTING: "running",
      PLANNING: "running",
      VALIDATING: "running",
      APPLYING: "running",
      VERIFYING: "running",
      ROLLING_BACK: "running",
      AWAIT_CLARIFY: "needs_action",
      AWAIT_APPROVAL: "needs_action",
      DONE_WITH_WARNING: "needs_action",
      STALE: "needs_action",
      DONE: "history",
      ROLLED_BACK: "history",
      REJECTED: "history",
      CANCELLED: "history",
      SUPERSEDED: "history",
      FAILED: "history",
    };

    for (const status of AGENT_SESSION_STATUSES) {
      expect(deriveSidebarGroup({ status })).toBe(expected[status]);
    }

    // Active run lease promotes a DONE session into "running"
    const future = new Date(Date.now() + 60_000);
    expect(
      deriveSidebarGroup({
        status: "DONE",
        activeRunKind: "READ",
        activeRunExpiresAt: future,
      })
    ).toBe("running");

    // Deletion blocked helper matches status + active MUTATION lease
    expect(isSessionDeletionBlocked({ status: "DONE" })).toBe(false);
    expect(
      isSessionDeletionBlocked({
        status: "DONE",
        activeRunKind: "MUTATION",
        activeRunExpiresAt: future,
      })
    ).toBe(true);
  });

  it("validates RenameSessionRequestSchema strictly (trims, rejects empty, >80 chars, and extra keys)", () => {
    const ok = RenameSessionRequestSchema.safeParse({
      title: "  Setup Kos 12 Kamar  ",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.title).toBe("Setup Kos 12 Kamar");
    }

    expect(RenameSessionRequestSchema.safeParse({ title: "   " }).success).toBe(
      false
    );
    expect(
      RenameSessionRequestSchema.safeParse({ title: "A".repeat(81) }).success
    ).toBe(false);
    expect(
      RenameSessionRequestSchema.safeParse({
        title: "Valid",
        extraField: true,
      }).success
    ).toBe(false);
  });

  it("enforces HTTP 401/400/404/409/200 contracts directly on GET, PATCH & DELETE /api/sessions route handlers", async () => {
    const mem = new InMemorySessionStore();
    const sOwned = await mem.createSession({
      userId: "user-A",
      title: "Setup Kos User A",
      routerTarget: "chr-local",
      brief: "Setup kos",
      status: "DONE",
    });
    const sApplying = await mem.createSession({
      userId: "user-A",
      title: "Applying User A",
      routerTarget: "chr-local",
      brief: "Apply",
      status: "APPLYING",
    });
    const sOther = await mem.createSession({
      userId: "user-B",
      title: "Sesi User B",
      routerTarget: "mock",
      brief: "Other",
      status: "DONE",
    });

    vi.spyOn(
      DrizzleSessionStore.prototype,
      "listSessionsForUser"
    ).mockImplementation((uid) => mem.listSessionsForUser(uid));
    vi.spyOn(
      DrizzleSessionStore.prototype,
      "renameSessionForUser"
    ).mockImplementation((sid, uid, title) =>
      mem.renameSessionForUser(sid, uid, title)
    );
    vi.spyOn(
      DrizzleSessionStore.prototype,
      "deleteSessionForUser"
    ).mockImplementation((sid, uid) => mem.deleteSessionForUser(sid, uid));

    // 1. Unauthenticated -> HTTP 401
    vi.spyOn(apiAuth, "requireApiSession").mockResolvedValueOnce({
      session: null,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    });
    const unauthRes = await listSessionsRoute(
      new Request("http://localhost:3000/api/sessions")
    );
    expect(unauthRes.status).toBe(401);

    // Authenticated as user-A for subsequent calls
    vi.spyOn(apiAuth, "requireApiSession").mockResolvedValue({
      session: {
        user: {
          id: "user-A",
          name: "teknisi_a",
          email: "a@rforge.dev",
          emailVerified: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
        session: {
          id: "auth-s1",
          userId: "user-A",
          token: "tok",
          expiresAt: new Date(Date.now() + 3600_000),
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      },
      response: null,
    });

    // 2. GET /api/sessions returns only user-A sessions (not user-B)
    const getRes = await listSessionsRoute(
      new Request("http://localhost:3000/api/sessions")
    );
    expect(getRes.status).toBe(200);
    const getJson = (await getRes.json()) as {
      sessions: Array<{ id: string }>;
    };
    expect(getJson.sessions.map((s) => s.id).sort()).toEqual(
      [sOwned.id, sApplying.id].sort()
    );

    // 3. PATCH with invalid UUID -> 400
    const badUuidRes = await patchSessionRoute(
      new Request("http://localhost:3000/api/sessions/not-a-uuid", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Valid" }),
      }),
      { params: Promise.resolve({ id: "not-a-uuid" }) }
    );
    expect(badUuidRes.status).toBe(400);

    // 4. PATCH on user-B's session -> 404 (ownership isolated)
    const crossPatchRes = await patchSessionRoute(
      new Request(`http://localhost:3000/api/sessions/${sOther.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Hijack" }),
      }),
      { params: Promise.resolve({ id: sOther.id }) }
    );
    expect(crossPatchRes.status).toBe(404);

    // 5. PATCH on owned session -> 200
    const okPatchRes = await patchSessionRoute(
      new Request(`http://localhost:3000/api/sessions/${sOwned.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: "Kos A Baru" }),
      }),
      { params: Promise.resolve({ id: sOwned.id }) }
    );
    expect(okPatchRes.status).toBe(200);
    const patchJson = (await okPatchRes.json()) as {
      session: { title: string };
    };
    expect(patchJson.session.title).toBe("Kos A Baru");

    // 6. DELETE on APPLYING session -> 409 SESSION_IN_FLIGHT
    const conflictDelRes = await deleteSessionRoute(
      new Request(`http://localhost:3000/api/sessions/${sApplying.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: sApplying.id }) }
    );
    expect(conflictDelRes.status).toBe(409);
    const conflictJson = (await conflictDelRes.json()) as { code: string };
    expect(conflictJson.code).toBe("SESSION_IN_FLIGHT");

    // 7. DELETE on user-B session -> 404
    const crossDelRes = await deleteSessionRoute(
      new Request(`http://localhost:3000/api/sessions/${sOther.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: sOther.id }) }
    );
    expect(crossDelRes.status).toBe(404);

    // 8. DELETE on owned DONE session -> 200
    const okDelRes = await deleteSessionRoute(
      new Request(`http://localhost:3000/api/sessions/${sOwned.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: sOwned.id }) }
    );
    expect(okDelRes.status).toBe(200);
  });
});
