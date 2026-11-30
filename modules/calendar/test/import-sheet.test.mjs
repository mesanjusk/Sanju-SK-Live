import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {readImportSheet} from '../lib/import-sheet.mjs';
test('UTF-8 CSV preserves quoted commas, phone and Hindi',async()=>{
 const s=await readImportSheet(Buffer.from('\uFEFFCentre Code,Centre Name,Phone\r\n001,"विद्यालय, ABC",09876543210\r\n'),'list.csv');
 assert.equal(s.getRow(2).getCell(1).text,'001');assert.equal(s.getRow(2).getCell(2).text,'विद्यालय, ABC');assert.equal(s.getRow(2).getCell(3).text,'09876543210');
});
test('reads prefixed spreadsheet XML with absolute workbook relationship',async()=>{
 const z=new JSZip();
 z.file('xl/workbook.xml','<x:workbook xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><x:sheets><x:sheet name="Import" sheetId="1" r:id="r1"/></x:sheets></x:workbook>');
 z.file('xl/_rels/workbook.xml.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Target="/xl/worksheets/sheet1.xml" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet"/></Relationships>');
 z.file('xl/sharedStrings.xml','<x:sst xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:si><x:t>Centre Code</x:t></x:si><x:si><x:t>001</x:t></x:si></x:sst>');
 z.file('xl/worksheets/sheet1.xml','<x:worksheet xmlns:x="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><x:sheetData><x:row r="1"><x:c r="A1" t="s"><x:v>0</x:v></x:c><x:c r="B1" t="inlineStr"><x:is><x:t>Centre Name</x:t></x:is></x:c></x:row><x:row r="2"><x:c r="A2" t="s"><x:v>1</x:v></x:c><x:c r="B2" t="inlineStr"><x:is><x:t>विद्यालय</x:t></x:is></x:c></x:row></x:sheetData></x:worksheet>');
 const sheet=await readImportSheet(await z.generateAsync({type:'nodebuffer'}),'sample.xlsx');
 assert.equal(sheet.getRow(2).getCell(1).text,'001');assert.equal(sheet.getRow(2).getCell(2).text,'विद्यालय');
});
