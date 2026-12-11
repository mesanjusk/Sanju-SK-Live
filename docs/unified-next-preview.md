# Single Next.js preview
The assembly script integrates the real React storefront, calendar editor and Einvite Next.js app in separate route groups within one Next.js build. It retains the original product UI, namespaces invitation administration and calendar API routes, and prefixes Einvite Prisma collections. This is a read-only integration candidate, not production. No production database credentials are loaded; no Prisma db push runs. Storefront writes are blocked. Existing services and custom domains remain intact.
Build: npm ci --prefix IDFrontend && npm run build --prefix IDFrontend && node scripts/assemble-unified.mjs && npx --yes npm@10.9.4 install --prefix .unified-build --include=dev --legacy-peer-deps && npm run build --prefix .unified-build
Start: npm run start --prefix .unified-build -- -p 10000
Use NEXT_PUBLIC_SK_PREVIEW=1 for any preview. Only switch domain after route parity, credential/identity migration, final data reconciliation, public/private artwork validation and load tests. The imported Einvite raw collection commands and auth still require audit before live database use. The calendar preview intentionally does not publish private centre assets or accept new orders.

The combined dependency installation starts from the tested Einvite lockfile using a pinned npm resolver; successful compilation and smoke testing remain mandatory. The staging build does not use production credentials.

## Embedded storefront API candidate

The default preview startup continues to run Next.js. In embedded mode,
the unified package's prebuild step installs the storefront backend from
`IDBackend/package-lock.json`. The existing Render build command runs this
step through `npm run build --prefix .unified-build`.
Set `NEXT_PUBLIC_SK_STORE_EMBEDDED=1` when assembling the build, and
`SK_STORE_RUNTIME=embedded` at run time. Rebuild when switching modes. Startup
rejects a build and runtime mismatch before the app connects to the database. Supply `SK_SHARED_DATABASE_URI` with
`/sanjusk` as its database path and the existing storefront `JWT_SECRET`
through the service environment. Keep the existing Calendar `APP_SECRET` for
private links and configure the invitation `AUTH_SECRET` for its sessions. Leave
`NEXT_PUBLIC_SK_PREVIEW` unset for this explicit mode. The embedded backend
passes the same database connection to the storefront, Calendar, the invitation
ORM and catalogue reads. It disables Mongoose automatic collection and index
changes. Verify database reconciliation, indexes and access before enabling
this mode.

The browser storefront uses a dedicated same-origin API prefix. The Node
process dispatches requests to the existing Express routers and the Next.js
application on a single port. Calendar and invitation API paths remain in Next.
The storefront owns the existing sitemap and Merchant feed paths. New payment
checkout endpoints return 410, while historical provider reconciliation
endpoints retain their existing handlers. Keep the default preview configuration
on the public preview until the isolated runtime and data checks pass.

## Fresh launch

The public empty catalogue uses `NEXT_PUBLIC_SK_FRESH_START=1`,
`NEXT_PUBLIC_SK_PREVIEW=0` and `SK_STORE_RUNTIME=fresh`. A fresh build serves
the catalogue without contacting the legacy databases. Until a new database is
connected, upload, login and order requests return a setup response.

Set Render's server-side `MONGODB_URI` to the runtime account's MongoDB
replica set URI. The URI must explicitly select `sanjusk_fresh`. Retain the
`JWT_SECRET`, `APP_SECRET` and `AUTH_SECRET` server-side settings.

Before switching the runtime, run `npm run db:initialize --prefix IDBackend`
with `SK_PROVISIONING_MONGODB_URI` pointing to the same database, using an
account authorized to create indexes. For the first storefront administrator,
supply `SK_ADMIN_NAME`, `SK_ADMIN_PASSWORD` and `SK_ADMIN_MOBILE` to that one-time
process through secure environment bindings. Use a unique password of at least
16 characters. The command can run again to verify or reapply index definitions
and preserves any existing administrator. The process requires network access
to Atlas. Use a separate least-privileged account for application operations,
including listing index definitions for the product and browser-quote checks.

The initializer creates the storefront model indexes, Calendar centre import key,
media lookup and asset UUID indexes, and template/design/revision UUID indexes.
It does not seed products, orders or media. The runtime will not provision indexes
at startup. Verify that `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` and
`CLOUDINARY_API_SECRET` are present on the existing service before testing uploads.
