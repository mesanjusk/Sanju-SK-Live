export function calendarCard(calendar) {
  return {
    key: calendar.type + calendar.format,
    source: 'calendar',
    title: (calendar.type === 'table' ? 'Table' : 'Wall') + ' calendar',
    subtitle: calendar.format + '-page front & back',
    price: calendar.packages[0]?.price,
    href: '/calendar?type=' + calendar.type + '&format=' + calendar.format,
  };
}

export function invitationCard(theme) {
  return {
    key: theme.id,
    source: 'invitation',
    title: theme.name,
    subtitle: ['Digital invitation', theme.category].filter(Boolean).join(' · '),
    keywords: theme.category,
    image: theme.image,
    href: '/invitations/design/' + encodeURIComponent(theme.id),
  };
}

export function weddingPdfCard(template) {
  return {
    key: template.id,
    source: 'wedding-pdf',
    title: template.name,
    subtitle: 'Wedding PDF · ' + template.pageCount + ' pages',
    keywords: 'wedding invitation card printable pdf',
    image: template.image,
    href: '/wedding-pdfs/' + encodeURIComponent(template.id),
  };
}

const themeId=/^[a-f0-9]{24}$/i;

const manifestVersion=1;
const versionToken=/^[A-Za-z0-9_-]{1,80}$/;
const currentPublished={kind:'current-published'};
const designManifest=({reference,renderer,href,revision,layout})=>({
  version:manifestVersion, reference, renderer, href, revision, layout,
});

function nativeManifest({reference,source,href,calendar,pageCount}){
  const renderer=source==='invitation'?'e-invite':source;
  const layout=source==='calendar'
    ? {kind:'calendar',format:calendar.format,edition:calendar.type,sides:'front-back'}
    : source==='wedding-pdf' ? {kind:'paged',pageCount} : {kind:'web'};
  return designManifest({reference,renderer,href,revision:{...currentPublished},layout});
}

export function printDesignManifest({id,slug,revision}={}){
  if(typeof id!=='string'||!themeId.test(id)||
    typeof revision?.version!=='string'||!versionToken.test(revision.version)||revision.schemaVersion!==1||
    !Number.isInteger(revision.pageCount)||revision.pageCount<1||revision.pageCount>12||
    ![revision.width,revision.height].every(value=>typeof value==='number'&&Number.isFinite(value)&&value>=10&&value<=2500))return null;
  const key=typeof slug==='string'&&slug.length<=150&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)?slug:id;
  return designManifest({reference:'print:'+id,renderer:'print-template',href:'/products/'+encodeURIComponent(key),
    revision:{kind:'immutable',id:revision.version,schemaVersion:revision.schemaVersion},
    layout:{kind:'paged',pageCount:revision.pageCount,trimMm:{width:revision.width,height:revision.height}}});
}

// Normalized references to real published products, not new product records.
// A reference is scoped to its native renderer and keeps its original URL.
export function nativeProductDiscovery({calendars=[],themes=[],weddingPdfs=[]}={}){
  const rows = [];
  const seen = new Set();
  const add=({reference,source,nativeId,title,href,details,calendar,pageCount})=>{
    if(seen.has(reference))return;
    seen.add(reference);
    rows.push({reference,source,nativeId,title,href,details,manifest:nativeManifest({reference,source,href,calendar,pageCount})});
  };
  for(const calendar of calendars){
    if(!['table','wall'].includes(calendar?.type)||!['3','6'].includes(calendar?.format))continue;
    const nativeId=calendar.type+':'+calendar.format;
    const {title,href,subtitle}=calendarCard({...calendar,packages:[]});
    add({reference:'calendar:'+nativeId,source:'calendar',nativeId,title,href,details:subtitle,calendar});
  }
  for(const template of weddingPdfs){
    if(typeof template?.id!=='string'||!themeId.test(template.id)||typeof template.name!=='string'||!template.name.trim()||
      !Number.isInteger(template.pageCount)||template.pageCount<1)continue;
    const {title,href,subtitle}=weddingPdfCard(template);
    add({reference:'wedding-pdf:'+template.id,source:'wedding-pdf',nativeId:template.id,title,href,details:subtitle,pageCount:template.pageCount});
  }
  for(const theme of themes){
    if(typeof theme?.id!=='string'||!themeId.test(theme.id)||typeof theme.name!=='string'||!theme.name.trim())continue;
    const {title,href,subtitle}=invitationCard(theme);
    add({reference:'invitation:'+theme.id,source:'invitation',nativeId:theme.id,title,href,details:subtitle});
  }
  return {version:1,products:rows};
}

export const nativePageSize = 24;
export function parseNativeProductQuery(params) {
  const source = params.get('source') ?? 'calendar';
  const query = (params.get('q') ?? '').trim();
  const rawPage = params.get('page') ?? '1';
  const page = Number(rawPage);
  if(!['calendar','wedding-pdf','invitation'].includes(source)||query.length>100||
    !/^[1-9]\d{0,2}$/.test(rawPage)||page>100)return null;
  return {source,query,page,offset:(page-1)*nativePageSize,limit:nativePageSize+1};
}

export const nativeSourceFields=Object.freeze({
  calendar:'calendars','wedding-pdf':'weddingPdfs',invitation:'themes',
});

export function nativeProductPage(catalogue,{page,source}) {
  const field=nativeSourceFields[source];
  const nativeRows=catalogue[field] ?? [];
  const {version,products}=nativeProductDiscovery({[field]:nativeRows.slice(0,nativePageSize)});
  return {version,source,page,pageSize:nativePageSize,
    hasMore:page<100&&nativeRows.length>nativePageSize,products};
}

export function nativeProductSearch(query) {
  if(!query)return null;
  const id=query.replace(/^(?:wedding-pdf|invitation):/i,'');
  if(/^[a-f0-9]{24}$/i.test(id))return {id};
  const slash=String.fromCharCode(92);
  return {literal:Array.from(query,char=>('.*+?^${}()|[]'+slash).includes(char)?slash+char:char).join('')};
}
