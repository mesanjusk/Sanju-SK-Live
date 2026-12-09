# Staged authenticated E-Invite photo delivery

The E-Invite photo upload API can write **new JPEG and PNG** gallery images and portraits to authenticated Cloudinary storage, without altering any older customer links. Asset metadata is stored in the existing MongoDB `assets` registry as private, source `einvite-customer-photo`, scoped to the invitation and photo role. Unlinking or replacing a photo revokes application delivery; no automatic cleanup deletes Cloudinary originals. Older photos, videos, audio and public theme media retain their existing paths.

## Enable only after a controlled verification

The new write lane is disabled unless `SK_PRIVATE_EINVITE_PHOTOS=1`. Clearing it stops protected writes, **but cannot disable delivery of protected files already linked**. No secrets, migration, new Cloudinary account, or new database are needed.

Verify in a controlled, disposable invitation, not an existing customer’s design:
1. Upload a synthetic PNG/JPEG as a draft owner and verify the editor preview. The response should only carry a same-origin photo URL, not a CDN URL or signed link.
2. Confirm an unsigned browser cannot load the draft image, while the existing owner or verified editor can.
3. Publish the disposable invitation; confirm normal guest access, gallery/portrait display and PDF embedding. Pause or unpublish and confirm anonymous access stops. Replace the photo and confirm the old URL is no longer served.
4. Confirm the JPG/PNG requirement is clear and that legacy images still render. Check the image optimizer does not serve these private photos.
5. Turn the flag off if anything fails. Do not delete older originals or move the database.

PDF embedding deliberately skips larger-than-6 MiB files as the existing PDF path does. Original browser delivery accepts up to 10 MiB. Existing public images cannot be made private merely by deploying this feature; those need a separate approved, verified replacement plan. Unreferenced authenticated assets may remain after a partial write; inventory them without deleting until references are audited.
