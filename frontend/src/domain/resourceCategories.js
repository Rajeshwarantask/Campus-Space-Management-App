/*
 * Shared physical resource categories. Academic sections are not resource categories: a section
 * is a student group in the academic structure, while every category below is a bookable space.
 * Domains are listed in the order the institution names them; counts and limits are not fixed here.
 */
export const RESOURCE_CATEGORIES = Object.freeze([
  Object.freeze({ id: 'classroom', label: 'Classroom', plural: 'Classrooms', bookingPage: 'book', searchView: 'classrooms' }),
  Object.freeze({ id: 'laboratory', label: 'Laboratory', plural: 'Laboratories', bookingPage: 'book-labs', searchView: 'labs' }),
  Object.freeze({ id: 'seminar_hall', label: 'Seminar hall', plural: 'Seminar halls', bookingPage: 'book-halls', searchView: 'halls' }),
]);

export const BOOKABLE_RESOURCE_CATEGORIES = Object.freeze(RESOURCE_CATEGORIES.map((category) => category.id));

const CATEGORY_BY_ID = Object.freeze(Object.fromEntries(RESOURCE_CATEGORIES.map((category) => [category.id, category])));

export function isBookableResourceCategory(category) {
  return BOOKABLE_RESOURCE_CATEGORIES.includes(category);
}

export function roomCategoryLabel(category) {
  return CATEGORY_BY_ID[category]?.label || 'Unclassified';
}

export function roomCategoryPlural(category) {
  return CATEGORY_BY_ID[category]?.plural || 'Resources';
}

export function categoryForBookingPage(page) {
  return RESOURCE_CATEGORIES.find((category) => category.bookingPage === page)?.id || null;
}

export function categoryForSearchView(view) {
  if (view === 'rooms') return 'all';
  return RESOURCE_CATEGORIES.find((category) => category.searchView === view)?.id || 'classroom';
}
