# Shop front

What was built from the brief "Complete website audit, redesign, optimisation and business automation", how it works, and what still needs a person.

## How it works

| Part | Where |
|---|---|
| Public pages (server-rendered) | `unified/store/*` routes, `IDFrontend/src/storefront/*` components, one stylesheet `storefront.css` |
| Public API `/api/storefront` | `IDBackend/routes/storefront.js` |
| Staff API `/api/workspace/storefront` | `IDBackend/routes/storefrontAdmin.js` |
| Rules: prices, readiness, filters, estimates, leads, orders | `IDBackend/platform/storefront/*` |
| Staff screens, inside the existing Workspace | `IDFrontend/src/pages/admin/storefront/*`, `CartJourney.jsx`, `PrintFile.jsx` |

- MIS stays the source of products and prices and is only read. Website details (photos, names, tags) are stored beside it, by product UUID.
- New collections, all with the website's `web_` prefix: `product_merchandising`, `product_merchandising_history`, `price_reviews`, `product_first_seen`, `shortlists`, `shortlist_votes`, `quotations`, `lead_migrations`. Existing collections keep their fields; new ones are only added.
- The older React app still runs the workspace, print studio, tracking and older listing pages.

## Where staff do things (Workspace)

| Screen | Use |
|---|---|
| Shop settings | Home page sections, WhatsApp number, category names, extras, delivery, discounts, tax, packages, reviews, town pages, Google and Meta IDs. Earlier versions can be put back. |
| Shop catalogue | What each product still needs, edit one or many, undo a bulk change |
| Add photos in bulk | Name files `M-508.jpg`, `M-508-back.jpg`; the number finds the card |
| Price check | Prices that look wrong. MIS is never changed; an administrator decides each one |
| Leads | 11 stages, person, reminder, history |
| Quotations | Final amount and PDF link |
| Website requests | Final price, customer approval, confirmation, payments, proof, production |
| Marketing | Date range, sources, campaigns, searches, CSV |

## Checklist against the brief

Done means built and tested here; "needs you" lists what cannot be done in code.

| # | Section | Status | Needs you |
|---|---|---|---|
| 1 | Audit | Done | |
| 2 | Safeguards | Done. No live data was changed | |
| 3 | Home page | Done. `/` opens the home page; `/catalogue` is still the shop | Real reviews, if you want that section |
| 4 | Catalogue clean-up and price report | Done | Decide the held prices; photos |
| 5 | Catalogue page | Done. Style, tradition, language and other filters appear once products are tagged | Tag products (Shop catalogue, select, Change selected) |
| 6 | Product page | Done | |
| 7 | Price calculator and PDF | Done. Estimate and final price are kept apart | Rates for extras; GST choice |
| 8 | Print studio | More wedding wording, monogram, location QR, automatic check, real-size PDF with bleed and cut marks | Card sizes are not in MIS, so staff type them |
| 9 | WhatsApp and leads | Done. MIS gets requests through its existing signed inbox | `WHATSAPP_APP_SECRET`, `MIS_ORDER_WEBHOOK_URL`, `MIS_ORDER_WEBHOOK_SECRET` |
| 10 | Request, price, order | Done. A cart is a request; it becomes an order after the customer approves the price | |
| 11 | Packages | Done, without prices | Prices, if you want them shown |
| 12 | Shortlists and family votes | Done | |
| 13 | SEO | Done | Submit the sitemaps in Search Console |
| 14 | Performance | Measured below | Live measurement after release |
| 15 | Analytics and marketing | Done | Google and Meta IDs; choose whether to show the permission notice |
| 16 | Admin modules | Done for every module readable in the brief | The brief was cut off after "Home" |

Not included: CMYK conversion and PDF/X (print files are RGB), invoices (they stay in MIS), and automatic WhatsApp reminders (staff send them, only to customers who agreed).

## Measured results

Lighthouse 13, phone settings. "Before" is the live site through PageSpeed on 25 Dec 2026. "After" is a production build on a development machine with 332 test products, so compare with care and measure again after release.

| Page | Performance | Accessibility | Best practices | SEO | LCP | CLS | Blocking time |
|---|---|---|---|---|---|---|---|
| Before: /catalogue | 95 | 95 | 100 | 100 | 2.8 s | 0 | 0 ms |
| After: / | 96 | 100 | 100 | 100 | 0.9 s | 0 | 230 ms |
| After: /shop/wedding-cards | 95 | 100 | 100 | 100 | 0.7 s | 0 | 250 ms |
| After: product page | 98 | 100 | 100 | 100 | 0.6 s | 0 | 150 ms |

INP and other field numbers need real visitors. Targets: LCP under 2.5 s, INP under 200 ms, CLS under 0.1.
The test products had no photos in this measurement, like the live catalogue today.

## Release and undo

1. Merge to `main`; Render builds and deploys. No setting is required for the pages to work.
2. Optional, once: `npm run migrate:leads --prefix IDBackend` shows what it would do to older leads; add `-- --apply` to write, `-- --rollback=<batch>` to undo.
3. To undo the release, redeploy the previous commit in Render. The new collections are ignored by the older version.
