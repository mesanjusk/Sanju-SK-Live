// @vitest-environment node
import { afterEach, beforeEach, expect, test, vi } from "vitest";

const { find, start } = vi.hoisted(() => ({ find: vi.fn(), start: vi.fn() }));
vi.mock("@/lib/db", () => ({ db: { theme: { findUnique: find } } }));
vi.mock("@/lib/actions/live-invitation", () => ({ startLiveInvitationAction: start }));
import { POST } from "./route";

const theme = { type: "WEBSITE", isPublished: true, eventCategory: "wedding" };
const order = (body: unknown, headers = {}) =>
  POST(new Request("https://www.sanjusk.in/api/shop-website", { method: "POST", headers: { "x-forwarded-for": "10.0.0.1", ...headers }, body: JSON.stringify(body) }));

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("SK_STORE_RUNTIME", "fresh");
  find.mockResolvedValue(theme);
  start.mockResolvedValue({ success: true, data: { invitationId: "0123456789abcdef01234567" } });
});
afterEach(() => vi.unstubAllEnvs());

test("starts a private draft of a published design", async () => {
  const response = await order({ design: "kamal" }, { "sec-fetch-site": "same-origin" });
  expect(response.status).toBe(201);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ invitationId: "0123456789abcdef01234567" });
  expect(start).toHaveBeenCalledWith({ themeSlug: "kamal", category: "wedding" });
});

test("refuses other sites, hidden designs, bad input and the standalone site", async () => {
  expect((await order({ design: "kamal" }, { "sec-fetch-site": "cross-site" })).status).toBe(403);
  expect((await order({ design: { $ne: "" } })).status).toBe(404);
  expect(find).not.toHaveBeenCalled();
  find.mockResolvedValue({ ...theme, isPublished: false });
  expect((await order({ design: "kamal" })).status).toBe(404);
  find.mockResolvedValue({ ...theme, type: "PDF" });
  expect((await order({ design: "kamal" })).status).toBe(404);
  vi.stubEnv("SK_STORE_RUNTIME", "");
  expect((await order({ design: "kamal" })).status).toBe(404);
  expect(start).not.toHaveBeenCalled();
});

test("one address cannot start endless drafts", async () => {
  const statuses = [];
  for (let i = 0; i < 21; i += 1) statuses.push((await order({ design: "kamal" }, { "x-forwarded-for": "9.9.9.9, 10.0.0.77" })).status);
  expect(statuses.slice(0, 20).every((status) => status === 201)).toBe(true);
  expect(statuses[20]).toBe(429);
  expect((await order({ design: "kamal" }, { "x-forwarded-for": "10.0.0.78" })).status).toBe(201);
});
