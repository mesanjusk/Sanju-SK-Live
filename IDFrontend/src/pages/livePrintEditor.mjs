// Advertise live editing only when the public template request has returned
// a usable editor, never from a product card or a loading/error fallback.
export function hasLivePrintEditor(template){
 return template?.enabled===true&&typeof template.version==='string'&&template.version.length>0&&
  Number.isFinite(template.width)&&template.width>0&&Number.isFinite(template.height)&&template.height>0&&
  Array.isArray(template.pages)&&template.pages.length>0&&
  template.pages.every(page=>Array.isArray(page?.fields)&&
    page.fields.every(field=>typeof field?.id==='string'&&field.id.length>0))&&
  template.pages.some(page=>page.fields.length>0);
}
