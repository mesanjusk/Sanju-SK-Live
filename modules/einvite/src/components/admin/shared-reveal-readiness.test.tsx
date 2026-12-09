import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SharedRevealReadiness } from "./shared-reveal-readiness";
import { sharedRevealPreviewKey } from "@/lib/media/shared-reveal-readiness";

const primary = "https://res.cloudinary.com/test/video/upload/clipped/v42/sample.mp4";
const draft = { type: "WEBSITE", revealMode: "VIDEO", revealVideoUrl: primary, decorAssets: { revealAssetId: "different" } };
afterEach(cleanup);

it("requires preview only for a new, changed or newly activated shared reveal", () => {
  expect(sharedRevealPreviewKey(draft)).toBe("different:" + primary);
  expect(sharedRevealPreviewKey(draft, { ...draft, revealMode: "ANIMATION" })).toBe("different:" + primary);
  expect(sharedRevealPreviewKey(draft, draft)).toBeNull();
  expect(sharedRevealPreviewKey({ ...draft, revealMode: "ANIMATION" })).toBeNull();
  expect(sharedRevealPreviewKey({ ...draft, decorAssets: {} })).toBeNull();
});

it("stays pending until the primary media loads and allows retry on an error", () => {
  const onReady = vi.fn();
  const { container } = render(<SharedRevealReadiness url={primary} onReady={onReady} />);
  const clip = container.querySelector("video")!;
  expect(clip.getAttribute("src")).toBe(primary);
  expect(screen.getByRole("status").textContent).toContain("Preparing");
  expect(onReady).not.toHaveBeenCalled();
  fireEvent.error(clip);
  expect(screen.getByRole("alert").textContent).toContain("not ready");
  expect(onReady).toHaveBeenLastCalledWith(false);
  fireEvent.click(screen.getByRole("button", {name:"Retry video preview"}));
  expect(screen.getByRole("status").textContent).toContain("Preparing");
  const retry = container.querySelector("video")!;
  expect(retry).not.toBe(clip);
  expect(retry.getAttribute("src")).toBe(primary);
  fireEvent.canPlay(retry);
  expect(screen.getByRole("status").textContent).toContain("is ready");
  expect(onReady).toHaveBeenLastCalledWith(true);
});
