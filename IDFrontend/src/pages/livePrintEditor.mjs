export function hasLivePrintEditor(template){
  // Public preview-only items and malformed/unavailable drafts never get a Live edit CTA.
  if(template?.enabled!==true||typeof template.version!=='string'||!template.version||
    !Number.isFinite(template.width)||template.width<10||template.width>2500||
    !Number.isFinite(template.height)||template.height<10||template.height>2500||
    !Array.isArray(template.pages)||!template.pages.length||template.pages.length>12)return false;
  const ids=new Set();
  for(const page of template.pages){
    if(!Array.isArray(page?.fields)||page.fields.length>40)return false;
    for(const field of page.fields){
      if(typeof field?.id!=='string'||!/^f_[a-zA-Z0-9_-]{1,60}$/.test(field.id)||ids.has(field.id))return false;
      if(typeof field.label!=='string'||!field.label.trim()||
         !Number.isSafeInteger(field.maxLength)||field.maxLength<1||field.maxLength>300)return false;
      if(![field.x,field.y,field.w,field.h,field.fontSize].every(Number.isFinite)||
         field.x<0||field.y<0||field.w<1||field.h<1||field.fontSize<1||
         field.x+field.w>template.width+0.0001||field.y+field.h>template.height+0.0001||
         field.fontSize>Math.min(field.h,150)||!['left','center','right'].includes(field.align)||
         !['sans','serif'].includes(field.font)||typeof field.color!=='string'||!/^#[a-f0-9]{6}$/i.test(field.color))return false;
      ids.add(field.id);
      if(ids.size>80)return false;
    }
  }
  return ids.size>0;
}
