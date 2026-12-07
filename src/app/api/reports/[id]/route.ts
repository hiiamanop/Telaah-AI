import { NextRequest, NextResponse } from "next/server";
import { getOwnerId } from "@/lib/security/owner";
import { RATE_LIMIT_RULES, guardRateLimit } from "@/lib/security/rate-limit";
import { getReport } from "@/lib/storage/report-store";

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(
  req: NextRequest,
  context: RouteContext
): Promise<NextResponse> {
  const limited = await guardRateLimit(req, "reports", RATE_LIMIT_RULES.reports);
  if (limited) return limited;

  const ownerId = getOwnerId(req);
  if (!ownerId) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || id.length > 100 || !/^[A-Za-z0-9_-]+$/.test(id)) {
    return NextResponse.json({ error: "Report not found." }, { status: 404 });
  }

  const report = await getReport(ownerId, id);
  if (!report) {
    return NextResponse.json(
      { error: "Report tidak ditemukan atau sudah kedaluwarsa." },
      { status: 404 }
    );
  }

  return NextResponse.json(
    { success: true, report },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
