import { createHash } from "node:crypto";
import { beforeEach, expect, it, vi } from "vitest";
const { command, auth } = vi.hoisted(() => ({ command: vi.fn(), auth: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { $runCommandRaw: command } }));
vi.mock("@/lib/invitation-admin-auth", () => ({ getInvitationAdmin: auth }));
import { listSharedReveals, resolveSharedReveal } from "./studio-reveal-library";
import { GET } from "@/app/api/admin/theme-assets/shared-reveals/route";

const providerAssetId="asset-from-cloudinary", publicId="sk-feed-videos/example", version=42;
const id=createHash("sha256").update("ours:"+providerAssetId+":"+version).digest("hex");
const root="https://res.cloudinary.com/ours/video/upload/";
const originalUrl=root+"v42/"+publicId+".mp4";
const row={_id:id,name:"Demo video",publicId,providerAssetId,version,format:"mp4",width:1920,height:1080,originalUrl,
 provider:"cloudinary",visibility:"public",status:"active",resourceType:"video"};
const batch=(...rows: unknown[])=>({ok:1,cursor:{firstBatch:rows}});
const request=(params="")=>new Request("https://www.example.invalid/api/admin/theme-assets/shared-reveals"+params);
beforeEach(()=>{vi.clearAllMocks();vi.stubEnv("CLOUDINARY_CLOUD_NAME","ours");});

it("derives separate, silent, version-pinned display URLs without upload or mutation",async()=>{
 command.mockResolvedValueOnce(batch(row));
 const item=await resolveSharedReveal(id);
 expect(item).toMatchObject({id,name:"Demo video"});
 expect(item?.url).toContain(root+"eo_5,so_0/c_fill,g_auto,h_960,w_540/fps_24/ac_none/");
 expect(item?.url.endsWith("/v42/"+publicId+".mp4")).toBe(true);
 expect(item?.webmUrl.endsWith("/v42/"+publicId+".webm")).toBe(true);
 expect(item?.posterUrl.endsWith("/v42/"+publicId+".webp")).toBe(true);
 expect(Object.values(item!)).not.toContain(originalUrl);
 expect(command).toHaveBeenCalledTimes(1);
 expect(command.mock.calls[0][0]).toMatchObject({find:"assets",filter:{_id:id,resourceType:"video",visibility:"public",status:"active",provider:"cloudinary"},limit:1,maxTimeMS:3000});
});
it.each([
 {visibility:"private"}, {status:"archived"}, {resourceType:"audio"}, {format:"mp3"},
 {height:0}, {provider:"other"},
 {originalUrl:originalUrl.replace("/ours/","/other/")}, {originalUrl:originalUrl+"?token=secret"},
 {originalUrl:originalUrl.replace("/v42/","/c_crop/v42/")}, {originalUrl:originalUrl.replace("/v42/","/v16/")},
 {_id:"e".repeat(64)}, {publicId:"../untrusted"},
])("does not derive a preview from ineligible asset metadata",async override=>{
 command.mockResolvedValueOnce(batch({...row,...override}));
 await expect(resolveSharedReveal(id)).resolves.toBeNull();
});
it("admin list uses fixed bounds and exposes no original or provider record data",async()=>{
 command.mockResolvedValueOnce(batch(row,{...row,_id:"bogus"}));
 const result=await listSharedReveals(2);
 expect(result.items).toHaveLength(1);
 expect(JSON.stringify(result)).not.toContain(providerAssetId);
 expect(JSON.stringify(result)).not.toContain(originalUrl);
 expect(command.mock.calls[0][0]).toMatchObject({limit:21,batchSize:21,singleBatch:true,skip:20,maxTimeMS:3000});
});
it("authenticates before reads and accepts already-verified workspace admins without another login",async()=>{
 auth.mockResolvedValueOnce(null);
 expect((await GET(request())).status).toBe(403);
 expect(command).not.toHaveBeenCalled();
 auth.mockResolvedValue({source:"workspace"});
 expect((await GET(request("?page=101"))).status).toBe(400);
 expect((await GET(request("?page=1&page=2"))).status).toBe(400);
 expect(command).not.toHaveBeenCalled();
 command.mockResolvedValueOnce(batch());
 const response=await GET(request("?page=2"));
 expect(response.status).toBe(200);
 expect(response.headers.get("cache-control")).toBe("private, no-store");
 expect((await response.json()).page).toBe(2);
});
