# SANJUSK.IN release verification

The public Render release must continue serving the configured fresh MongoDB
database. Do not switch DB mode to validate a release. Check Render first, then
test the exact live commit rather than the latest branch tip:

    node scripts/smoke-sanjusk-live.mjs <full-commit-sha>

This check verifies readiness (GET and HEAD), production identity, representative
public pages and JSON APIs, denied guest library access, and the workspace login
redirect. It sends no credentials, follows no redirects and never writes data.
A prior revision, wrong DB mode or non-ready health response stops the script.
Run again after Render is live if a startup/network timeout occurred.

## Additional acceptance for signed-in or data changes

- Enter from the actual workspace and test authorized roles via an existing
  approved session or disposable sandbox identity. Anonymous and wrong-role
  tests must still fail. Never create a production order merely to smoke a route.
- Media: select known, non-sensitive registered artwork, verify the editor
  preview without publishing, and confirm the original URL, dimensions and
  immutable version remain intact. Do not upload a fixture to a live library
  unless its individual cleanup was verified before upload. Checks using local
  fixtures are useful evidence, not production asset verification.
- Pricing and orders: replay stale and duplicate operations in isolation.
  Use a sandbox receiver for MISBoth synchronization and signed payment
  verification. Do not test payments or WhatsApp sends against real customers.
- Print: verify physical page size and the original artwork's effective DPI;
  don't confuse an optimized preview or an upscaled original with source detail.
  Check the exact Calendar imposition separately from print template checks.
- Destructive actions: no blanket archive, media reset, or database cutover.
  Require complete affected-reference coverage, a restore rehearsal in isolation,
  and a precise reviewed batch. Never remove Cloudinary originals, approved
  historical records, customers or orders.

Record the Render deployment ID, exact commit and observed evidence in #116.
A green build alone is not full platform acceptance.
