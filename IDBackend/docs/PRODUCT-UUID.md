# Canonical product UUIDs (#178)

`listings.productUuid` is an additive, server-issued UUID v4 for canonical products.
It does not replace the MongoDB ObjectId, slug, URLs, or historical product/order
references. Legacy listings can continue to work without it. It is not part of
public projection/browsing and is not accepted from the listing form. Internal
consumers must explicitly select it (Mongoose: `+productUuid`). Calendar, Wedding
PDF and E-Invite require explicit catalogue mappings, not same-name inference.

The named partial unique index only covers present strings. The canonical listing
creation endpoint only checks its definition via `listIndexes` before accepting
uploads or creating a listing. This read has a 3-second server-side limit, shares
overlapping checks, and caches success for 30 seconds. Existing reads and updates
are independent. The application principal needs `listIndexes` (not `createIndex`)
on `listings`. If the exact index cannot be verified, product creation returns
503. Before deployment, provision it with the isolated command below, confirm
the runtime principal can list it, and do not remove another index on conflict.

## Historical listings (separate maintenance step)

From `IDBackend`, inject `SK_PRODUCT_UUID_MONGO_URI` from an approved secret store,
then run `node scripts/backfillProductUuids.js --database=<verified-db>`.
The URI must itself name that database. The command defaults to a read-only audit
and prints counts, not rows or UUIDs. The audit should show zero invalid values
and zero duplicate groups before any write. Investigate existing UUID values and
do not reassign them.

After target verification, an operator with index privileges runs
`--prepare-index` as a separate step; this does not change product documents
and declines to proceed if the audit isn't clean. After backup/restore
verification, use `--apply --limit=200` (1–1000 per run) with write and
index-read privileges. It sets the UUID only where the field is absent at
write time. Repeat the default
read-only audit to confirm zero missing UUIDs, invalid results, and duplicates.
A request racing the backfill cannot overwrite an assigned UUID. No migration
runs automatically at application startup.
