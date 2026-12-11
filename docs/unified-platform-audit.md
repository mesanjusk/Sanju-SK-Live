# Unified SanjuSK platform: integration audit (phase 0)

This audit is read-only. Nothing was changed in either repository's database or in
MIS Both. It covers step 1 of the master prompt, "Audit both repositories", from source code only.
Steps 2–10 need database and hosting access that this work does not have (see
[Blockers](#blockers)).

Audited:
- `mesanjusk/MIS-Both-` at `17c271c` (5 Dec 2026)
- `mesanjusk/Sanju-SK-Live` at `ecc31d2` (11 Dec 2026, live on Render)

## 1. Current state

| | MIS Both | SanjuSK Live |
|---|---|---|
| Role | Internal ERP, production since 2024, >10,000 records | Public storefront + SK Design Studio |
| Backend | Express, CommonJS, Mongoose, 70 route files | Express ESM inside a unified Next.js server |
| Database | `MONGO_URI` (MIS database) | `MONGODB_URI`, database `sanjusk` |
| Live data | Authoritative customers, items, orders, accounts | 0 products, 0 orders, 0 customers, 1 admin user (startup log 11 Dec 2026 14:14 UTC) |
| Staff auth | `Users` (User_name + Password, JWT `ACCESS_TOKEN_SECRET`, `Session_version`) | own `users` + `roles`, granular permissions |
| Existing link | `/api/website-orders/webhook` (HMAC `MIS_WEB_ORDER_SECRET`) → `websiteorders` review inbox | `IDBackend/utils/orderSync.js` sends signed order events |

The website database is effectively empty, so there's nothing to migrate from it. Every
business master that matters is in MIS.

## 2. Masters that already exist in MIS (reuse, don't duplicate)

| Master | MIS model (collection) | Identity | Notes for integration |
|---|---|---|---|
| Category / subcategory | `Itemgroup` (`itemgroups`) | `Item_group_uuid`, `parentGroup_uuid` | Has hierarchy and `groupType` (finished_goods, raw_materials, services, consumables, outsourced_work, general). **No slug, image, display order, website visibility or SEO fields.** `Item_group_uuid` isn't required or unique, so it must be audited for blanks and duplicates. |
| Item | `Items` (`items`) | `Item_uuid` | `Item_group` is a **name** reference, not a UUID. `itemType` separates finished items from raw materials, services and consumables, which is the basis for "catalogue candidates". `Item_uuid` isn't required or unique. |
| Wedding card designs | embedded `weddingCardVariants[]` on **both** `Items` and `RateCard` | `brand` + `code` (e.g. SK(M) 1234) | No per-design UUID. Up to 6 images per design. Which copy is authoritative must be checked in the live data. Thousands of embedded variants risk the 16 MB document limit. |
| Rate card | `RateCard` (`ratecards`) | `rateCard_uuid` (unique) | `pricingType` per_sqft / per_piece / slab, `minBillingSqft`, `minQty`, slabs with flatPrice, `gstPercent`, `itemUuid` / `itemGroupUuid` links |
| Customer | `Customers` (`customers`) | `Customer_uuid`, additive `Customer_identity_key` (partial unique) | `Mobile_number` is **unique sparse**. Several services normalise numbers when matching, but there's no stored normalised field, so its format must be audited. Vendors share this collection (`PartyRoles`). Opening balances are here, so the public API must never return raw rows. |
| Order | `Orders` (`orders`) | `Order_uuid` (unique), `Order_Number` (unique) | 17 stages in `constants/orderStages.js` (see §5) |
| Website intake | `WebsiteOrder` (`websiteorders`) | `externalOrderRef` (unique) | Review inbox: new / reviewed / linked / dismissed. Linking to an MIS order is manual. No financial posting, which is correct. |

## 3. Pricing engine (MIS, server side)

- `utils/rateCardPricing.js` `computeRateCardAmount`:
  - per_sqft with minimum billing area, per_piece, and slab (flatPrice or ratePerPiece).
  - Width and height are **feet only**, so inch, mm and cm conversion has to be added in one place.
  - `computeGst` exists.
  - Values are **not rounded** to paise.
- `utils/weddingCardPricing.js`:
  - Card rate = original × (1 + markup%, default 10) × (1 − discount%).
  - Printing and packing are charged per 100; design once; name label per label; one "other" service.
  - All rounded to 2 decimals on the server.
  - `encodePrice` implements the private N-A-G-P-U-R-C-I-T-Y cipher.
  - `calculateWeddingBreakdown` exposes supplier cost and contribution and **must stay staff-only**.
  - `withCalculatedPrices` returns `codedPrice`, which is also staff-only.
- The website currently has its own quantity-slab pricing (`Listing.quantityPricing`) and the new product form. That is a **second pricing engine** and has to give way to the MIS engine (the prompt forbids two engines).

## 4. Collision analysis: why the website must not simply point at the MIS database

Mongoose models in both apps map to the **same collection names**:

| Collection | MIS meaning | Website meaning |
|---|---|---|
| `users` | Staff with `Password`, `Mobile_number`, ledger fields | Website staff/admin accounts |
| `customers` | Customer + vendor master with balances | Website customer accounts (`customerUuid`) |
| `orders` | Production orders with `Order_Number` | Legacy website `Order` model / raw `orders` access |

Other risks:
- MIS `config/mongo.js` runs `mongoose.connection.syncIndexes()` when `NODE_ENV` is not `production`. That **drops any index MIS doesn't define** on its collections. A staging run of MIS against a shared database would silently remove website-added indexes on shared collections.
- The website initializer (`platform/collections.js`) creates indexes on `users`, `customers` and `orders`-family names. Pointed at the MIS database, it would try to add unique indexes to MIS's live collections.
- The two `users` schemas and password formats differ, so they must not be merged (the prompt says so too).

**Conclusion:** keep the website's `sanjusk` database for website-only data (design documents, design revisions, templates, carts, sessions, catalogue projection). Reach MIS masters **only through a new authenticated MIS API**, never by sharing the connection string. This matches the prompt's "isolated website-specific storage" option and avoids every collision above.

## 5. Order stage mapping (proposal; needs owner confirmation)

| Prompt stage | Existing MIS stage(s) |
|---|---|
| Today's New | `enquiry`, `quoted`, `approved` (created today) |
| Design Pending | `new_design`, `old_design` |
| Design in Progress | `new_design` / `old_design` with an assigned designer (no separate stage today) |
| Customer Approval | `approval`, `customer` |
| Ready for Print | `ready_to_print` |
| In Printing | `print` |
| Post Printing | `fitting`, `bind_packing` |
| Ready | `ready` |
| Delivered | `delivered`, `paid` |
| Hold / Cancelled | `hold`, `cancelled`, `lost` |

MIS has no "Pending" stage. The proposal is to keep the MIS stages as they are and show customers a reduced public status set derived from them.

## 6. Proposed architecture

```
SanjuSK.in (Next.js, Render)                     MIS Both (Render)
 ├─ sanjusk DB: designs, templates,               ├─ MIS DB (authoritative)
 │  carts, sessions, catalogue projection         │   itemgroups, items, ratecards,
 │                                                │   customers, orders, websiteorders
 └─ calls ──► MIS Commerce API  (/api/commerce/v1, service token + HMAC)
               • GET  categories (website-visible only)
               • GET  products / product (published, customer-safe fields)
               • POST price-quote  → MIS pricing engine, returns customer-safe lines + quoteToken
               • POST customers/resolve (after OTP verified on website)
               • POST orders (idempotency key = website order UUID) → websiteorders
```

- **One pricing engine:**
  - The website stops computing prices. It calls MIS `price-quote` and shows only the selling lines it returns.
  - The order stores the signed pricing snapshot.
  - MIS re-verifies the snapshot on intake.
- **Catalogue:**
  - New additive fields on `itemgroups` (slug, image, order, websiteVisible, SEO).
  - New additive `catalogueProduct` records in MIS (one Item → many product UUIDs; wedding card designs get stable product UUIDs keyed by item + brand + code).
  - The website keeps a read-only cached projection for fast Pinterest browsing.
- **Customers:**
  - The website verifies OTP and then asks MIS to resolve the mobile number.
  - If exactly one match, the accounts are linked. If there's no match, MIS creates the customer. If there are several, the case goes to a reconciliation queue.
  - Mobile numbers are normalised to E.164 in a new additive field; the existing `Mobile_number` is left as it is.
- **Admin:**
  - MIS becomes the place to manage products, categories, rates and media.
  - The website admin is reduced step by step to studio and template work, signed in through MIS identity.

## 7. Phased plan

Each phase is additive and reversible, and needs approval before any production database change.

0. **Audit (this document)** and database inventory: counts, UUID blanks and duplicates, which wedding-card copy is authoritative, largest document sizes. Read-only.
1. **Backup and staging:** verified backup of the MIS database, staging clone, restore drill. Owner action or credentials needed.
2. **MIS additive schema:**
   - Itemgroup website/SEO fields.
   - catalogueProduct collection.
   - Normalised mobile field.
   - Dry-run migration scripts with a report-only mode.
3. **MIS Commerce API v1:** read-only categories, products and price quotes with a customer-safe field allow-list, plus contract tests. Service token added in Render env vars.
4. **Website reads from MIS:** the storefront, product page and calculator use the API. The website's own pricing and product form become read-only, then are removed once parity is confirmed.
5. **Customers:** OTP and MIS resolve/link.
6. **Orders:** the existing webhook is extended with product, variant, design and pricing snapshot fields and an idempotency key, and the stage mapping is shown to customers.
7. **MIS product workspace:**
   - Grid and table views and the 13 item tabs.
   - Media library consolidation.
   - Permissions extended.

## Blockers

These need the owner.

1. **MIS database access** for the read-only inventory:
   - Either a read-only MongoDB user for the MIS database, or run the inventory script yourself.
   - Credentials must never be pasted in chat.
   - The MIS service isn't in the Render workspace this session can see, and no MIS database is reachable from here.
2. **Backup and staging clone:** needs Atlas (or equivalent) project access, or the owner runs `mongodump`/Atlas snapshot plus restore.
3. **Write access to MIS-Both-:** this session can read it but not push. Its `CLAUDE.md` says "push directly to main". For a production ERP, changes should go through pull requests unless the owner confirms otherwise.
4. **The master prompt was cut off** in section 14 ("Indexed UU…"). Sections 14 onward (performance/security details and anything after) haven't been seen.
5. **Payment gateway, OTP/SMS provider:** which provider, and who pays (no paid services without approval).
