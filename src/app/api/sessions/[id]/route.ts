import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import {
  DrizzleSessionStore,
  parseStoredAnswer,
} from "@/lib/agent/session-store";

export const maxDuration = 15;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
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

  return NextResponse.json({
    session: {
      id: record.id,
      title: record.title,
      routerTarget: record.routerTarget,
      status: record.status,
      brief: record.brief,
      revisionCount: activeProposal?.revisionCount ?? record.revisionCount,
      activeRunKind: record.activeRunKind,
      activeProposal: activeProposal
        ? {
            id: activeProposal.id,
            routerTarget: activeProposal.routerTarget,
            status: activeProposal.status,
            version: activeProposal.version,
            goal: activeProposal.goal,
            clarifyRounds: activeProposal.clarifyRounds,
            revisionCount: activeProposal.revisionCount,
            factsFingerprint: activeProposal.factsFingerprint,
            expiresAt: activeProposal.expiresAt?.toISOString() ?? null,
          }
        : null,
      answer: parseStoredAnswer(record.agentAnswer),
      clarify: activeProposal?.clarifyQa?.pending ?? record.clarifyQa?.pending,
      clarifyQa:
        activeProposal?.clarifyQa?.history ?? record.clarifyQa?.history,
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
      id: p.id,
      routerTarget: p.routerTarget,
      status: p.status,
      version: p.version,
      goal: p.goal,
      clarifyRounds: p.clarifyRounds,
      revisionCount: p.revisionCount,
      factsFingerprint: p.factsFingerprint,
      expiresAt: p.expiresAt?.toISOString() ?? null,
      createdAt: p.createdAt.toISOString(),
      updatedAt: p.updatedAt.toISOString(),
    })),
  });
}
