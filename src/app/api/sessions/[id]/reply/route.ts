import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { getRouterProfile } from "@/lib/router/registry";
import { createLlmGateway, isGeminiConfigured } from "@/lib/llm/factory";
import { ReplySessionRequestSchema } from "@/lib/agent/schemas";
import { DrizzleSessionStore } from "@/lib/agent/session-store";
import { createSseResponse, parseJsonRequestBody } from "@/lib/agent/sse";
import { runClarifyReply } from "@/lib/agent/orchestrator";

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

  if (existing.status !== "AWAIT_CLARIFY") {
    return NextResponse.json(
      {
        error:
          "Sesi ini tidak sedang menunggu klarifikasi. Mulai sesi baru untuk instruksi berikutnya.",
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
  const llmGateway = createLlmGateway();

  return createSseResponse((emit) =>
    runClarifyReply({
      session: existing,
      profileLabel: profile?.label ?? existing.routerTarget,
      message: parsed.data.message,
      llmGateway,
      store,
      emit,
    }).then(() => undefined)
  );
}
