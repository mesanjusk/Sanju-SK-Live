import { createHash } from "node:crypto";

/**
 * Ordered through the sanjusk.in cart: the customer fills in everything with
 * the live editor, and staff publish it from the order. Also in
 * IDBackend/platform/websites.js.
 */
export const SHOP_ORDER_MODE = "SHOP_ORDER";

/** True inside sanjusk.in, false on the standalone invitation site. */
export function isShopSite() {
  return ["fresh", "embedded"].includes(process.env.SK_STORE_RUNTIME ?? "");
}

const NAMESPACE = Buffer.from("6f1c2a5e9d3b5c7a8e412b9d0c7f3a10", "hex");

/** The product page of a website design on sanjusk.in: UUID v5, as in IDBackend/platform/websites.js. */
export function websiteProductPath(themeId: string) {
  const hash = createHash("sha1").update(NAMESPACE).update(`website:${themeId}`).digest().subarray(0, 16);
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  return "/catalogue/" + hash.toString("hex").replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, "$1-$2-$3-$4-$5");
}

/** Where "order this design" goes, or undefined on the standalone invitation site. */
export function shopHref(themeId?: string | null) {
  if (!isShopSite()) return undefined;
  return themeId ? websiteProductPath(themeId) : "/catalogue?category=wedding-websites";
}
