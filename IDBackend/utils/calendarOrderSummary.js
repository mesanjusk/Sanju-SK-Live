import {canManageOrders} from './workspaceAccess.js';

const buckets=['table','wall','product'];
const limit=250;
const sharedDatabaseNames={fresh:'sanjusk_fresh',embedded:'sanjusk'};

export function canViewCalendarOrderSummary(user){
  return canManageOrders(user)&&['admin','manager'].includes(user.role);
}

export async function readCalendarOrderSummary(connection,environment=process.env){
  const expected=Object.hasOwn(sharedDatabaseNames,environment.SK_STORE_RUNTIME)
    ?sharedDatabaseNames[environment.SK_STORE_RUNTIME]:null;
  const db=connection?.db;
  // The embedded startup binds Calendar and the workspace to this exact DB.
  // A standalone storefront must never fall back to another database name.
  if(!expected||environment.MONGODB_DB!==expected||connection?.readyState!==1||
     db?.databaseName!==expected)return null;

  const groups=await db.collection('calendar_orders').aggregate([
    {$limit:limit+1},
    {$group:{_id:{$cond:[{$in:['$type',buckets]},'$type','other']},count:{$sum:1}}},
  ],{allowDiskUse:false,maxTimeMS:1500}).toArray();

  const byType={table:0,wall:0,product:0,other:0};
  for(const group of groups){
    if(Object.hasOwn(byType,group._id)&&Number.isSafeInteger(group.count)&&group.count>0)
      byType[group._id]+=group.count;
  }
  const observed=Object.values(byType).reduce((sum,count)=>sum+count,0);
  const capped=observed>limit;
  return {available:true,count:Math.min(observed,limit),capped,byType:capped?null:byType};
}
