# Product master (Issue #116, additive first phase)

The current storefront `Listing` remains the product of record for its existing product
ID, slug, base pricing, publication and public URL. Product-master variant configuration
lives on that same MongoDB document; this adds no competing product collection. Existing
records need no backfill, and the normal public API omits the new configuration.

Authorized product managers and administrators can read and replace variant configuration
with `GET /api/listings/<listing-id>/master` and `PUT` to the same route.
A PUT accepts the last read revision, the product kind (physical/digital/hybrid) and a
bounded list of variants. Example:

```json
{
  "revision": 0,
  "kind": "physical",
  "variants": [{
    "code": "IVORY-A5",
    "name": "Ivory A5",
    "size": "A5",
    "material": "350 GSM",
    "customization": "Foil available",
    "active": true,
    "pricing": [{"minQty": 100, "maxQty": 499, "unitPricePaise": 1850}]
  }]
}
```

Codes are unique per listing and normalized to uppercase. Slabs price one unit in
integer paise, have inclusive non-overlapping quantity bounds, and may omit a maximum
for an open final slab. Omitting slabs leaves the variant unpriced. Concurrent edits
with a stale revision are rejected rather than replacing newer settings. Clearing all
variants is an explicit authorized PUT with the current revision and an empty array.

Configured variant pricing is not used at checkout. The admin UI edits these settings,
and published listings can opt in to showing limited quote metadata (see below).
Order snapshots and native-module product identity consolidation remain follow-up work;
existing storefront checkout, links and prices stay on their present contracts.

## Native studio product discovery

In the unified workspace, **Products → Studio products** reads published Calendar,
Wedding PDF and E-Invite entries from the same public projections used by the storefront.
It does not copy or link MongoDB records. The stable references are
`calendar:<table|wall>:<3|6>`, `wedding-pdf:<theme-id>` and `invitation:<theme-id>`.
They resolve to existing public links, not new routes. Editing still takes place in the
appropriate studio; no legacy checkout prices, centre links, payment settings or orders
are changed.

`GET /api/sk-unified/catalogue?view=native-products&source=calendar&page=1&q=table`
returns at most 24 safe public references from one studio, with stable sort, a bounded
offset and a literal search. The default public catalogue response is unchanged.

## Customer quote options

A staff member with product-management permission can explicitly enable **Show active
options for WhatsApp quotes** in a physical or hybrid product’s variant editor.
The optional flag defaults to off for existing configuration and is protected by the
same compare-and-set revision as the rest of the master. No customer data is created
by enabling it.

The storefront uses only the active option codes, names, sizes and materials from
published listings. Variant note fields, pricing slabs, revisions and administrative
metadata are not served. A customer can choose an option and open a WhatsApp quote
request that identifies the existing product and stable variant code. It does not
suggest the standard unit price applies to the selected option. No messages are sent
automatically and cart, checkout, base prices and legacy product URLs are unchanged.

## Read-only design manifests (version 1)

**Products → Studio products → Design reference** describes real published Calendar,
Wedding PDF, and E‑Invite designs through one manifest shape. Calendar gives its native
format code and front/back convention, Wedding PDF gives the configured page count,
and E‑Invite identifies a web layout. No immutable native revision or physical trim is
inferred where the source does not supply it.

**Products → Design reference** on a physical item follows its current enabled print
template to the published immutable revision record. Only that matching revision
supplies the version, schema version, configured page count and exact trim in millimetres.
An old template without a corresponding revision returns no manifest. Both views use
existing product links; they never return artwork, renderable fields, buyer data,
order snapshots, pricing, or archive/history records.

The read-only physical request is
`GET /api/sk-unified/catalogue?view=design-manifest&source=print&id=<listing-id>`.
The Studio Products view returns native manifests additively alongside its existing rows.
The default catalogue response remains unchanged. This contract supports discovery,
not cross-editor import or modification.

## Product search indexing

An authorized product administrator can open **Search indexing settings** below an
existing product name in the Products workspace. The setting defaults to existing
indexing behavior and does not change any records on deployment. An explicit exclusion
removes the product from the site’s SEO discovery list and product sitemaps, and requests
`noindex, follow` on its existing product page. Search engines update on their own schedule.

This is not a publication, privacy or sales toggle. The product remains on its current
storefront paths, with the same availability, direct link, Google Merchant listing,
checkout and price. Only the dedicated authenticated settings request can write this
flag; a concurrent editor’s change is not overwritten.

## Optional Calendar-to-storefront catalogue crosswalk

**Products → Calendar product links** is available to workspace administrators.
The four native configurations (table or wall, 3- or 6-page format) may each be
explicitly linked to one eligible existing storefront Listing ID. The editor stores
no inferred associations. A listing may be linked to only one configuration until
there is an approved variant-level crosswalk.

The unconfigured state is empty and requires no data seed or migration. The four
links are stored in one versioned document in the existing MongoDB
`catalogue_link_settings` collection. Writes compare the full registry revision
to avoid concurrent overwrites. An unhealthy link is shown as unavailable, never
silently replaced or treated as a current association. Admins may clear a link.

This is catalogue identity metadata only. It does not map centre-specific
`calendar_products`, reassign customers, read native requests, affect public links
or prices, alter Calendar formats/layouts, or adopt any requests into CommerceOrder.
