import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {XMLParser} from 'fast-xml-parser';
import {parse} from 'csv-parse/sync';
import path from 'node:path';

const asArray=v=>v==null?[]:Array.isArray(v)?v:[v];
const text=v=>v==null?'':typeof v==='object'?String(v['#text']??''):String(v);
const rich=v=>v==null?'':v.t!=null?text(v.t):asArray(v.r).map(r=>text(r.t)).join('');
function column(ref){let n=0;for(const ch of String(ref).match(/^[A-Z]+/i)?.[0]?.toUpperCase()||'')n=n*26+ch.charCodeAt(0)-64;return n}
const parser=new XMLParser({ignoreAttributes:false,removeNSPrefix:true,parseTagValue:false,parseAttributeValue:false,trimValues:false,processEntities:false});
function sheetFromRows(rows){
 const book=new ExcelJS.Workbook(),sheet=book.addWorksheet('Import');
 for(const r of rows)sheet.addRow(r.map(v=>v==null?'':String(v)));
 return sheet;
}
async function readPortableXlsx(buf){
 const zip=await JSZip.loadAsync(buf);
 async function xml(name,required=true){
  const entry=zip.file(name);
  if(!entry){if(required)throw Error('Missing '+name);return null}
  const s=await entry.async('string');
  if(s.length>30_000_000||/<!DOCTYPE|<!ENTITY/i.test(s))throw Error('Unsupported XML');
  return parser.parse(s);
 }
 const workbook=(await xml('xl/workbook.xml')).workbook;
 const first=asArray(workbook?.sheets?.sheet)[0];
 if(!first)throw Error('No worksheets');
 const rels=asArray((await xml('xl/_rels/workbook.xml.rels')).Relationships?.Relationship);
 const target=rels.find(r=>r['@_Id']===first['@_id'])?.['@_Target'];
 if(!target)throw Error('Missing worksheet target');
 const sheetPath=target.startsWith('/')?target.slice(1):path.posix.normalize(path.posix.join('xl',target));
 if(!sheetPath.startsWith('xl/'))throw Error('Invalid worksheet target');
 const ss=await xml('xl/sharedStrings.xml',false);
 const strings=asArray(ss?.sst?.si).map(rich);
 const data=(await xml(sheetPath)).worksheet?.sheetData;
 const rows=[];
 for(const row of asArray(data?.row)){
  const i=Number(row['@_r']||rows.length+1);
  if(!Number.isInteger(i)||i<1||i>10001)throw Error('Too many rows');
  const values=[];
  for(const cell of asArray(row.c)){
   const j=column(cell['@_r'])||values.length+1;
   if(j>256)continue;
   const type=cell['@_t'],v=text(cell.v);
   values[j-1]=type==='s'?strings[Number(v)]??'':type==='inlineStr'?rich(cell.is):v;
  }
  rows[i-1]=Array.from({length:values.length},(_,k)=>values[k]??'');
 }
 return sheetFromRows(Array.from({length:rows.length},(_,i)=>rows[i]??[]));
}
export async function readImportSheet(buf,name){
 if(/\.csv$/i.test(name)){
  const rows=parse(buf,{bom:true,relax_column_count:true,skip_empty_lines:true,max_record_size:100000});
  if(rows.length>10001)throw Error('Too many rows');
  return sheetFromRows(rows);
 }
 try{
  const wb=new ExcelJS.Workbook();await wb.xlsx.load(buf);
  const sheet=wb.worksheets[0];
  if(sheet?.rowCount&&sheet.getRow(1).cellCount)return sheet;
 }catch{}
 return readPortableXlsx(buf);
}
