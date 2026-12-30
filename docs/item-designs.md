# One item, many designs, many photos

Every design of an MIS item or wedding card number is a product of its own on sanjusk.in. In MIS nothing is copied: bills and orders keep using the one item, with the design and add-ons written on the line.

| MIS | sanjusk.in |
|---|---|
| Item "Visiting Card", designs Doctor Blue and Royal Gold | Two products: "Visiting Card – Doctor Blue", "Visiting Card – Royal Gold" |
| Wedding card number Box Wedding Card 001, designs Ganesh and Peacock | Two products: "Box Wedding Card 001 – Ganesh", "… – Peacock" |
| An item or card without designs | One product, with its own photos |

## Where staff do it

| What | Where |
|---|---|
| Add designs | MIS → Items Report → the item → Photos and designs → Add designs. Choose the photos; each photo becomes a design. The first time, the item's own photos are kept as its first design |
| Order on the website | "Earlier" and "Later" on the same list |
| Add-ons (lamination, front and back, acrylic, doori…) | The "Add-ons" tab of the item. For every product, an item group, chosen items, a whole series of wedding cards, or one card number |
| An add-on one design cannot have | The design → "Add-ons for this design" → untick it |
| Hide a card or item with all its designs | "Card photos and show/hide", or the "Show on sanjusk.in" switch of the item |

## What customers see

- The product page has the design's own photos with a thumbnail of each, a row of small pictures for the other designs, and all designs of the item above "More like this".
- An item with add-ons asks for them on its page, with the price. Items without add-ons look as before.
- An add-on whose price was not entered in MIS is not shown.
- The price is the item's (or card's) price. A price held in Price check is held for all its designs; staff decide once.

## In the code

- `item_designs` in the MIS database, read only: `itemUuid`, and `cardRef` ("M:501") for a wedding card number. A record with `weddingCode` is the card's own: extra photos and show/hide. `optionsOff` lists the add-ons a design is without.
- `utils/misCatalog.js` `designProducts` makes the products: `baseUuid` is the item, `designUuid` the design. The item stays in the catalogue as `unlisted`, so its old address opens the first design and saved carts and orders keep working. `?design=<uuid>` links from before go to that design's page.
- `platform/storefront/priceCheck.js` `checkCatalogue` checks prices on items only.
- Website details of an item (tags, badge, availability) also hold for its designs, except its name, photos and wording.
- The cart line and the order keep the item's name and `design` (name, code, photo). The browser sends the product and which photo was open; everything else is read on the server.
- Add-ons are priced by the same file as in MIS (`utils/misPricing/optionPricing.js`). In `itemUuids`, `wedding:M` is a series and `wedding:M:501` one card.
