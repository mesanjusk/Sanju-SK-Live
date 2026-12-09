import { NextResponse } from "next/server";
import { getInvitationAdmin } from "@/lib/invitation-admin-auth";
import { listSharedReveals } from "@/lib/media/studio-reveal-library";

const headers = { "Cache-Control": "private, no-store" };
export async function GET(request: Request) {
  if (!(await getInvitationAdmin())) return NextResponse.json({ error: "Admin access required." }, { status: 403, headers });
  const params = new URL(request.url).searchParams;
  const page = params.get("page") ?? "1";
  if (params.getAll("page").length > 1 || !/^(?:[1-9][0-9]?|100)$/.test(page))
    return NextResponse.json({ error: "Invalid video page." }, { status: 400, headers });
  try {
    return NextResponse.json(await listSharedReveals(Number(page)), { headers });
  } catch {
    return NextResponse.json({ error: "Shared reveal videos unavailable." }, { status: 503, headers });
  }
}
