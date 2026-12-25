// Which addresses the older React app answers. Anything else is a real 404.
import { routeMeta } from '../../shop/config/routeMeta';
import { legacyAdminRoutes } from '../../shop/components/admin/workspaceNavigation.mjs';

const exact = new Set(['/designs', '/home', '/all-listing', ...Object.keys(routeMeta), ...Object.keys(legacyAdminRoutes),
  '/addInsta', '/addSize', '/addSEOT', '/addSEOD', '/addSEOK', '/SocialMedia', '/listing']);
exact.delete('/');
const patterns = [/^\/products\/[^/]+$/, /^\/product-view\/[^/]+$/, /^\/subcategory\/[^/]+$/, /^\/listing\/[^/]+$/, /^\/list\/[^/]+$/,
  /^\/cart\/[^/]+\/studio$/, /^\/personalise\/[^/]+$/];

export const isSpaRoute = (path) => exact.has(path) || patterns.some((p) => p.test(path));
/** Title and description for the first HTML, before the app loads. */
export const spaMeta = (path) => routeMeta[path] || null;
