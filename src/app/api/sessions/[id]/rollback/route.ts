import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { createRouterClient } from "@/lib/router/factory";
import { getRouterProfile } from "@/lib/router/registry";
import {
  isValidUuid,
  ProposalTargetRequestSchema,
} from "@/lib/agent/schemas";
import { isRunLeaseActive } from "@/lib/agent/facts-fingerprint";
import { DrizzleSessionStore } from "@/lib/agent/session-store";
import { DrizzleRouterLockStore } from "@/lib/agent/router-lock";
import { parseOptionalJsonRequestBody } from "@/lib/agent/sse";
import { runManualRollback } from "@/lib/agent/executor";

export const maxDuration = 120;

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

  const { data: body, errorResponse } = await parseOptionalJsonRequestBody(request);
  if (errorResponse) return errorResponse;

  let proposalId: string | undefined;
  if (body !== undefined) {
    const parsed = ProposalTargetRequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Format proposalId tidak valid." },
        { status: 400 }
      );
    }
    proposalId = parsed.data.proposalId;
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
          "Sesi sedang menjalankan proses lain. Tunggu hingga selesai sebelum rollback.",
      },
      { status: 409 }
    );
  }

  const profile = getRouterProfile(existing.routerTarget);
  if (!profile) {
    return NextResponse.json(
      { error: "Profil router tidak ditemukan di server." },
      { status: 404 }
    );
  }

  const routerClient = createRouterClient(profile);
  const lockStore = new DrizzleRouterLockStore();
  const result = await runManualRollback({
    session: existing,
    profile,
    userId: authSession.user.id,
    proposalId,
    routerClient,
    store,
    lockStore,
  });

  if (!result.ok) {
    return NextResponse.json(
      { code: result.code, error: result.error },
      { status: result.statusCode }
    );
  }

  return NextResponse.json({
    session: result.session,
    proposal: result.proposal,
    rollback: result.rollback,
    summaryText: result.summaryText,
  });
}
