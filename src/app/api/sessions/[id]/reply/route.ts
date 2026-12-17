import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { createRouterClient } from "@/lib/router/factory";
import { getRouterProfile } from "@/lib/router/registry";
import { createLlmGateway, isGeminiConfigured } from "@/lib/llm/factory";
import {
  isValidUuid,
  MAX_CANONICAL_REVISIONS,
  ReplySessionRequestSchema,
} from "@/lib/agent/schemas";
import {
  isRunLeaseActive,
  MUTATION_PROPOSAL_STATUSES,
} from "@/lib/agent/facts-fingerprint";
import { DrizzleSessionStore } from "@/lib/agent/session-store";
import { createSseResponse, parseJsonRequestBody } from "@/lib/agent/sse";
import {
  resolveTurnRoute,
  runSessionTurn,
  type ResolvedTurnRoute,
} from "@/lib/agent/orchestrator";

export const maxDuration = 60;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { session: authSession, response } = await requireApiSession(request);
  if (response) return response;

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Format ID sesi tidak valid." },
      { status: 400 }
    );
  }

  const { data: body, errorResponse } = await parseJsonRequestBody(request);
  if (errorResponse) return errorResponse;

  const parsed = ReplySessionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Isi balasan tidak boleh kosong.",
      },
      { status: 400 }
    );
  }

  const store = new DrizzleSessionStore();
  const existing = await store.getSessionByIdForUser(id, authSession.user.id);
  if (!existing) {
    return NextResponse.json(
      { error: "Sesi tidak ditemukan." },
      { status: 404 }
    );
  }

  if (isRunLeaseActive(existing.activeRunKind, existing.activeRunExpiresAt)) {
    return NextResponse.json(
      {
        code:
          existing.activeRunKind === "MUTATION"
            ? "MUTATION_IN_PROGRESS"
            : "SESSION_BUSY",
        error:
          existing.activeRunKind === "MUTATION"
            ? "Konfigurasi sedang diterapkan ke router. Tunggu hingga selesai sebelum mengirim pesan."
            : "Sesi ini masih memproses permintaan sebelumnya. Tunggu sebentar lalu coba lagi.",
      },
      { status: 409 }
    );
  }

  const activeProposal = await store.getActiveProposalForSession(existing.id);
  if (activeProposal && MUTATION_PROPOSAL_STATUSES.has(activeProposal.status)) {
    return NextResponse.json(
      {
        code: "MUTATION_IN_PROGRESS",
        error:
          "Konfigurasi sedang berjalan di router. Tunggu proses selesai sebelum mengirim pesan baru.",
      },
      { status: 409 }
    );
  }

  if (!isGeminiConfigured()) {
    return NextResponse.json(
      {
        code: "LLM_CONFIG_ERROR",
        error: "GEMINI_API_KEY belum dikonfigurasi di server.",
      },
      { status: 503 }
    );
  }

  const profile = getRouterProfile(existing.routerTarget);
  if (!profile) {
    return NextResponse.json(
      { error: "Profil router untuk sesi ini tidak lagi tersedia di server." },
      { status: 404 }
    );
  }

  const llmGateway = createLlmGateway();

  // At 10/10 revisions, classify through the 2-Layer Turn Router FIRST so ONLY
  // `plan_revision` returns HTTP 429, while `ask_about_plan`, `general_chat`,
  // `cancel_proposal`, and topic switches continue cleanly (zero duplicate LLM call).
  let preResolvedRoute: ResolvedTurnRoute | undefined;
  if (
    activeProposal?.status === "AWAIT_APPROVAL" &&
    activeProposal.revisionCount >= MAX_CANONICAL_REVISIONS
  ) {
    try {
      preResolvedRoute = await resolveTurnRoute({
        message: parsed.data.message,
        action: parsed.data.action,
        routerLabel: profile.label,
        activeProposal,
        sessionFacts: existing.routerFacts,
        llmGateway,
      });
    } catch {
      return NextResponse.json(
        {
          code: "REVISION_LIMIT_REACHED",
          error: `Batas maksimal ${MAX_CANONICAL_REVISIONS} revisi per rencana telah tercapai. Silakan Approve, Tolak, atau mulai sesi baru.`,
        },
        { status: 429 }
      );
    }

    if (preResolvedRoute.intent === "plan_revision") {
      return NextResponse.json(
        {
          code: "REVISION_LIMIT_REACHED",
          error: `Batas maksimal ${MAX_CANONICAL_REVISIONS} revisi per rencana telah tercapai. Silakan Approve, Tolak, atau mulai sesi baru.`,
        },
        { status: 429 }
      );
    }
  }

  const routerClient = createRouterClient(profile);

  return createSseResponse((emit) =>
    runSessionTurn({
      session: existing,
      profile,
      message: parsed.data.message,
      action: parsed.data.action,
      clientMessageId: parsed.data.clientMessageId,
      preResolvedRoute,
      routerClient,
      llmGateway,
      store,
      emit,
    }).then(() => undefined)
  );
}
