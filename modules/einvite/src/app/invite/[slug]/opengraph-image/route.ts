import { renderInvitationShareImage } from "@/lib/invitation-share-image";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Only the historical exact URL is supported for shared previews. It uses
// the same published/live check as the new explicit route and never redirects
// an inaccessible invitation to an unrelated page.
export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return renderInvitationShareImage(slug);
}
