import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { createRouterClient } from "@/lib/router/factory";
import { getRouterProfile } from "@/lib/router/registry";
import { createLlmGateway, isGeminiConfigured } from "@/lib/llm/factory";
import { CreateSessionRequestSchema } from "@/lib/agent/schemas";
import { checkSessionRateLimit } from "@/lib/agent/rate-limit";
import {
  DrizzleSessionStore,
  toSessionListItem,
} from "@/lib/agent/session-store";
import { createSseResponse, parseJsonRequestBody } from "@/lib/agent/sse";
import { runInspectAndDecide } from "@/lib/agent/orchestrator";

export const maxDuration = 60;

export async function GET(request: Request) {
  const { session, response } = await requireApiSession(request);
  if (response) return response;

  const store = new DrizzleSessionStore();
  const records = await store.listSessionsForUser(session.user.id);
  const now = new Date();
  return NextResponse.json({
    sessions: records.map((record) => toSessionListItem(record, now)),
  });
}

export async function POST(request: Request) {
  const { session, response } = await requireApiSession(request);
  if (response) return response;

  const { data: body, errorResponse } = await parseJsonRequestBody(request);
  if (errorResponse) return errorResponse;

  const parsed = CreateSessionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Parameter permintaan tidak valid.",
      },
      { status: 400 }
    );
  }

  const profile = getRouterProfile(parsed.data.routerTarget);
  if (!profile) {
    return NextResponse.json(
      { error: "Profil router tidak ditemukan di server." },
      { status: 404 }
    );
  }

  const rateLimit = await checkSessionRateLimit(session.user.id);
  if (!rateLimit.allowed) {
    return NextResponse.json(
      {
        code: "RATE_LIMITED",
        error: `Batas maksimal ${rateLimit.limit} sesi per 15 menit tercapai. Coba lagi beberapa saat lagi.`,
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(rateLimit.retryAfterSeconds),
        },
      }
    );
  }

  if (!isGeminiConfigured()) {
    return NextResponse.json(
      {
        code: "LLM_CONFIG_ERROR",
        error:
          "GEMINI_API_KEY belum dikonfigurasi di server. Tambahkan ke .env.local lalu muat ulang server.",
      },
      { status: 503 }
    );
  }

  const routerClient = createRouterClient(profile);
  const llmGateway = createLlmGateway();
  const store = new DrizzleSessionStore();

  return createSseResponse((emit) =>
    runInspectAndDecide({
      userId: session.user.id,
      profile,
      brief: parsed.data.brief,
      clientMessageId: parsed.data.clientMessageId,
      routerClient,
      llmGateway,
      store,
      emit,
    }).then(() => undefined)
  );
}
