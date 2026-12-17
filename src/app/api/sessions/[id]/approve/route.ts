import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { createRouterClient } from "@/lib/router/factory";
import { getRouterProfile } from "@/lib/router/registry";
import {
  ApproveSessionRequestSchema,
  isValidUuid,
} from "@/lib/agent/schemas";
import { DrizzleSessionStore } from "@/lib/agent/session-store";
import { DrizzleRouterLockStore } from "@/lib/agent/router-lock";
import { createSseResponse, parseJsonRequestBody } from "@/lib/agent/sse";
import {
  executeApprovedApply,
  precheckAndAcquireApply,
} from "@/lib/agent/executor";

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

  const { data: body, errorResponse } = await parseJsonRequestBody(request);
  if (errorResponse) return errorResponse;

  const parsed = ApproveSessionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues[0]?.message ?? "Payload persetujuan tidak valid.",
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

  const profile = getRouterProfile(existing.routerTarget);
  if (!profile) {
    return NextResponse.json(
      { error: "Profil router untuk sesi ini tidak lagi tersedia di server." },
      { status: 404 }
    );
  }

  const routerClient = createRouterClient(profile);
  const lockStore = new DrizzleRouterLockStore();

  const precheck = await precheckAndAcquireApply({
    session: existing,
    profile,
    userId: authSession.user.id,
    secondConfirm: parsed.data.secondConfirm,
    expectedVersion: parsed.data.expectedVersion,
    idempotencyKey: parsed.data.idempotencyKey,
    routerClient,
    store,
    lockStore,
  });

  if (!precheck.ok) {
    return NextResponse.json(
      { code: precheck.code, error: precheck.error },
      { status: precheck.statusCode }
    );
  }

  return createSseResponse((emit) =>
    executeApprovedApply({
      session: existing,
      proposal: precheck.proposal,
      leaseRunId: precheck.leaseRunId,
      profile,
      secondConfirm: parsed.data.secondConfirm,
      simulateFailureLastStep: parsed.data.simulateFailureLastStep,
      routerClient,
      store,
      lockStore,
      emit,
    }).then(() => undefined)
  );
}
