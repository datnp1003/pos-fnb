import { NextResponse } from "next/server";
import { db } from "@/lib/db";

// Never prerender or cache: the Docker healthcheck needs a live answer.
export const dynamic = "force-dynamic";

/**
 * Unauthenticated liveness/readiness probe used by the Docker healthcheck.
 * Returns 200 when the server is up and PostgreSQL answers, 503 otherwise.
 * Exposes no data beyond the status.
 */
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({ status: "ok" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
