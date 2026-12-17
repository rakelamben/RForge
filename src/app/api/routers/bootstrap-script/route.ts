import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { generateBootstrapScript } from "@/lib/router/bootstrap-script";

export const maxDuration = 15;

export async function GET(request: Request) {
  const { response } = await requireApiSession(request);
  if (response) return response;

  return NextResponse.json(generateBootstrapScript());
}
