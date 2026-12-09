import assert from 'node:assert/strict';
import test from 'node:test';
import {hasLivePrintEditor} from './livePrintEditor.mjs';

const editable={enabled:true,version:'saved-version',width:100,height:200,pages:[{fields:[{id:'f_name'}]}]};
test('a published version with editable fields can open the real live editor',()=>{
 assert.equal(hasLivePrintEditor(editable),true);
 assert.equal(hasLivePrintEditor({...editable,pages:[{fields:[]},...editable.pages]}),true);
});
test('preview-only products, unavailable and malformed templates do not advertise live editing',()=>{
 for(const value of [undefined,null,{pages:[{}]},{...editable,enabled:false},{...editable,version:''},{...editable,width:0},
  {...editable,pages:[]},{...editable,pages:[{fields:[]}]},{...editable,pages:[null]},
  {...editable,pages:[...editable.pages,{}]},{...editable,pages:[...editable.pages,{fields:[null]}]}]){
  assert.equal(hasLivePrintEditor(value),false);
 }
});
