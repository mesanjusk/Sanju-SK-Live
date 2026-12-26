"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { startLiveInvitationAction } from "@/lib/actions/live-invitation";
import { cn } from "@/lib/utils";
import { WeddingLoadingScreen } from "@/components/guest/wedding-loading-screen";
import { trackInvitationGrowth } from "@/lib/track-invitation-growth";

/**
 * Starts a private draft from the design the visitor chose. The loading
 * screen appears on the very first click, before the server action finishes,
 * so the experience never falls back to a disabled button and a blank wait.
 */
export function StartLiveInvitationButton({
  fromSlug,
  category,
  themeSlug,
  children,
  className,
  style,
  ariaLabel,
  shopHref,
}: {
  ariaLabel?: string;
  /** On sanjusk.in a design is ordered from its product page, like every other product. */
  shopHref?: string;
  fromSlug?: string;
  category?: string;
  themeSlug?: string;
  children: React.ReactNode;
  className?: string;
  style?: React.CSSProperties;
  loadingVideoUrl?: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function start() {
    if (isPending) return;

    // Use only the acquisition channel; never forward guest edit/RSVP tokens.
    let storedSource: "instagram" | "story" | null = null;
    try {
      const value = sessionStorage.getItem("sk_invite_acquisition");
      if (value === "instagram" || value === "story") storedSource = value;
    } catch {
      // Private browsing may disable session storage.
    }
    const acquisitionSource = fromSlug
      ? (storedSource === "story" ? "story" : "guest_invite")
      : (storedSource ?? "direct");
    if (fromSlug) trackInvitationGrowth(fromSlug, "REFERRAL_CLICK");

    startTransition(async () => {
      const result = await startLiveInvitationAction({ fromSlug, category, themeSlug, acquisitionSource });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      // The published design preview is a text-only personalization entry.
      // Remix links keep the existing full setup flow for event details.
      const query = themeSlug && !fromSlug ? "text=1" : "edit=1";
      router.push(`/design/${result.data.invitationId}?${query}`);
    });
  }

  if (shopHref) return <a href={shopHref} aria-label={ariaLabel} className={className} style={style}>{children}</a>;

  return (
    <>
      <button
        type="button"
        aria-label={ariaLabel}
        onClick={start}
        disabled={isPending}
        aria-busy={isPending}
        className={cn(className, isPending && "cursor-wait")}
        style={style}
      >
        {children}
      </button>
      {isPending && (
        <WeddingLoadingScreen
          message="Preparing your invitation editor"
        />
      )}
    </>
  );
}
