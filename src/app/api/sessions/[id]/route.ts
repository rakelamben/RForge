import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import {
  isValidUuid,
  RenameSessionRequestSchema,
} from "@/lib/agent/schemas";
import { parseJsonRequestBody } from "@/lib/agent/sse";
import {
  DrizzleSessionStore,
  toSessionListItem,
} from "@/lib/agent/session-store";
import { toProposalView, toSessionView } from "@/lib/agent/orchestrator";

export const maxDuration = 15;

async function requireAuthenticatedSessionId(
  request: Request,
  context: { params: Promise<{ id: string }> }
): Promise<
  | { ok: true; userId: string; sessionId: string }
  | { ok: false; response: NextResponse }
> {
  const { session: authSession, response } = await requireApiSession(request);
  if (response) return { ok: false, response };

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Format ID sesi tidak valid." },
        { status: 400 }
      ),
    };
  }

  return { ok: true, userId: authSession.user.id, sessionId: id };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireAuthenticatedSessionId(request, context);
  if (!authCheck.ok) return authCheck.response;

  const store = new DrizzleSessionStore();
  const record = await store.getSessionByIdForUser(
    authCheck.sessionId,
    authCheck.userId
  );
  if (!record) {
    return NextResponse.json(
      { error: "Sesi tidak ditemukan." },
      { status: 404 }
    );
  }

  const [messages, proposals, activeProposal] = await Promise.all([
    store.listMessages(record.id),
    store.listProposalsForSession(record.id),
    store.getActiveProposalForSession(record.id),
  ]);

  const sessionView = toSessionView(record, { activeProposal });

  return NextResponse.json({
    session: {
      ...sessionView,
      messages: messages.map((m) => ({
        id: m.id,
        role: m.role,
        kind: m.kind,
        payload: m.payload,
        proposalId: m.proposalId,
        createdAt: m.createdAt.toISOString(),
      })),
    },
    proposals: proposals.map((p) => ({
      ...toProposalView(p),
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    })),
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireAuthenticatedSessionId(request, context);
  if (!authCheck.ok) return authCheck.response;

  const { data: body, errorResponse } = await parseJsonRequestBody(request);
  if (errorResponse) return errorResponse;

  const parsed = RenameSessionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Judul sesi tidak valid.",
      },
      { status: 400 }
    );
  }

  const store = new DrizzleSessionStore();
  const updated = await store.renameSessionForUser(
    authCheck.sessionId,
    authCheck.userId,
    parsed.data.title
  );
  if (!updated) {
    return NextResponse.json(
      { error: "Sesi tidak ditemukan." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    session: toSessionListItem(updated),
  });
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const authCheck = await requireAuthenticatedSessionId(request, context);
  if (!authCheck.ok) return authCheck.response;

  const store = new DrizzleSessionStore();
  const result = await store.deleteSessionForUser(
    authCheck.sessionId,
    authCheck.userId
  );

  if (!result.ok) {
    if (result.reason === "in_flight") {
      return NextResponse.json(
        {
          code: "SESSION_IN_FLIGHT",
          error:
            "Sesi sedang menerapkan atau memverifikasi konfigurasi di router. Tunggu proses selesai sebelum menghapus riwayat.",
        },
        { status: 409 }
      );
    }
    return NextResponse.json(
      { error: "Sesi tidak ditemukan." },
      { status: 404 }
    );
  }

  return NextResponse.json({
    deleted: true,
    id: authCheck.sessionId,
  });
}
