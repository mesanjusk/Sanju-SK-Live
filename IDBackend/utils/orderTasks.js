import {canManageOrders,orderForWorkspace} from './workspaceAccess.js';

const priorities=new Set(['low','normal','high','urgent']);
const objectId=/^[a-f0-9]{24}$/i;
export function canAssignOrderTasks(user){
  return canManageOrders(user)&&['admin','manager'].includes(user.role);
}
export function taskAccessFor(user){
  return {ownOnly:user?.role==='staff',manage:canAssignOrderTasks(user)};
}
export function orderTaskScope(user,view){
  if(!canManageOrders(user))return null;
  if(user.role==='staff'){
    if(!objectId.test(String(user.id??'')))return null;
    return {assignedStaffId:String(user.id)};
  }
  if(canAssignOrderTasks(user)){
    if(view==='unassigned')return {assignedStaffId:null};
    if(view==='assigned')return {assignedStaffId:{$exists:true,$ne:null}};
  }
  return {};
}
export function validateOrderTask(input){
  if(!input||typeof input!=='object'||Array.isArray(input))
    throw new Error('Provide a staff choice, priority and due date.');
  const {staffId,priority,dueDate}=input;
  if(staffId!==null&&(typeof staffId!=='string'||!objectId.test(staffId)))
    throw new Error('Choose a valid staff member or Unassigned.');
  if(typeof priority!=='string'||!priorities.has(priority))
    throw new Error('Choose a valid task priority.');
  if(typeof dueDate!=='string'||(dueDate!==''&&(!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(dueDate)||
    !Number.isFinite(Date.parse(dueDate))||new Date(dueDate).toISOString().slice(0,10)!==dueDate)))
    throw new Error('Enter a valid task due date.');
  return {staffId:staffId?.toLowerCase()??null,priority,dueDate};
}
export function applyOrderTask(order,task,staffName='',actor={}){
  const before={staffId:order.assignedStaffId?String(order.assignedStaffId):null,
    staffName:order.assignedStaffName??'',priority:order.taskPriority??'normal',dueDate:order.taskDueDate??''};
  const after={...task,staffName:task.staffId?String(staffName).slice(0,150):''};
  const moved=before.staffId!==after.staffId;
  if(!moved&&before.priority===after.priority&&before.dueDate===after.dueDate)return null;
  order.assignedStaffId=after.staffId;
  order.assignedStaffName=after.staffName;
  order.taskPriority=after.priority;
  order.taskDueDate=after.dueDate;
  const note=moved?
    [(before.staffName||'Unassigned')+' → '+(after.staffName||'Unassigned'),
      'Priority: '+after.priority,'Due: '+(after.dueDate||'none')].join(' · '):
    ['Priority: '+before.priority+' → '+after.priority,
      'Due: '+(before.dueDate||'none')+' → '+(after.dueDate||'none')].join(' · ');
  return {event:moved?'task_assignment_changed':'task_planning_changed',note:note.slice(0,300),
    by:String(actor.username??'staff').slice(0,80),actorId:String(actor.id??'').slice(0,24),
    public:false,taskBefore:before,taskAfter:after};
}
export function orderTaskProjection(order,user){
  const row=orderForWorkspace(order,user);
  if(user?.role==='staff'){
    // Customer contact details remain with managers or other authorized roles.
    const {name,instructions}=row.customer??{};
    row.customer={name,instructions};
    row.history=(row.history??[]).filter(entry=>!['task_assignment_changed','task_planning_changed'].includes(entry.event));
  }
  return row;
}
