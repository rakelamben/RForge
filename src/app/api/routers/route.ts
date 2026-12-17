import { NextResponse } from "next/server";
import { requireApiSession } from "@/lib/api-auth";
import { listPublicRouters } from "@/lib/router/factory";

export const maxDuration = 15;

export async function GET(request: Request) {
  const { response } = await requireApiSession(request);
  if (response) return response;

  const routers = await listPublicRouters(2000);
  return NextResponse.json({ routers });
}
