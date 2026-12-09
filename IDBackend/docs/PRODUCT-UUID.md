# Canonical product UUIDs (#178)

`listings.productUuid` is an additive, server-issued UUID v4 for canonical products.
It does not replace the MongoDB ObjectId, slug, URLs, or historical product/order
references. Legacy listings can continue to work without it. It is not part of
public projection/browsing and is not accepted from the listing form. Internal
consumers must explicitly select it (Mongoose: `+productUuid`). Calendar, Wedding
PDF and E-Invite require explicit catalogue mappings, not same-name inference.

The named partial unique index only covers present strings. The canonical listing
creation endpoint checks it before accepting uploads or creating a listing; it
fails with 503 if the index is unavailable. Existing reads and updates do not
depend on it. The index should be verified against the intended database during
rollout; do not replace/remove another index if MongoDB reports an index conflict.

## Historical listings (separate maintenance step)

From `IDBackend`, inject `SK_PRODUCT_UUID_MONGO_URI` from an approved secret store,
then run `node scripts/backfillProductUuids.js --database=<verified-db>`.
The URI must itself name that database. The command defaults to a read-only audit
and prints counts, not rows or UUIDs. The audit should show zero invalid values
and zero duplicate groups before any write. Investigate existing UUID values and
do not reassign them.

After backup/restore and target verification, an operator can repeat the command
with `--apply --limit=200` (1–1000 per run). This requires index/write privileges
and sets the UUID only where the field is absent at write time. Repeat the default
read-only audit to confirm zero missing UUIDs, invalid results, and duplicates.
A request racing the backfill cannot overwrite an assigned UUID. No migration
runs automatically at application startup.
