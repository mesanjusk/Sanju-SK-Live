// Keep existing manager/custom product-operator access while adding production staff.
export function canManageOrders(user){
 if(!user)return false;
 if(user.role==='admin')return true;
 if(user.role==='staff')return user.permissions?.canManageOrders===true;
 if(typeof user.permissions?.canManageOrders==='boolean')return user.permissions.canManageOrders;
 return user.role==='manager'||user.permissions?.canManageProducts===true;
}
export function canManageOrderFinance(user){
 return canManageOrders(user)&&user.role!=='staff'&&(user.role==='admin'||user.role==='manager'||user.permissions?.canManageProducts===true);
}
export function canPerformOrderAction(user,action,value){
 if(!canManageOrders(user))return false;
 if(['quotation','offline_payment','sync'].includes(action))return canManageOrderFinance(user);
 if(action==='workflow'&&value==='cancelled')return canManageOrderFinance(user);
 return ['workflow','submit_template','submit_artwork','delivery','note'].includes(action);
}
export function orderForWorkspace(order,user){
 const row=typeof order?.toObject==='function'?order.toObject():{...order};
 delete row.trackingTokenHash;delete row.originalPrintDesign;delete row.originalQuoteCustomization;
 delete row.browserQuoteRequestKey;delete row.browserQuoteFingerprint;
 if(!canManageOrderFinance(user)){
  for(const key of ['unitPrice','basePaise','taxPaise','deliveryPaise','amountPaise','taxIncluded','currency','quotedAmountPaise','offlineCollectedPaise','offlinePaymentReference','gatewayOrderId','gatewayPaymentId','refundRecords','refundedPaise','paidAt','status'])delete row[key];
  row.history=(row.history||[]).filter(h=>!/(payment|quotation|refund|gateway|collection)/i.test(h.event||''));
 }
 return row;
}
