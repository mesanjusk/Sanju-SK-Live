
export const ratio=1536/1038;
export const papers={A4:[210,297],A3:[297,420],SRA3:[320,450],'12x18':[304.8,457.2],'13x19':[330.2,482.6],A5:[148,210]};
export const defaultPrint={paper:'A3',orientation:'landscape',customW:330,customH:480,margin:5,gapX:3,gapY:3,rows:2,cols:2,finishedW:0,copies:1,crop:false};
const finite=(x,lo,hi,label)=>{const n=Number(x);if(!Number.isFinite(n)||n<lo||n>hi)throw Error(label+' must be '+lo+'–'+hi);return n};
export function printGeometry(s){
 let [w,h]=s.paper==='custom'?[finite(s.customW,50,1200,'Paper width'),finite(s.customH,50,1200,'Paper height')]:(papers[s.paper]||papers.A3);
 if(s.orientation==='landscape'&&w<h||s.orientation==='portrait'&&w>h)[w,h]=[h,w];
 const margin=finite(s.margin,0,100,'Margin'),gx=finite(s.gapX,0,100,'Horizontal gap'),gy=finite(s.gapY,0,100,'Vertical gap');
 const rows=finite(s.rows,1,12,'Rows'),cols=finite(s.cols,1,12,'Columns');
 if(!Number.isInteger(rows)||!Number.isInteger(cols))throw Error('Rows and columns must be whole numbers.');
 const cw=(w-2*margin-(cols-1)*gx)/cols,ch=(h-2*margin-(rows-1)*gy)/rows;
 if(cw<=0||ch<=0)throw Error('Margins and gaps leave no room for artwork.');
 const itemRatio=s.calendarType==='wall'?1/ratio:ratio;const maxW=Math.min(cw,ch*itemRatio),itemW=Number(s.finishedW)===0?maxW:finite(s.finishedW,1,1200,'Finished width'),itemH=itemW/itemRatio;
 if(itemW>maxW+0.00001)throw Error('Finished size does not fit. Reduce size, rows, columns or margins.');
 if(s.crop&&(margin<2||cols>1&&gx<4||rows>1&&gy<4))throw Error('Crop marks require at least 2 mm outer margin and 4 mm gaps between adjacent items.');
 const copies=finite(s.copies,1,500,'Copies');if(!Number.isInteger(copies))throw Error('Copies must be a whole number.');
 return {w,h,margin,gx,gy,rows,cols,itemW,itemH,capacity:rows*cols,copies,gridW:itemW*cols+gx*(cols-1),gridH:itemH*rows+gy*(rows-1)};
}
export function buildItems(centers,months,variant,g){
 const out=[];
 for(const center of centers){
  let variants=[center.details];
  if(variant==='schools'&&center.details.schools?.length)variants=center.details.schools.map((_,i)=>({...center.details,footerMode:'school',schoolSelection:String(i)}));
  for(const details of variants)for(const month of months)for(let n=0;n<g.copies;n++){if(out.length>=500)throw Error('Limit 500 calendars per PDF job. Split large batches.');out.push({id:center.id,name:center.name,details,month})}
 }
 return out;
}
export function paginate(items,capacity){const pages=[];for(let i=0;i<items.length;i+=capacity)pages.push(items.slice(i,i+capacity));return pages}

export function schoolRuns(centers){
 return centers.flatMap(c=>c.details.schools?.length?c.details.schools.map((school,i)=>({key:c.id+':'+i,id:c.id,name:c.name,school:school.name,details:{...c.details,footerMode:'school',schoolSelection:String(i)}})):[{key:c.id+':center',id:c.id,name:c.name,school:c.details.centerName||c.name,details:c.details}]);
}
// Each cut calendar leaf has a front and back month. Pair the reverse side by the physical flip axis.
export function duplexPlan(runs,geo,{start='',quantities={},packing='continuous',flip='short',pairing='reverse',format='6',limit=4000}={}){
 if(geo.rows!==2||geo.cols!==2)throw Error('Duplex calendar requires 2 rows and 2 columns.');
 const offset=start?runs.findIndex(r=>r.key===start):0;
 if(offset<0)throw Error('Starting school is not selected.');
 const remaining=runs.slice(offset);
 const sheets=[];let leaves=[],count=0,blank=0,sets=0,previous=null;
 const flush=()=>{if(!leaves.length)return;if(sheets.length>=limit)throw Error('Too many sheets. Split this job into smaller centre batches.');const front=Array(4).fill(null),back=Array(4).fill(null);
  const mirrorCols=geo.w>=geo.h?flip==='short':flip==='long';
  leaves.forEach((leaf,i)=>{const row=Math.floor(i/2),col=i%2,j=mirrorCols?row*2+(1-col):(1-row)*2+col;front[i]=leaf.front;back[j]=leaf.back});
  blank+=4-leaves.length;sheets.push({front,back});leaves=[];
 };
 for(const run of remaining){
  if(previous&&(packing==='school'||packing==='centre'&&previous.id!==run.id))flush();
  const quantity=Number(quantities[run.key]??geo.copies);
  if(!Number.isInteger(quantity)||quantity<0||quantity>500)throw Error('School quantity must be a whole number from 0 to 500.');
  for(let copy=0;copy<quantity;copy++){
   sets++;
   for(const [frontMonth,backMonth] of (String(format)==='3'?[[0,1],[2,3],[4,5]]:pairing==='reverse'?[[0,11],[1,10],[2,9],[3,8],[4,7],[5,6]]:pairing==='blocks'?[[0,4],[1,5],[2,6],[3,7],[8,10],[9,11]]:[[0,1],[2,3],[4,5],[6,7],[8,9],[10,11]])){const common={id:run.id,name:run.name,school:run.school,details:run.details,copy:copy+1};leaves.push({front:{...common,month:frontMonth},back:{...common,month:backMonth}});count+=2;if(leaves.length===4)flush()}
  }
  if(quantity>0)previous=run;
 }
 flush();return {sheets,sets,months:count,blankLeaves:blank};
}
