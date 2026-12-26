export const workspaceTabs=['calendar','calendar-artwork-review','wedding-pdfs','einvite','unified','media-maintenance'];
export const groups=[
 ['Workspace',['overview','analytics']],
 ['Sales & operations',['orders','cart-orders','customers','leads','inbox']],
 ['Catalogue',['media-library','listings','videos','categories','subcategories','titles','prices','religions','banners']],
 ['Finance',['payments']],
 ['Design studios',['design-studio','artwork-studio','templates','calendar','calendar-artwork-review','wedding-pdfs','einvite']],
 ['Administration',['users','whatsapp-bot','confis','unified','media-maintenance']],
 ['Shop tools',['price-approval','lead-follow-up','quotations','marketing','store-products','store-photos','store-prices','store-settings']],
];
export const roleLabels={admin:'Administrator',manager:'Manager',designer:'Designer',production:'Production',staff:'Production staff',sales:'Sales',accounts:'Accounts',viewer:'User (read-only)'};
// The server enforces designs.edit / media.manage (IDBackend/platform/permissions.js);
// designers get both from their role, others from the product permission.
const studioTabs=new Set(['design-studio','media-library']);
export function visibleNavigation(items,session){
 if(!session||!Object.hasOwn(roleLabels,session.role))return [];
 return items.filter(item=>{
  if(session.role==='admin')return true;
  if(studioTabs.has(item.key))return session.role==='designer'||session.permissions?.canManageProducts===true;
  if(item.key==='customers')return session.role==='manager'&&session.permissions?.canManageOrders===true;
  if(item.key==='quotations')return canManageFinance(session);
  if(item.key==='payments')return session.role==='manager'&&session.permissions?.canManageOrders===true;
  if(item.key==='wedding-pdfs'||item.key==='einvite'||item.key==='calendar-artwork-review'){
   return ['manager','staff'].includes(session.role)&&session.permissions?.[item.permission]===true;
  }
  return !workspaceTabs.includes(item.key)&&session.permissions?.[item.permission]===true;
 });
}
export function canManageFinance(session){
 return Boolean(session&&session.role!=='staff'&&(session.role==='admin'||session.permissions?.canManageOrders===true&&(session.role==='manager'||session.permissions?.canManageProducts===true)));
}
export const legacyAdminRoutes=Object.freeze({
 '/listing':'listings','/UploadCategory':'categories','/UploadSubcategory':'subcategories','/UploadBanner':'banners',
 '/addTitle':'titles','/addPrice':'prices','/addReligion':'religions','/addUser':'users','/addConfi':'confis',
 // These four saved to addresses the server never had; the words now live with each product.
 '/addSize':'listings','/addSEOT':'listings','/addSEOD':'listings','/addSEOK':'listings',
});
