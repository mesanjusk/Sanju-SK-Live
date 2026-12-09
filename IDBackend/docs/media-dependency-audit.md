# Media library lifecycle gate (#116)

The staff reader continues to default to active, public Cloudinary images.
Admins can change only the display name, logical folder and tags of active
public records. Folder paths are application metadata, not Cloudinary folders.
The immutable original's URL, provider identity, version, visibility and status
are never modified by this API. Existing records start at metadata revision 0.
Use the observed revision for each edit; do not silently retry a conflict.

## Before enabling an archival action

Keep archival disabled until all of the following are proved on a non-production
fixture and then measured read-only in production:

1. Enumerate every asset writer and reader. Include listing image IDs and URLs,
   banners, uploaded videos/posters, legacy image rows, Calendar products,
   centre logos and approved artwork, Wedding PDF backgrounds/covers, E-Invite
   themes, assets, customer invitations, print templates and order snapshots.
   Include both native and consolidated collection names where applicable.
2. Compare asset IDs plus immutable provider version. For legacy URLs use exact
   provider account, public ID and version. Treat missing versions, derivative
   URLs, private signed URLs, unknown module ownership and timeouts as unresolved,
   not zero references. Do not print customer record IDs or URLs to logs.
3. Establish an indexed reverse-reference record and cover all lifecycle writes.
   Use bounded batches and an upper cursor, not an unrestricted scan in a web
   request. Model editors and historical snapshots separately; verify interrupted
   reconciliation resumes. No legacy record should be rewritten in the audit.
4. Before a reversible library-hide operation, require a complete fresh dependency
   check and atomically verify its revision; fail closed on unknowns or concurrent
   changes. Hiding must leave Cloudinary originals, linked historical documents,
   permissions and previously published URLs intact. Reversible restore is a
   distinct, audited action. Provider destruction is not part of this phase.
