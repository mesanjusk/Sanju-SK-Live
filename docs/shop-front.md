# Shop tools

What was built from the brief "Complete website audit, redesign, optimisation and business automation", and where it is.

**The look of the website is the owner's and stays as it is.** Every page and staff screen that existed before looks the same as before. New functions have their own addresses and menu entries, drawn with the existing header, cards, buttons and panels.

## How it works

| Part | Where |
|---|---|
| New customer pages, inside the existing app | `IDFrontend/src/storefront/*`, on top of `components/store/*` |
| New service pages, in the frame of the existing ones | `unified/service-page.mjs`, text in `IDBackend/platform/storefront/servicePages.js` |
| Public API `/api/storefront` | `IDBackend/routes/storefront.js` |
| Staff API `/api/workspace/storefront` | `IDBackend/routes/storefrontAdmin.js` |
| Rules: prices, readiness, filters, estimates, leads, orders | `IDBackend/platform/storefront/*` |
| New staff screens | `IDFrontend/src/pages/admin/storefront/*` |

- MIS stays the source of products and prices and is only read. Website details (photos, names, tags) are stored beside it, by product UUID.
- New collections, all with the website's `web_` prefix: `product_merchandising`, `product_merchandising_history`, `price_reviews`, `product_first_seen`, `shortlists`, `shortlist_votes`, `quotations`, `lead_migrations`. Existing collections keep their fields; new ones are only added.

## New customer pages

| Address | Use |
|---|---|
| `/shop/wedding-cards`, `/shop/<category>` | Filter by price, style, tradition and language, sort, save, compare |
| `/shop/<category>/<product>` | Estimate for a quantity, PDF estimate, quotation or sample request |
| `/shortlist`, `/shared-shortlist#…`, `/compare` | Saved cards, family voting, side by side |
| `/wedding-packages` | Sets, with one enquiry |
| `/order-status#…` | The customer sees the final price, approves it and the proof, and follows the work. The link is in the WhatsApp message after "Confirm order" and in Price approval |
| `/marathi-wedding-cards` and other service pages | For search engines and links |

Wedding websites are in the ordinary shop and cart; see [wedding-websites.md](wedding-websites.md).

The existing pages do not link to these. Nothing on them changes until the owner asks for a link.
In the print studio, the monogram, location QR and print check appear only when it is opened from a new product page (`?tools=1`) or the design already uses them.

## New staff tools (Workspace, menu group "Shop tools")

| Screen | Use |
|---|---|
| Price approval | The customer's artwork, print check, proof, price link. Opened from the order in MIS with "Artwork and print file" |
| Lead follow-up | 11 stages, person, reminder, history |
| Quotations | Final amount and PDF link |
| Marketing | Date range, sources, campaigns, searches, CSV |
| Shop catalogue | What each product still needs, edit one or many, undo a bulk change |
| Add photos in bulk | Name files `M-508.jpg`, `M-508-back.jpg`; the number finds the card |
| Price check | Prices that look wrong. MIS is never changed; an administrator decides each one |
| Shop settings | WhatsApp number, category names, extras, delivery, discounts, tax, packages, town pages, Google and Meta IDs. Earlier versions can be put back |

## What changes on existing pages

- A price that looks wrong (for example the price of 100 cards typed as the price of one) shows "Ask for price" until someone decides it in Price check. A zero price shows "Ask for price" instead of "₹0". Switch the first rule off in Shop settings, What to show.
- An order from the cart is a normal MIS order within a minute. Staff change its progress, bill and payment in MIS; MIS writes `mis` (order number, stage, total, paid) and `stage` on the cart order, and the customer's page follows. Until MIS has it, it can be moved in Price approval.
- Once MIS has an order in print or later it counts as confirmed, and the MIS bill is shown as its final price unless the customer approved another one here.
- The static service pages also open at their address without `/index.html`.

## Still needs a person

- Decide the prices waiting in Price check, and add photos.
- Tag products (style, tradition, language) to get those filters.
- Rates for extras, and whether GST is added to estimates.
- `WHATSAPP_APP_SECRET` on the server.
- Google and Meta IDs, and submitting the sitemap in Search Console.

Not included: CMYK conversion and PDF/X (print files are RGB), invoices (they stay in MIS), and automatic WhatsApp reminders.

## Release and undo

1. Merge to `main`; Render builds and deploys. No setting is required for the pages to work.
2. Optional, once: `npm run migrate:leads --prefix IDBackend` shows what it would do to older leads; add `-- --apply` to write, `-- --rollback=<batch>` to undo.
3. **Shop tools → Shop settings → Data check** counts repeated customers, leads, products and designs, and records whose category is gone. It changes nothing. `npm run check:data --prefix IDBackend` prints the website part from a terminal.
4. To undo the release, redeploy the previous commit in Render. The new collections are ignored by the older version.
