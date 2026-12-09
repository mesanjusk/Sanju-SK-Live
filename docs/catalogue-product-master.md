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

This phase does not expose variants to buyers or use their planned prices at checkout.
The admin UI, buyer selection, order snapshot and native Calendar/E-Invite/Wedding PDF
mapping are follow-up phases; existing storefront checkout and all legacy links and
prices continue to work through their present contracts.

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
