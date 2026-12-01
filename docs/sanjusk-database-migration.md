# Consolidate data into sanjusk
The runtime reads its existing source connection. Set SK_MIGRATION_TARGET_URI and SK_MIGRATION_COPY=1 via Render environment, never commit credentials. The copy preserves IDs, raw BSON data and indexes and verifies counts plus canonical BSON fingerprints. It refuses unclaimed existing target collections, collisions, and changed documents; no source deletion, target overwrites or automatic connection switch. The manifest in __sk_migration_manifest records ownership and verified snapshots. A snapshot is not a live cutover: a maintenance window, final change reconciliation (including deletions), asset verification and explicit connection switch are required. Keep both existing services and connections until verified. Existing private links require retaining APP_SECRET.

## Compare the snapshot with the current sources

Run `node IDBackend/scripts/auditSharedDatabase.mjs` from an environment with
network access to all four databases and read permissions for documents,
collection metadata and indexes. Set `SK_MIGRATION_TARGET_URI` and set
`SK_WEBSITE_SOURCE_URI`, `SK_CALENDAR_SOURCE_URI`, `SK_EINVITE_SOURCE_URI`
with their matching `_SOURCE_DB` names. The script reads the credentials from
the environment and reports collection names and counts only. It exits with 2
when there are differences, ownership issues, or an incomplete source audit.

Source-only IDs are candidates for insertion. Target-only IDs can be source
deletions or records created independently on the target. Review ownership and
write history before applying either. Changed IDs require a conflict decision if
both sides accepted writes. The audit compares compound indexes in key order and
checks collection options. Run it again with source and target writers paused
during the final migration window. Keep independent backups of all four
databases before reconciling data.

The dry run also reports counts of identical payloads under different IDs
and records sharing an existing business key, such as an invitation slug or
a Calendar import key. It does not print document IDs or business-key values.
Review record ownership, customer history, and inbound references before
merging any candidate. Display names are never used as business keys.

The legacy SK Digital Render service can also run the website comparison
against its own active connection once at startup. Set `SK_MIGRATION_AUDIT=1`
on that service where the migration target connection is already configured.
The `SK_MIGRATION_AUDIT` log entry contains aggregate results by collection.
