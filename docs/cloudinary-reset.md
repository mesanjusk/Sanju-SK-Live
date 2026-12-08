# Replace instead of migrate (Issue #116)
Owner requested 8 Dec 2026: delete replaceable non-Cloudinary media and re-upload. No need to migrate legacy binary bytes. This PR changes new calendar artwork and additional-product image uploads to authenticated Cloudinary with verified bytes, storing asset references in MongoDB. Existing legacy reads work until reset. It does not auto-delete anything at deployment.
 
Before cleanup: confirm live Cloudinary credentials and test a real private upload/download, check a backup exists, run inventory. From IDBackend in the authorized production environment:
- node scripts/reset-legacy-media.js --fresh --preview
- node scripts/reset-legacy-media.js --fresh --apply DELETE-REPLACEABLE-LEGACY-MEDIA

Use --embedded only for the explicitly selected sanjusk database. Preview reports aggregate counts. Apply clears legacy calendar artwork binary fields and approval flags, calendar product binary fields, and non-Cloudinary listing image references, retaining all records and Cloudinary URLs including old accounts. It does not clear mixed registered/binary artwork, centre logos, order snapshots, invitation assets, static UI files or nested templates, and does not delete external objects. Those paths require separate code and a dependency audit. Re-upload affected catalogue/calendar artwork after reset. Do not run automatically during build/start. The current Render service does not list Cloudinary keys directly; linked group configuration may differ. Verify credentials without exposing secret values. Full Issue #116 remains open.
