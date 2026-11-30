// Job sheet contains text only; a proof is not a production-resolution asset.
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function jobSheet(order){
 const spec=order.customization||{},rows=[['Order reference',order._id],['Product',order.title],['Quantity',order.quantity+' pcs'],['Size',spec.size||'Confirm with studio'],['Material',spec.material||'Confirm with studio'],['Required by',spec.deadline||'Not specified'],['Artwork instructions',spec.artworkNotes||'—'],['Production status',order.workflowStatus],['Artwork status',order.artworkStatus]];
 return '<!doctype html><html><head><meta charset="utf-8"><title>SK production job sheet</title><style>@page{size:A4;margin:15mm}body{font:14px Arial,sans-serif;color:#222;max-width:180mm;margin:20px auto}h1{font-size:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #aaa;text-align:left;padding:10px;vertical-align:top;white-space:pre-wrap;overflow-wrap:anywhere}th{width:32%}.check{margin:28px 0;line-height:2}@media print{button{display:none}}</style></head><body><h1>SK DIGITAL · Production job sheet</h1><p>Use approved production artwork. Confirm specifications before printing.</p><table>'+rows.map(([k,v])=>'<tr><th>'+escape(k)+'</th><td>'+escape(v)+'</td></tr>').join('')+'</table><div class="check">□ Artwork approved &nbsp; □ Size and material confirmed<br>□ Print quantity checked &nbsp; □ Finishing and packing checked<br>Operator: _____________________ &nbsp; Date: _____________</div><button id="print">Print / Save PDF</button></body></html>';
}
export function printJobSheet(order){
 if(!order||order.artworkStatus!=='approved')return false;
 const w=window.open('','_blank');if(!w)return false;
 w.opener=null;w.document.open();w.document.write(jobSheet(order));w.document.close();w.document.getElementById('print').addEventListener('click',()=>w.print());return true;
}
