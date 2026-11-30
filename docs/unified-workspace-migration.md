# Unified SK workspace migration
Phase one: website WhatsApp checkout, protected calendar JWT exchange, general product job sheets. Existing payment verification and webhook reconciliation remain available.
Next steps before switching production:
- Port Vite routes, SEO HTML, product slugs, styles and checkout to Next App Router; preserve calendar private links and print geometry. Use path namespaces (/calendar, /api/calendar) and do not expose private tokens in SEO.
- Deploy a staging Render service. Keep old services running until parity, load, rollback and signed-link checks pass.
- Use one MongoDB Atlas cluster with separate named databases initially; copy calendar collections with original BSON IDs, indexes and binary assets, verify counts and checksums, then switch URI. Preserve APP_SECRET exactly for issued links; never publish connection strings.
- Move calendar artwork to authenticated Cloudinary assets only after successful backup and access-policy testing; retain private customer authorization, approval state, high-resolution original and preview separation. Never expose direct public URLs for private artwork. Do not delete MongoDB copies until verified.
- Build generic sheet imposition for non-calendar approved production artwork; job sheets are not print-ready imposition.
- Preserve historical payment records and reconcile existing payments. New orders are WhatsApp requests, not confirmed payments.
