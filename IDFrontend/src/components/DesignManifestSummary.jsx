const rendererLabels={
 calendar:'Calendar renderer','wedding-pdf':'Wedding PDF renderer','e-invite':'E‑Invite website renderer',
 'print-template':'Physical print renderer'
};

export default function DesignManifestSummary({manifest}){
 if(!manifest||manifest.version!==1||!manifest.layout||!manifest.revision)return null;
 const {layout,revision}=manifest;
 const detail=layout.kind==='calendar'
  ? (layout.edition==='table'?'Table':'Wall')+' · '+layout.format+'-page format · front & back'
  :layout.kind==='paged'
   ? layout.pageCount+' configured '+(layout.pageCount===1?'page':'pages')+
     (layout.trimMm?' · '+layout.trimMm.width+' × '+layout.trimMm.height+' mm trim':'')
   :'Web design · no physical trim size';
 return <dl className="grid gap-1 text-xs text-gray-700">
  <div><dt className="inline font-semibold">Renderer: </dt><dd className="inline">{rendererLabels[manifest.renderer]??manifest.renderer}</dd></div>
  <div><dt className="inline font-semibold">Layout: </dt><dd className="inline">{detail}</dd></div>
  <div><dt className="inline font-semibold">Version: </dt><dd className="inline break-all">{revision.kind==='immutable'
    ? revision.id+' (immutable)' : 'Current published design; no immutable revision exposed'}</dd></div>
 </dl>;
}
