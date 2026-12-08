import test from 'node:test';
import assert from 'node:assert/strict';
import {permissionsFor,parseAccount} from '../utils/userAccounts.js';
import {canManageOrders,canManageOrderFinance,canPerformOrderAction,orderForWorkspace} from '../utils/workspaceAccess.js';
test('production staff access is independent of catalogue access and finance',()=>{
 const staff={role:'staff',permissions:permissionsFor('staff')};
 assert.equal(staff.permissions.canManageProducts,false);
 assert.equal(canManageOrders(staff),true);
 assert.equal(canManageOrderFinance(staff),false);
 for(const action of ['quotation','offline_payment','sync'])assert.equal(canPerformOrderAction(staff,action),false);
 assert.equal(canPerformOrderAction(staff,'workflow','cancelled'),false);
 assert.equal(canPerformOrderAction(staff,'workflow','in_print'),true);
 assert.equal(canManageOrders({role:'staff',permissions:{canManageOrders:false}}),false);
 const row=orderForWorkspace({title:'Artwork',amountPaise:100,trackingTokenHash:'secret',gatewayPaymentId:'secret',history:[{event:'offline_payment_recorded'},{event:'workflow_in_print'}]},staff);
 assert.equal(row.title,'Artwork');assert.equal(row.amountPaise,undefined);assert.equal(row.trackingTokenHash,undefined);assert.equal(row.gatewayPaymentId,undefined);assert.equal(row.history.length,1);
});
test('existing manager, delegated product operator and viewer permissions remain compatible',()=>{
 assert.equal(canManageOrders({role:'manager',permissions:permissionsFor('manager')}),true);
 assert.equal(canManageOrders({role:'sales',permissions:permissionsFor('sales',{canManageProducts:true})}),true);
 assert.equal(canManageOrders({role:'viewer',permissions:permissionsFor('viewer')}),false);
 assert.equal(parseAccount({User_name:'Staff',Mobile_number:'9000000000',Password:'long-test-password',role:'staff'}).role,'staff');
});
test('UI filters unknown or absent sessions and protects standalone studio admin modules',async()=>{
 const {visibleNavigation,legacyAdminRoutes}=await import('../../IDFrontend/src/components/admin/workspaceNavigation.mjs');
 const items=[{key:'orders',permission:'canManageOrders'},{key:'calendar',permission:'canManageUsers'},{key:'users',permission:'canManageUsers'}];
 assert.deepEqual(visibleNavigation(items,null),[]);
 assert.deepEqual(visibleNavigation(items,{role:'staff',permissions:{canManageOrders:true}}).map(v=>v.key),['orders']);
 assert.deepEqual(visibleNavigation(items,{role:'manager',permissions:{canManageUsers:true}}).map(v=>v.key),['users']);
 assert.equal(legacyAdminRoutes['/listing'],'listings');
});
