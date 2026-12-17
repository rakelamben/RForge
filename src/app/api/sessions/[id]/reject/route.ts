import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { isValidUuid } from "@/lib/agent/schemas";
import { isRunLeaseActive } from "@/lib/agent/facts-fingerprint";
import { DrizzleSessionStore } from "@/lib/agent/session-store";
import { runRejectProposal } from "@/lib/agent/orchestrator";

export const maxDuration = 15;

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
        code: "SESSION_BUSY",
        error:
          "Sesi sedang memproses tugas lain. Tunggu sebentar sebelum menolak rencana.",
      },
      { status: 409 }
    );
  }

  const result = await runRejectProposal({ session: existing, store });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.statusCode }
    );
  }

  return NextResponse.json({
    session: result.session,
    proposal: result.proposal,
    noticeText: result.noticeText,
  });
}
