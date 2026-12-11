# Platform core (SK Design Studio, unified orders, print planning, RBAC)

Code: `IDBackend/platform/`. API: `/api/platform` (browser path `/_sk-store/api/platform`).
Refs issues #178 and #97.

## Identity chain

Product UUID → Template UUID → Design UUID → Design Revision UUID → Order UUID.

* All are server-generated UUID v4 with unique indexes.
* Revisions are insert-only. Restoring creates a new revision; history is never rewritten.
* Customer drafts record the template revision they started from (`baseRevisionUuid`).
  Editing or republishing a template never changes existing drafts or orders.
* An order stores `designRevisionUuid` and `designDocumentHash`. Once a draft is ordered
  it is locked (`lockedForOrder`) and cannot be edited.

## Collections

| Logical | Collection | UUID field | Notes |
|---|---|---|---|
| users | users | User_uuid | Existing model |
| roles | roles | key | Role catalogue written by the initializer |
| customers | customers | customerUuid | |
| categories | categories | – | Existing model |
| products | listings | productUuid | Existing model (PR #180 UUID index) |
| media_assets | assets | assetUuid | Existing asset library, checksum de-duplication |
| design_templates | design_templates | templateUuid | New studio templates |
| design_documents | design_documents | designUuid | Templates' masters and customer/staff designs |
| design_revisions | design_revisions | revisionUuid | Immutable snapshots |
| orders | commerceorders | orderUuid, orderNumber | Existing model + idempotencyKey |
| order_events | order_events | eventUuid | |
| production_jobs | production_jobs | jobUuid | |
| payments | payments | paymentUuid | |
| print_presets | print_presets | presetUuid | |
| ai_usage | ai_usage | usageUuid | |
| settings | settings | key | |
| audit_logs | audit_logs | auditUuid | |
| (legacy) | print_templates, print_template_revisions | templateUuid, revisionUuid | Existing text-overlay templates, kept until the studio replaces them |

Indexes are declared in `platform/collections.js` and created only by the initializer.

## Initialising a database

Repeat-safe; never drops, renames or deletes anything; creates no sample data.

**On Render (no terminal needed):** set `SK_INITIALIZE_DATABASE=1`. On start-up, after the
site is serving, the app creates missing collections and indexes, writes the role catalogue
and creates the first administrator from `SK_ADMIN_NAME`, `SK_ADMIN_MOBILE` and
`SK_ADMIN_PASSWORD` (16+ characters) if no administrator exists. The log line
`SK database initialised: {...}` reports the database name, created collections and record
counts. Remove the variable afterwards so the app runs without index rights.

**From a terminal** (with a provisioning account):

```bash
SK_PROVISIONING_MONGODB_URI='<connection string>' SK_DATABASE_NAME=sanjusk \
SK_ADMIN_NAME='<name>' SK_ADMIN_MOBILE='<10-digit mobile>' SK_ADMIN_PASSWORD='<16+ characters>' \
npm run db:initialize --prefix IDBackend
```

**Choosing the database:** `SK_DATABASE_NAME` (for example `sanjusk`) replaces the database
path in the connection string for every module (Mongoose, Calendar, Prisma). Without it the
connection string must name `sanjusk_fresh`.

## Roles and permissions

Defined in `platform/permissions.js`: admin, manager, designer, production, sales, accounts,
viewer, customer; 19 granular permissions. Existing `canManage*` flags still work and map to
the granular permissions. Per-account `grants` and `denies` adjust a role. Checked on the server.

## API summary

| Method | Path | Who |
|---|---|---|
| GET | /me, /dashboard | any staff with dashboard.view |
| GET | /permissions | staff.manage |
| POST | /templates, /templates/:uuid/publish | templates.manage |
| POST/PUT | /designs, /designs/:uuid | designs.edit |
| GET/POST | /designs/:uuid/revisions, /designs/:uuid/restore | designs.edit |
| GET | /designs/:uuid | owning browser (X-SK-Guest) or staff |
| POST | /guest-session | public, rate limited |
| GET | /products/:uuid/personalization | public |
| POST | /products/:uuid/designs | owning browser |
| PATCH | /designs/:uuid/customer | owning browser; only permitted edits |
| POST | /orders | owning browser; retry-safe with `attemptId` |
| GET/POST | /print/formats, /print/check, /print/plan | designs.edit or production.print |

## Print honesty rules

* DPI metadata never adds detail; `/print/check` reports the real source resolution.
* RGB raster output is never labelled CMYK or PDF/X. Those formats are marked unavailable
  until an ICC-managed converter and printer profile are configured.
* Exports above the server memory budget are routed to tiles or the local print agent.
