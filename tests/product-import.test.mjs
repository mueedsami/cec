import {test} from 'node:test';
import assert from 'node:assert/strict';
import Papa from 'papaparse';
import readExcelFile from 'read-excel-file/node';
import writeExcelFile from 'write-excel-file/node';
import {extractRows,buildPreview,parsePrice,parseStatus,parseField,templateHeaders} from '../lib/product-import.ts';
const record={id:'Master SKU Tracker:3',sku_code:'001234',product_name:'Existing product',source_sheet:'Master SKU Tracker',source_row:3,updated_at:'2026-12-21T00:00:00+00:00'};
test('CSV retains leading zero SKU and accepts explicit inactive status',()=>{
 const data=Papa.parse('sku_code,product_name,is_active,mrp\n001234,Existing product,Inactive,35.50').data;
 const rows=extractRows('CSV',data.map((cells,i)=>({row:i+1,cells})));
 assert.equal(rows[0].fields.sku_code,'001234');
 const plan=buildPreview(rows,[record]);assert.equal(plan[0].action,'update');assert.equal(plan[0].save.fields.is_active,false);assert.equal(plan[0].save.fields.mrp,35.5);assert.equal(plan[0].save.expected_updated_at,record.updated_at);
});
test('creates new product with zero MRP and valid status',()=>{const rows=extractRows('CSV',[{row:1,cells:['sku_code','product_name','status','mrp']},{row:2,cells:['NEW-1','New product','Active','0']}]);const plan=buildPreview(rows,[record]);assert.equal(plan[0].action,'create');assert.equal(plan[0].save.fields.mrp,0)});
test('blocks duplicate code without record ID but resolves exported identity',()=>{
 const other={...record,id:'Bundle & CPP:4',source_sheet:'Bundle & CPP',source_row:4};
 const rows=extractRows('CSV',[{row:1,cells:['sku_code','product_name']},{row:2,cells:['001234','Updated']}]);
 assert.equal(buildPreview(rows,[record,other])[0].action,'error');
 rows[0].recordId=other.id;assert.equal(buildPreview(rows,[record,other])[0].save.id,other.id);
});
test('original workbook resolves duplicates only if source row agrees',()=>{
 const other={...record,id:'Bundle & CPP:4',source_sheet:'Bundle & CPP',source_row:4};
 const rows=extractRows('Master SKU Tracker',[{row:2,cells:['UBL Code','SKU','Sku Updated Perfect Name','Status','WEIGHT','TYPE OF WEIGHT']},{row:3,cells:['001234','','Updated','Inactive',100,'ML']}]);
 const plan=buildPreview(rows,[record,other]);assert.equal(plan[0].save.id,record.id);assert.equal(plan[0].save.fields.pack_size,'100 ML');
});
test('blank upload cells leave data unchanged; manual can explicitly clear',()=>{
 const rows=extractRows('CSV',[{row:1,cells:['sku_code','description','mrp']},{row:2,cells:['001234','','25']}]);assert.deepEqual(rows[0].fields,{sku_code:'001234',mrp:25});assert.equal(parseField('description','',true),null);
});
test('validation catches missing ID, status, and invalid price; rounds prices to cents',()=>{
 assert.equal(parsePrice('213.3333333'),213.33);assert.equal(parsePrice('1.005'),1.01);assert.throws(()=>parsePrice('-10'));assert.throws(()=>parseStatus('maybe'));
 const rows=extractRows('CSV',[{row:1,cells:['sku_code','product_name','is_active']},{row:2,cells:['','No code','Active']},{row:3,cells:['NEW','No status','']}]);assert.deepEqual(buildPreview(rows,[]).map(p=>p.action),['error','error']);
});
test('XLSX typed record ID and statuses round-trip',async()=>{
 const data=[templateHeaders,templateHeaders.map(k=>k==='record_id'?record.id:k==='sku_code'?record.sku_code:k==='product_name'?'Changed':k==='is_active'?'Inactive':'')];
 const buffer=await writeExcelFile(data,{sheet:'Products'}).toBuffer();
 const sheets=await readExcelFile(buffer);
 const plan=buildPreview(extractRows('Products',sheets[0].data.map((cells,i)=>({row:i+1,cells}))),[record]);assert.equal(plan[0].save.id,record.id);assert.equal(plan[0].save.fields.is_active,false);
});
