import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { isValidUuid } from "@/lib/agent/schemas";
import { DrizzleSessionStore } from "@/lib/agent/session-store";
import { toProposalView, toSessionView } from "@/lib/agent/orchestrator";

export const maxDuration = 15;

export async function GET(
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

  const store = new DrizzleSessionStore();
  const record = await store.getSessionByIdForUser(id, authSession.user.id);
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
