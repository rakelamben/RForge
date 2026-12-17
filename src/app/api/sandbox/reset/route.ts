import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { createRouterClient } from "@/lib/router/factory";
import { getRouterProfile } from "@/lib/router/registry";
import { ResetSandboxRequestSchema } from "@/lib/agent/schemas";
import { DrizzleRouterLockStore } from "@/lib/agent/router-lock";
import { parseJsonRequestBody } from "@/lib/agent/sse";
import { runResetSandbox } from "@/lib/agent/executor";

export const maxDuration = 60;

export async function POST(request: Request) {
  const { session: authSession, response } = await requireApiSession(request);
  if (response) return response;

  const { data: body, errorResponse } = await parseJsonRequestBody(request);
  if (errorResponse) return errorResponse;

  const parsed = ResetSandboxRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Target router sandbox tidak valid." },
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

  const routerClient = createRouterClient(profile);
  const lockStore = new DrizzleRouterLockStore();
  const result = await runResetSandbox({
    profile,
    userId: authSession.user.id,
    routerClient,
    lockStore,
  });

  if (!result.ok) {
    return NextResponse.json(
      { code: result.code, error: result.error },
      { status: result.statusCode }
    );
  }

  if (result.result.errors.length > 0 && result.result.removedCount === 0) {
    return NextResponse.json(
      {
        code: "SANDBOX_RESET_FAILED",
        error: result.result.errors[0] ?? "Gagal membersihkan pengaturan pada sandbox.",
        errors: result.result.errors,
      },
      { status: 502 }
    );
  }

  return NextResponse.json({
    removedCount: result.result.removedCount,
    errors: result.result.errors,
    partial: result.result.errors.length > 0,
    message:
      result.result.errors.length > 0
        ? `Reset Sandbox selesai sebagian: ${result.result.removedCount} pengaturan dibersihkan, ${result.result.errors.length} gagal dihapus.`
        : result.result.removedCount > 0
          ? `Reset Sandbox selesai: ${result.result.removedCount} pengaturan RForge telah dibersihkan dari ${profile.label}.`
          : `Tidak ada pengaturan RForge yang tersisa pada ${profile.label}.`,
  });
}
