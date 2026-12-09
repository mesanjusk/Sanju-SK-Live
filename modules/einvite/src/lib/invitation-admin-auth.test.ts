// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const { jarGet, nativeAdmin, fetchMock } = vi.hoisted(() => ({
  jarGet: vi.fn(), nativeAdmin: vi.fn(), fetchMock: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("react", () => ({ cache: (fn: unknown) => fn }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: jarGet }) }));
vi.mock("@/lib/admin-guard", () => ({ getAdmin: nativeAdmin }));

import { getInvitationAdmin } from "./invitation-admin-auth";

const id = "0123456789abcdef01234567";
const studioIdentity = { id, name: "Native Admin", email: "office@example.com" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SK_STORE_RUNTIME", "fresh");
  vi.stubEnv("SK_EMBEDDED_PORT", "3000");
  vi.stubGlobal("fetch", fetchMock);
  nativeAdmin.mockResolvedValue(null);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test("active workspace administrator uses the scoped server-only recheck", async () => {
  jarGet.mockReturnValue({ value: "workspace.cookie" });
  fetchMock.mockResolvedValue(Response.json({ id, name: "Workspace Admin" }));
  expect(await getInvitationAdmin()).toEqual({ source: "workspace", id, name: "Workspace Admin" });
  expect(jarGet).toHaveBeenCalledWith("sk_invite_admin");
  expect(fetchMock).toHaveBeenCalledWith("http://127.0.0.1:3000/_sk-store/api/pdf-studio-auth/invitation/verify",
    expect.objectContaining({ method: "POST", headers: { Authorization: "Bearer workspace.cookie" }, cache: "no-store", redirect: "error" }));
  expect(nativeAdmin).not.toHaveBeenCalled();
});

test("guests, revoked staff roles and unavailable verification do not obtain admin access", async () => {
  expect(await getInvitationAdmin()).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
  jarGet.mockReturnValue({ value: "revoked.cookie" });
  for (const status of [401, 403, 503]) {
    fetchMock.mockResolvedValue(new Response(null, { status }));
    expect(await getInvitationAdmin()).toBeNull();
  }
  fetchMock.mockResolvedValue(Response.json({ id: "invalid", name: "Workspace Admin" }));
  expect(await getInvitationAdmin()).toBeNull();
  fetchMock.mockRejectedValue(new Error("Unavailable"));
  expect(await getInvitationAdmin()).toBeNull();
});

test("the old native invitation admin remains valid without a workspace cookie", async () => {
  nativeAdmin.mockResolvedValue(studioIdentity);
  vi.stubEnv("SK_STORE_RUNTIME", "standalone");
  jarGet.mockReturnValue({ value: "workspace.cookie" });
  expect(await getInvitationAdmin()).toEqual({ source: "invitation", ...studioIdentity });
  expect(jarGet).not.toHaveBeenCalled();
  expect(fetchMock).not.toHaveBeenCalled();
});
