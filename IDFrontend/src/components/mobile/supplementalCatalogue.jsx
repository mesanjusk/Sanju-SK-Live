// Every storefront product and category comes from the admin's listings,
// categories and subcategories in the database. There are no extra built-in
// tabs (such as separate Wedding PDF, calendar or invitation galleries).
const emptyCatalogue = { categories: [], cards: [] };

export function useSupplementalCatalogue() {
  return emptyCatalogue;
}
