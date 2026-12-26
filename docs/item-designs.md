# One item, many designs, many photos

A design is not a new item. The item keeps its name, category and price in MIS; each design has its own name, code and up to 20 photos.

| What | Where |
|---|---|
| Add designs | MIS → Workflow → Design → Website Designs → the product. "Add many designs" turns a pile of photos into designs in one go |
| Order on the website | "Earlier" and "Later" on the same list. The first design is the one customers see first |
| Stored in | `item_designs` in the MIS database. The website only reads it |
| Shop list | One card for the item, with "14 designs" on the picture |
| Product page | The chosen design's photos, a row of small pictures to switch, and all designs below. `?design=<designUuid>` opens one design |
| Cart, WhatsApp, order page, staff screen | The chosen design's name, code and photo (`IDBackend/platform/itemDesigns.js`) |
| Print studio | Opens on the chosen design's photos |

- An item without designs but with several photos (MIS → Website Items, up to 12) keeps the photo the customer was looking at when they tapped Order: "Photo 3".
- Each wedding card number is already its own product, so nothing changes for wedding cards.
- The browser only sends which design was chosen. Name, code and photo are taken from MIS on the server, and a design that is no longer published is refused.
