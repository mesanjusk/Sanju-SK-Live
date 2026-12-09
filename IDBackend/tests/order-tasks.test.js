import test from 'node:test';
import assert from 'node:assert/strict';
import {applyOrderTask,canAssignOrderTasks,orderTaskProjection,orderTaskScope,
  taskAccessFor,validateOrderTask} from '../utils/orderTasks.js';
import {publicOrderStatus} from '../utils/orderLifecycle.js';

const first='abcdef0123456789abcdef01',second='abcdef0123456789abcdef02';
const manager={role:'manager',id:'abcdef0123456789abcdef03',username:'Manager'};
const staff={role:'staff',id:first,permissions:{canManageOrders:true}};

test('staff queue is always scoped to the signed-in assignee regardless of requested filter',()=>{
  assert.deepEqual(taskAccessFor(staff),{ownOnly:true,manage:false});
  for(const scope of [undefined,'all','assigned','unassigned',{assignedStaffId:second}]){
    assert.deepEqual(orderTaskScope(staff,scope),{assignedStaffId:first});
  }
  assert.equal(orderTaskScope({...staff,id:undefined}),null);
  assert.equal(orderTaskScope({...staff,permissions:{canManageOrders:false}}),null);
  assert.deepEqual(orderTaskScope(manager,'unassigned'),{assignedStaffId:null});
  assert.deepEqual(orderTaskScope(manager,'assigned'),{assignedStaffId:{$exists:true,$ne:null}});
});
test('only admins and explicitly authorized managers are task allocators',()=>{
  assert.equal(canAssignOrderTasks({role:'admin'}),true);
  assert.equal(canAssignOrderTasks(manager),true);
  assert.equal(canAssignOrderTasks({...manager,permissions:{canManageOrders:false}}),false);
  assert.equal(canAssignOrderTasks(staff),false);
  assert.equal(canAssignOrderTasks({role:'sales',permissions:{canManageOrders:true,canManageProducts:true}}),false);
});
test('invalid account IDs, priorities and calendar dates are rejected',()=>{
  const input={staffId:first.toUpperCase(),priority:'high',dueDate:'2028-02-29'};
  assert.deepEqual(validateOrderTask(input),{...input,staffId:first});
  for(const change of [{staffId:{$ne:null}},{staffId:''},{priority:'emergency'},
    {dueDate:'2026-02-29'},{dueDate:'2026-12-32'},{dueDate:'12/21/26'},{dueDate:null}]){
    assert.throws(()=>validateOrderTask({...input,...change}));
  }
  assert.deepEqual(validateOrderTask({staffId:null,priority:'normal',dueDate:''}),
    {staffId:null,priority:'normal',dueDate:''});
});
test('assignment and reassignment preserve private before/after snapshots without recording no-ops',()=>{
  const row={};
  const x={staffId:first,priority:'normal',dueDate:'2026-12-11'};
  const entry=applyOrderTask(row,x,'First',manager);
  assert.equal(entry.event,'task_assignment_changed');
  assert.equal(entry.public,false);
  assert.equal(entry.actorId,manager.id);
  assert.deepEqual(entry.taskBefore,{staffId:null,staffName:'',priority:'normal',dueDate:''});
  assert.deepEqual(entry.taskAfter,{...x,staffName:'First'});
  assert.equal(applyOrderTask(row,x,'First',manager),null);
  const y={...x,staffId:second,priority:'urgent'};
  const entry2=applyOrderTask(row,y,'Second',manager);
  assert.deepEqual(entry2.taskBefore,entry.taskAfter);
  assert.equal(row.assignedStaffId,second);
  assert.equal(row.taskPriority,'urgent');
  const plan=applyOrderTask(row,{...y,dueDate:''},'Second',manager);
  assert.equal(plan.event,'task_planning_changed');
  assert.equal(plan.taskAfter.dueDate,'');
});
test('assignment metadata stays off guest proof/tracking and staff do not receive contact/audit data',()=>{
  const row={_id:first,title:'Sample',quantity:10,assignedStaffId:first,taskDueDate:'2026-12-11',
    assignedStaffName:'First',taskPriority:'urgent',trackingTokenHash:'hidden',
    customer:{name:'Example',phone:'9876543210',address:'Private',instructions:'Check print'},
    history:[{event:'task_assignment_changed',public:false,actorId:manager.id,taskAfter:{staffId:first}},
      {event:'order_updated',public:true}]};
  const own=orderTaskProjection(row,staff);
  assert.deepEqual(own.customer,{name:'Example',instructions:'Check print'});
  assert.equal(own.taskPriority,'urgent');
  assert.deepEqual(own.history,[row.history[1]]);
  const management=orderTaskProjection(row,manager);
  assert.equal(management.customer.phone,'9876543210');
  assert.equal(management.history.length,2);
  const guest=publicOrderStatus(row);
  for(const key of ['assignedStaffId','assignedStaffName','taskDueDate','taskPriority','customer','trackingTokenHash'])
    assert.equal(key in guest,false);
  assert.deepEqual(guest.history.map(x=>x.event),['order_updated']);
});
