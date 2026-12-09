import { beforeEach, expect, it, vi } from "vitest";
const { admin, resolve, findFirst, update, upsert } = vi.hoisted(() => ({
  admin: vi.fn(), resolve: vi.fn(), findFirst: vi.fn(), update: vi.fn(), upsert: vi.fn(),
}));
vi.mock("@/lib/invitation-admin-auth", () => ({ getInvitationAdmin: admin }));
vi.mock("@/lib/media/studio-reveal-library", () => ({ resolveSharedReveal: resolve }));
vi.mock("@/lib/db", () => ({ db: { theme: { findFirst, update }, template: { upsert } } }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth", () => ({ auth: vi.fn() }));
vi.mock("@/lib/admin-guard", () => ({ getAdmin: vi.fn() }));
vi.mock("@/lib/pdf-studio-auth", () => ({ canManageWeddingPdfs: vi.fn() }));
vi.mock("@/lib/admin-reset", () => ({ RESET_CONFIRMATION_PHRASE: "fixture", resetUserData: vi.fn() }));
vi.mock("@/lib/media/cloudinary", () => ({ deleteImage: vi.fn(), isCloudinaryConfigured: vi.fn() }));
import { upsertThemeAction } from "./admin";
import { themeFormSchema } from "@/lib/validations/admin";

const id="a".repeat(64);
const fixture={
 id:"theme-id",type:"WEBSITE",name:"Demo theme",revealMode:"VIDEO",revealVideoUrl:"https://legacy.invalid/intro.mp4",
 previewImage:"https://legacy.invalid/cover.png",colorPalette:{primary:"#000",secondary:"#222",accent:"#fff",background:"#fff",foreground:"#111"},
 fontPairing:{display:"Serif",body:"Sans",script:"Serif"},sectionOrder:["HERO"],
};
const theme=(decorAssets?: unknown)=>themeFormSchema.parse({...fixture,decorAssets});
beforeEach(()=>{
 vi.resetAllMocks();
 admin.mockResolvedValue({source:"workspace"});
 findFirst.mockResolvedValue({id:"theme-id"});
 update.mockResolvedValue({id:"theme-id",slug:"demo-theme",name:"Demo theme"});
});
it("resolves the ID on save and writes the dependency and server-derived URLs together without touching the cover",async()=>{
 resolve.mockResolvedValue({id,url:"https://assets.example/locked.mp4",webmUrl:"https://assets.example/locked.webm",posterUrl:"https://assets.example/locked.webp"});
 const result=await upsertThemeAction(theme({revealAssetId:id,revealVideoWebmUrl:"https://invalid.example/untrusted.webm"}));
 expect(result.success).toBe(true);
 expect(update).toHaveBeenCalledOnce();
 expect(update.mock.calls[0][0]).toMatchObject({
  where:{id:"theme-id",type:"WEBSITE"},
  data:{previewImage:fixture.previewImage,revealVideoUrl:"https://assets.example/locked.mp4",decorAssets:{
   revealAssetId:id,revealVideoWebmUrl:"https://assets.example/locked.webm",revealVideoPosterUrl:"https://assets.example/locked.webp",
  }},
 });
});
it("preserves existing legacy choices and rejects an unavailable shared ID without writing a theme",async()=>{
 expect((await upsertThemeAction(theme({revealVideoWebmUrl:"https://legacy.invalid/current.webm"}))).success).toBe(true);
 expect(resolve).not.toHaveBeenCalled();
 expect(update.mock.calls[0][0]).toMatchObject({data:{revealVideoUrl:fixture.revealVideoUrl,decorAssets:{revealVideoWebmUrl:"https://legacy.invalid/current.webm"}}});
 update.mockClear();
 resolve.mockResolvedValue(null);
 expect((await upsertThemeAction(theme({revealAssetId:id}))).success).toBe(false);
 expect(update).not.toHaveBeenCalled();
 admin.mockResolvedValue(null); resolve.mockClear();
 expect((await upsertThemeAction(theme({revealAssetId:id}))).success).toBe(false);
 expect(resolve).not.toHaveBeenCalled();
});
