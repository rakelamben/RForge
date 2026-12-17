import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { createRouterClient } from "@/lib/router/factory";
import { getRouterProfile } from "@/lib/router/registry";
import { createLlmGateway, isGeminiConfigured } from "@/lib/llm/factory";
import { ReplySessionRequestSchema } from "@/lib/agent/schemas";
import {
  isRunLeaseActive,
  MUTATION_PROPOSAL_STATUSES,
} from "@/lib/agent/facts-fingerprint";
import { DrizzleSessionStore } from "@/lib/agent/session-store";
import { createSseResponse, parseJsonRequestBody } from "@/lib/agent/sse";
import { runSessionTurn } from "@/lib/agent/orchestrator";

export const maxDuration = 60;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { session: authSession, response } = await requireApiSession(request);
  if (response) return response;

  const { id } = await context.params;
  if (!UUID_PATTERN.test(id)) {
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

  // Self-healing run lease check: only block if a lease is genuinely active and NOT expired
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

  const routerClient = createRouterClient(profile);
  const llmGateway = createLlmGateway();

  return createSseResponse((emit) =>
    runSessionTurn({
      session: existing,
      profile,
      message: parsed.data.message,
      action: parsed.data.action,
      clientMessageId: parsed.data.clientMessageId,
      routerClient,
      llmGateway,
      store,
      emit,
    }).then(() => undefined)
  );
}
