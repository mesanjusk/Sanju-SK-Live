# SK Digital monorepo integration
All three codebases are consolidated as independent modules before a runtime cutover. Exact source commits are recorded in modules/sources.json. The imported calendar and invitation modules are not deployed by the current Vite/Express production services.
- Preserve Pinterest storefront and the existing admin design.
- Calendar: preserve APP_SECRET, centre IDs, artwork approvals, print geometry and private link compatibility.
- Einvite: preserve invitations, public slugs, RSVP and guest data, theme and video generation. Prisma uses MongoDB; User, Account, Session and Template require explicit namespace/identity mapping. Do not overwrite or blindly combine collections. Existing payment reconciliation must remain until historical obligations are settled; new orders use WhatsApp.
- Deploy a unified Next.js application on Render only after verifying route namespaces, runtime memory, env configuration, auth, data cutover and public/private asset delivery. Original services remain in operation.
- The one-time import workflow has been removed after the source import. Independent module checks run without live credentials. No secrets in the repository.
