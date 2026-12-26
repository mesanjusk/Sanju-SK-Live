import { NextResponse } from "next/server";

import { startLiveInvitationAction } from "@/lib/actions/live-invitation";
import { db } from "@/lib/db";
import { isShopSite } from "@/lib/shop-links";

const headers = { "Cache-Control": "private, no-store" };
const refuse = (error: string, status: number) => NextResponse.json({ message: error }, { status, headers });

const WINDOW_MS = 10 * 60_000, MAX_PER_ADDRESS = 20;
let started = new Map<string, number>(), since = 0;
/** Each call stores a draft, so one address may only start a few. Same address rule as IDBackend/platform/rateLimit.js. */
function tooMany(request: Request) {
  if (Date.now() - since > WINDOW_MS) { started = new Map(); since = Date.now(); }
  const address = (process.env.RENDER && request.headers.get("cf-connecting-ip")) || request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "local";
  const count = (started.get(address) ?? 0) + 1;
  started.set(address, count);
  return count > MAX_PER_ADDRESS;
}

/**
 * Starts the private draft behind a wedding website in the shop's cart. The
 * browser gets a private cookie for it; the cart checks that cookie before it
 * accepts the website (IDBackend/platform/websites.js).
 */
export async function POST(request: Request) {
  if (!isShopSite()) return refuse("Not found.", 404);
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return refuse("Open the shop and try again.", 403);
  if (tooMany(request)) return refuse("Too many requests. Please wait a few minutes and try again.", 429);
  const body = (await request.json().catch(() => null)) as { design?: unknown } | null;
  const design = typeof body?.design === "string" && /^[a-z0-9-]{1,120}$/.test(body.design) ? body.design : "";
  const theme = design ? await db.theme.findUnique({ where: { slug: design }, select: { type: true, isPublished: true, eventCategory: true } }) : null;
  if (!theme || theme.type !== "WEBSITE" || !theme.isPublished) return refuse("This design is no longer available.", 404);
  const result = await startLiveInvitationAction({ themeSlug: design, category: theme.eventCategory });
  if (!result.success) return refuse(result.error, 422);
  return NextResponse.json({ invitationId: result.data.invitationId }, { status: 201, headers });
}
