import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PdfTemplateEditor } from "./pdf-template-editor";
import { ThemeAssetLibraryManager } from "./theme-asset-library-manager";
import { newPdfPage } from "@/lib/validations/pdf-template";

const { save, addArtwork, deleteArtwork } = vi.hoisted(() => ({
  save: vi.fn(), addArtwork: vi.fn(), deleteArtwork: vi.fn(),
}));
vi.mock("@/lib/actions/admin", () => ({
  upsertPdfTemplatePagesAction: save, upsertThemeLibraryAssetAction: addArtwork,
  deleteThemeLibraryAssetAction: deleteArtwork,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

test("a shared image becomes the wedding PDF draft background without saving", async () => {
  const originalUrl = "https://res.cloudinary.com/example/image/upload/v1/synthetic.png";
  const request = vi.fn().mockResolvedValue(Response.json({
    items: [{ _id: "fixture-artwork", name: "Synthetic preview artwork", originalUrl }],
    page: 1, hasMore: false,
  }));
  vi.stubGlobal("fetch", request);
  const { container } = render(
    <PdfTemplateEditor themeId="synthetic-draft" initialPages={[newPdfPage()]} />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Choose from shared media" }));
  const artwork = await screen.findByRole("button", { name: "Synthetic preview artwork" });
  expect(container.querySelector("[style*=background-image]")).toBeNull();
  fireEvent.click(artwork);
  expect(container.querySelector("[style*=background-image]")).toHaveStyle({
    backgroundImage: `url("${originalUrl}")`,
  });
  expect(screen.queryByRole("button", { name: "Synthetic preview artwork" })).toBeNull();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "/api/admin/pdf-templates/upload?q=&page=1",
    expect.objectContaining({ cache: "no-store" }),
  );
  expect(save).not.toHaveBeenCalled();
});

test("the same shared image populates the E-Invite artwork form without adding a theme asset", async () => {
  const originalUrl = "https://res.cloudinary.com/example/image/upload/v1/synthetic.png";
  const request = vi.fn().mockResolvedValue(Response.json({
    items: [{ _id: "fixture-artwork", name: "Synthetic preview artwork", originalUrl }],
    page: 1, hasMore: false,
  }));
  vi.stubGlobal("fetch", request);
  render(<ThemeAssetLibraryManager kind="IMAGE" initialAssets={[]} />);
  expect(screen.getByRole("button", { name: "Add to library" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Choose from shared media" }));
  fireEvent.click(await screen.findByRole("button", { name: "Synthetic preview artwork" }));
  expect(screen.getByPlaceholderText("Upload or paste URL")).toHaveValue(originalUrl);
  expect(screen.getByPlaceholderText("Floral ivory background")).toHaveValue("Synthetic preview artwork");
  expect(screen.getByRole("button", { name: "Add to library" })).toBeEnabled();
  expect(request).toHaveBeenCalledExactlyOnceWith(
    "/api/admin/theme-assets/upload?q=&page=1",
    expect.objectContaining({ cache: "no-store" }),
  );
  expect(addArtwork).not.toHaveBeenCalled();
  expect(deleteArtwork).not.toHaveBeenCalled();
});
