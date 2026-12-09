// @vitest-environment node

// Use one native realm for Request, FormData and File when testing multipart uploads.
import { beforeEach, expect, it, vi } from "vitest";
const { native, invitation, register, read }=vi.hoisted(()=>({native:vi.fn(),invitation:vi.fn(),register:vi.fn(),read:vi.fn()}));
vi.mock("@/lib/admin-guard",()=>({getAdmin:native}));
vi.mock("@/lib/invitation-admin-auth",()=>({getInvitationAdmin:invitation}));
vi.mock("@/lib/media/cloudinary",()=>({isCloudinaryConfigured:()=>true}));
vi.mock("@/lib/media/studio-audio-library",()=>({registerStudioAudio:register,readStudioAudio:read}));
import {GET} from "../library/route";
import {POST} from "./route";

const library=(query="")=>new Request("https://example.test/api/admin/music/library"+query);
function upload() {
 const body=new FormData();
 body.set("file",new File(["audio"],"fixture.mp3",{type:"audio/mpeg"}));
 return new Request("https://example.test/api/admin/music/upload",{method:"POST",body});
}
beforeEach(()=>vi.resetAllMocks());
it("does not read private or shared music for a signed-out caller",async()=>{
 expect((await GET(library())).status).toBe(403);
 expect(read).not.toHaveBeenCalled();
});
it("permits bounded shared music lookup with a verified workspace session",async()=>{
 invitation.mockResolvedValue({source:"workspace"});
 read.mockResolvedValue({items:[],hasMore:false,page:2});
 expect((await GET(library("?page=2"))).status).toBe(200);
 expect(read).toHaveBeenCalledWith(2);
 expect((await GET(library("?page=2&page=3"))).status).toBe(400);
 expect((await GET(library("?page=1000"))).status).toBe(400);
});
it("keeps the workspace theme's read permission from authorizing native catalogue upload",async()=>{
 invitation.mockResolvedValue({source:"workspace"});
 expect((await POST(upload())).status).toBe(403);
 expect(register).not.toHaveBeenCalled();
 native.mockResolvedValue({source:"invitation"});
 register.mockResolvedValue({_id:"shared-id",originalUrl:"https://example.test/original.mp3"});
 const response=await POST(upload());
 expect(response.status).toBe(200);
 expect(response.headers.get("Cache-Control")).toBe("private, no-store");
 expect(await response.json()).toEqual({url:"https://example.test/original.mp3",assetId:"shared-id"});
});
