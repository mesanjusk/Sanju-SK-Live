# Calendar request intake boundary

This is a validation-only step in issue #116. Nothing imports, changes, or links
a request. The adapter has no database, HTTP route, UI, or order creation call.

Calendar saves a native row in `calendar_orders` when it builds the customer's
WhatsApp message. It records an immutable MongoDB record ID, a centre ID and
contact, Calendar type/format (or a `calendar_products` ID), and one or more
native package selections with whole-rupee prices. The recorded total is the
sum of those quoted packages, not a confirmed invoice, payment, or delivery
charge. Its short display reference is not a uniqueness constraint.

The existing core `CommerceOrder` requires a storefront `Listing` ID and a
single unit price, quantity, and customer contact snapshot. No source code
links a Calendar design/package or centre-product ID to a storefront Listing,
nor proves a native centre's ownership of a canonical core customer. The native
studio product discovery is read-only; its published references are not
Listing IDs. Calendar may have multiple school recipients and package
amounts, a total quantity larger than the core purchase form accepts, and
package prices that cannot be expressed as a single exact per-unit paise
price. Its request rows do not specify GST inclusion, courier fees, or
confirmed payment. Copying a centre contact, recalculating from today's
catalogue, or guessing a product from its title would not resolve those gaps.

`inspectCalendarRequest` checks the persisted source identity, requested
status, native product identity, supported format, package bounds and unique
recipient targets, and exact aggregate quantity/amount. It returns only
non-contact provenance and recorded totals from a valid row plus explicit
blocking reasons. It does not return the centre identity, customer contact,
school names, logo, order fields or any claim of eligibility to adopt.

Before a future explicit Admin/Manager adoption action can be safe:

1. Define a verified product/variant crosswalk and canonical customer/centre
   ownership mapping. Missing or ambiguous matches must stay blocked.
2. Preserve every native package and recipient assignment as a frozen
   fulfilment snapshot, without rounding it to an assumed scalar unit price.
   Record a separate quote/payment/delivery decision; do not reinterpret
   the WhatsApp request as a confirmed order.
3. Use the immutable source system and MongoDB row ID under a database-enforced
   unique constraint (or atomic source-key upsert) for race-safe deduplication.
   Keep the original Calendar record untouched, exclude historical backfill,
   and test duplicate attempts and authorization in an isolated environment.
