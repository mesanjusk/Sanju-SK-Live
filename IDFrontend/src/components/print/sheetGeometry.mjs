export const paperSizes={A4:[210,297],A3:[297,420],SRA3:[320,450],'12x18':[304.8,457.2],'13x19':[330.2,482.6],A5:[148,210]};
export const defaults={paper:'12x18',orientation:'landscape',customW:330,customH:480,margin:5,gapX:4,gapY:4,rows:2,cols:2,copies:1,duplex:false,flip:'long',crop:true,rotate:false,markClearance:0.5};
function number(v,min,max,label,integer=false){const n=Number(v);if(!Number.isFinite(n)||n<min||n>max||(integer&&!Number.isInteger(n)))throw Error(label+' must be '+min+'–'+max+(integer?' (whole number)':''));return n;}
export function sheetGeometry(template,s){
 const sourceW=number(template.width,10,2500,'Artwork width'),sourceH=number(template.height,10,2500,'Artwork height');
 const [a,b]=s.paper==='custom'?[number(s.customW,50,2500,'Sheet width'),number(s.customH,50,2500,'Sheet height')]:(paperSizes[s.paper]||paperSizes['12x18']);
 const [w,h]=s.orientation==='landscape'?[Math.max(a,b),Math.min(a,b)]:[Math.min(a,b),Math.max(a,b)];
 const margin=number(s.margin,0,100,'Margin'),gx=number(s.gapX,0,100,'Horizontal gap'),gy=number(s.gapY,0,100,'Vertical gap');
 const markClearance=s.crop?number(s.markClearance??0.5,0.5,15,'Crop mark clearance'):0;
 const markLength=1.5,markReach=markClearance+markLength;
 const edgeAllowance=0.25;
 const rows=number(s.rows,1,12,'Rows',true),cols=number(s.cols,1,12,'Columns',true),copies=number(s.copies,1,100000,'Quantity',true);
 const iw=s.rotate?sourceH:sourceW,ih=s.rotate?sourceW:sourceH;
 const gw=cols*iw+(cols-1)*gx,gh=rows*ih+(rows-1)*gy;
 if(gw>w-2*margin+.00001||gh>h-2*margin+.00001)throw Error('Artwork does not fit at 100% scale. Reduce rows/columns, gaps, or choose larger paper.');
 // Actual centered outside space may be larger than the requested minimum
 // margin, so validate the real clearance rather than the margin input alone.
 const x0=(w-gw)/2,y0=(h-gh)/2;
 if(s.crop&&(Math.min(x0,y0)+.00001<markReach+edgeAllowance||
   cols>1&&gx+.00001<2*markReach||rows>1&&gy+.00001<2*markReach))
  throw Error('Crop marks need '+(markReach+edgeAllowance)+' mm outside the grid and '+(2*markReach)+' mm in each gap. Reduce clearance or choose more sheet space.');
 if(s.duplex&&(template.pages.length<2||template.pages.length%2!==0))throw Error('Duplex requires front/back page pairs.');
 const capacity=rows*cols,sets=Math.ceil(copies/capacity),sheets=sets*(s.duplex?template.pages.length/2:template.pages.length);
 return {w,h,sourceW,sourceH,iw,ih,rows,cols,capacity,copies,sets,sheets,sides:sheets*(s.duplex?2:1),x0,y0,gx,gy,markClearance,markLength,rotate:!!s.rotate,duplex:!!s.duplex,flip:s.flip==='short'?'short':'long',crop:!!s.crop};
}
export function slots(g,sheet,back=false){
 const count=Math.min(g.capacity,Math.max(0,g.copies-sheet*g.capacity));
 const mirrorColumns=g.w>=g.h?g.flip==='short':g.flip==='long';
 return Array.from({length:count},(_,i)=>{let row=Math.floor(i/g.cols),col=i%g.cols;if(back){if(mirrorColumns)col=g.cols-1-col;else row=g.rows-1-row;}
 return {x:g.x0+col*(g.iw+g.gx),y:g.y0+row*(g.ih+g.gy),index:i};});
}
export function planSides(template,g,start=0,maxSheets=100){
 const end=Math.min(g.sets,start+Math.max(1,Math.floor(maxSheets/(g.duplex?template.pages.length/2:template.pages.length))));
 if(start<0||start>=g.sets||end<=start)throw Error('Choose a valid batch.');
 const sides=[];
 for(let set=start;set<end;set++)for(let page=0;page<template.pages.length;page++){const back=g.duplex&&page%2===1;sides.push({page,set,back,slots:slots(g,set,back)})}
 return {sides,end};
}
