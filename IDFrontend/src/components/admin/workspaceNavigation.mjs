export const workspaceTabs=['calendar','calendar-artwork-review','wedding-pdfs','einvite','unified','media-maintenance'];
export const groups=[
 ['Workspace',['overview','analytics']],
 ['Sales & operations',['orders','customers','leads','inbox']],
 ['Catalogue',['media-library','listings','templates','videos','categories','subcategories','titles','prices','religions','banners']],
 ['Finance',['payments']],
 ['Design studios',['artwork-studio','calendar','calendar-artwork-review','wedding-pdfs','einvite']],
 ['Administration',['users','whatsapp-bot','confis','unified','media-maintenance']],
];
export const roleLabels={admin:'Administrator',manager:'Manager',staff:'Production staff',sales:'Sales',viewer:'User (read-only)'};
export function visibleNavigation(items,session){
 if(!session||!Object.hasOwn(roleLabels,session.role))return [];
 return items.filter(item=>{
  if(session.role==='admin')return true;
  if(item.key==='customers')return session.role==='manager'&&session.permissions?.canManageOrders===true;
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
});
