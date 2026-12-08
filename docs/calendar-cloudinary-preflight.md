# Issue #116 — media migration preflight
This is the next additive phase after PR #115. It adds a read-only inventory CLI for the actual selected MongoDB database, plus a protected Cloudinary upload/read-back helper and tests. The runtime routes still use the existing calendar data; the helper is not wired to writes yet.

## Run the preflight on an authorized environment
Use Node 22, installed IDBackend dependencies, and the production service environment (do not paste credentials into chat or commit them). From IDBackend:
- `node scripts/audit-media-migration.js --fresh` for an explicitly named sanjusk_fresh URI.
- `node scripts/audit-media-migration.js --embedded` for an explicitly named sanjusk URI.

The script emits aggregate record counts, binary bytes, within-scope duplicate hashes counted (not printed), and storage-provider classifications. It does not write to MongoDB, contact Cloudinary or print customer records. A missing collection is reported as null. It does not assert URL reachability, inventory every nested design reference, or certify completeness.

## Migration gate
1. Confirm actual production runtime and cloud, create verified backup and restore rehearsal, then run the preflight.
2. In a staging environment, exercise the new private helper against a test image. It uploads an authenticated asset without overwriting, reads it back through a short-lived signed download endpoint, and verifies exact SHA-256 and bytes. Never expose its signed URL. Confirm unauthorized access fails against actual account settings.
3. Add a bounded migration job for each calendar artwork original and preview, with resumable status, scope checks, immutable metadata and CAS checks against the source document. Keep MongoDB binaries and reads until parity.
4. Update calendar read/write paths and private asset picker, then test approvals, private links, print outputs and rollback. Extend to centre logos and product images.
5. Remove legacy binary fields only after full verified parity, operator approval and recoverable backup. Do not remove existing assets during this phase.

The helper currently creates a fresh private Cloudinary object on each invocation; it is not yet a retry-safe migration job. Do not call it in bulk production code until staging passes and the usage registry and resumable migration job are implemented.
