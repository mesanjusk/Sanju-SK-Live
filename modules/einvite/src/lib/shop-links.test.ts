// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import { shopHref, websiteProductPath } from "./shop-links";

afterEach(() => vi.unstubAllEnvs());

test("a design links to its product page in the shop, and nowhere on the standalone site", () => {
  // The same id as websiteUuid() in IDBackend/platform/websites.js (tested there with this value).
  expect(websiteProductPath("64b000000000000000000001")).toBe("/catalogue/d4dafc93-b813-5abb-add0-439b89d198dc");
  expect(shopHref("64b000000000000000000001")).toBeUndefined();
  vi.stubEnv("SK_STORE_RUNTIME", "fresh");
  expect(shopHref("64b000000000000000000001")).toBe(websiteProductPath("64b000000000000000000001"));
  expect(shopHref()).toBe("/catalogue?category=wedding-websites");
});
