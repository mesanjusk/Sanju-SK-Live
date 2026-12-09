# Product attachment usage (#116)

The existing manager-authorized `PUT /api/listings/:id/images` route accepts either the existing image files or a single shared library asset. With an asset, send multipart fields:

- `assetId`: the 64-character lowercase hexadecimal library ID, not a URL.
- `expectedImages`: JSON array containing the current listing image URLs.
- `mode`: `slot` to replace one URL (and `slot` from 0 to 3), `append` to add a URL while there is a free slot, or `all` to replace the entire set with one image.
- Do not include uploaded files with an asset ID.

The registry must identify an active, public image on the configured Cloudinary account's public upload delivery path. The original URL and its asset ID are stored in the same listing operation and position. A stale write returns 409; the response includes current URLs when the listing can be read. Existing URLs and IDs in unchanged positions are retained, including null for unlinked legacy slots. Upload and original delivery/readers are unchanged. No Cloudinary write occurs for library selection.

This introduces no reverse-reference table, archive workflow, or destructive actions. A missing listing reference does not establish an asset is unused: templates, other collections, historic snapshots, legacy URLs, and external consumers can still reference it.
