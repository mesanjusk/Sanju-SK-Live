# Shared media rollout (phase 1)
This PR introduces an additive public image registry in MongoDB (assets), a staff-only media library API and picker for products and print templates. New product uploads retain the supplied original; new E-Invite server uploads no longer downscale masters. Existing listing URLs remain intact; registered products also store parallel imageAssetIds. Unregistered legacy references stay null. No Cloudinary originals or MongoDB records are bulk deleted.
 
## Production migration gates
1. Audit actual live database name and credentials, record collection counts and checksums, back up MongoDB and Cloudinary (including historical account assets).
2. Inventory all URL, binary, base64 and static references, including calendar_artwork, calendar_products, centre logos, invitation themes/media/portraits, PDFs, video, banners, and frozen order snapshots. Classify public reusable assets separately from private client assets.
3. Import originals to Cloudinary (authenticated delivery for private assets), verify byte hashes/dimensions, register stable IDs and version references; preserve existing reads until parity. Do not expose centre artwork or customer images via the public picker. Do not replace old approved order references.
4. Move all module write paths and pickers to one shared service. Add asset usage tracking, versioning, scope checks and archival rather than hard deletion. Add indexes, pagination and thumbnails. Compare counts and exercise all product/PDF/invitation/calendar flows.
5. Remove legacy binary fields only after verified backup/restore and every reference has a verified replacement. Never delete source media during cutover.
6. Follow with unified product master, identity, design document model, order items, payments, production and export jobs, monitoring and deployment tests. This change does not claim completion of those milestones.
