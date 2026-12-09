type RevealDraft = {
  type?: string;
  revealMode?: string;
  revealVideoUrl?: string | null;
  decorAssets?: { revealAssetId?: string | null } | null;
};

// Only a new active shared reveal needs a fresh delivery preview. An unchanged
// reference (or animation/legacy reveal) must not block unrelated theme edits.
export function sharedRevealPreviewKey(draft: RevealDraft, saved?: RevealDraft) {
  const id = draft.decorAssets?.revealAssetId;
  if (draft.type !== "WEBSITE" || draft.revealMode !== "VIDEO" || !id) return null;
  if (saved?.revealMode === "VIDEO" && saved.decorAssets?.revealAssetId === id) return null;
  return id + ":" + (draft.revealVideoUrl ?? "");
}
