# Wedding websites in the shop

Customers order a wedding website the same way as a printed card: design, Order, cart, fill it in, confirm. Staff check it and publish it from the order. It is free until a price is set.

## The steps

| Step | Where | Code |
|---|---|---|
| Choose a design | `/catalogue?category=wedding-websites`, live preview at `/preview/<design>` | `IDBackend/platform/websites.js` (`websiteProducts`) |
| Order | The browser gets its own private draft, and the cart line points to it | `POST /api/shop-website` in `modules/einvite`, then `POST /api/shop/cart/items` |
| Fill in | `/design/<id>`: names, date, functions, venue, photos, music, wording. "Done" returns to the cart | `modules/einvite/src/components/invite/live` |
| Confirm | Same order number and WhatsApp message as every order | `IDBackend/platform/shopCart.js` |
| Check and publish | MIS order → "Artwork and print file", or Workspace → Price approval → the order. Names and date must be filled in | `IDFrontend/src/pages/admin/WebsiteLine.jsx` |
| Send the links | Guest link and private edit link, with a ready WhatsApp message. Nothing is sent automatically | `websiteLinks` |
| Guest replies | On the order, and on the couple's private page | `modules/einvite/src/components/guest/guest-replies.tsx` |

**Pause** hides a website from guests without deleting anything. The address stays the same when it is published again.

## Content (Workspace → E-Invite)

Designs, photos and artwork, opening videos, music, wording and customer websites can each be added, changed and deleted. A design that a customer website uses cannot be deleted; make it private instead. A live customer website must be paused before it can be deleted. Staff need the E-Invite permission.

Price, and whether the shop shows the designs: Workspace → Shop settings → Wedding websites. A new price applies to new orders only.

## Rules

- A draft belongs to the browser that made it (`einv_draft_<id>` cookie). Another browser cannot put it in a cart, edit it or see it. Staff with the E-Invite permission can open it.
- `customerEditorMode: "SHOP_ORDER"` marks these drafts. The customer cannot publish them.
- Prices are read on the server. A price sent by the browser is ignored.
- Sample photos are removed when a website is published, so guests only see the couple's own photos.
- Guest pages, private links and drafts are `noindex` and not cached.
- The first seven designs and ten texts are added once per database at start-up (`unified/starter-websites.mjs`, insert only). Their artwork is original and lives in `modules/einvite/public/invite-designs`. No data comes from invite.sanjusk.in.

## Storage

`web_einvite_*` collections, as before. New fields only: `orderNumber` and `orderUuid` on `web_einvite_invitations`, `website.invitationId` on `web_cart_items` and on order lines. Indexes are created at start-up by `ensureWebsiteIndexes`.
