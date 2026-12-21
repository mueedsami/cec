export const editableFields=['sku_code','product_name','is_active','mrp','brand','business_group','category','subcategory','variant','pack_size','product_type','shelf_life','dms_name','pack_descriptor','description','highlights','image_url'] as const;
export type Field=typeof editableFields[number];
export type Fields=Partial<Record<Field,string|number|boolean|null>>;
export type ProductKey={id:string;sku_code:string;product_name:string;source_sheet:string;source_row:number;updated_at:string};
export type SaveRow={id:string|null;expected_updated_at:string|null;fields:Fields};
export type UploadRow={sheet:string;row:number;fields:Fields;recordId?:string;errors:string[]};
export type PreviewRow={sheet:string;row:number;sku:string;name:string;action:'create'|'update'|'error';error?:string;save?:SaveRow};
export const labels:Record<Field,string>={sku_code:'UBL SKU code',product_name:'Product name',is_active:'Status',mrp:'MRP (BDT)',brand:'Brand',business_group:'Business group',category:'Category',subcategory:'Subcategory',variant:'Variant',pack_size:'Pack size / weight',product_type:'Product type',shelf_life:'Shelf life (days or explicit unit)',dms_name:'DMS name',pack_descriptor:'Pack descriptor',description:'Product description',highlights:'Product highlights',image_url:'Product image URL'};
export const workbookSheets=['Master SKU Tracker','Unilever Pureit','ARTISAN & ARC INTERNATIONAL','Bundle & CPP'];
export const normalize=(s:unknown)=>String(s??'').trim();
const fold=(s:string)=>s.trim().toLowerCase();
const canonicalize=(s:string)=>s.trim().toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases:Record<string,Field|'record_id'|'weight'|'weight_unit'>={
  id:'record_id',recordid:'record_id',ublcode:'sku_code',skucode:'sku_code',sku:'sku_code',productcode:'sku_code',productname:'product_name',skuupdatedperfectname:'product_name',name:'product_name',
  status:'is_active',isactive:'is_active',activeinactive:'is_active',mrp:'mrp',price:'mrp',mrpbdt:'mrp',brand:'brand',businessgroup:'business_group',bu:'business_group',
  ublcat:'category',category:'category',subcategory:'subcategory',variant:'variant',packsize:'pack_descriptor',producttype:'product_type',type:'product_type',shelflife:'shelf_life',productsshelflife:'shelf_life',
  skunamedms:'dms_name',dmsname:'dms_name',packdescriptor:'pack_descriptor',description:'description',productdescription:'description',highlights:'highlights',producthighlights:'highlights',
  updatedheroimage:'image_url',imageurl:'image_url',productimageurl:'image_url',weight:'weight',typeofweight:'weight_unit',weightunit:'weight_unit'
};
export function headerKey(value:unknown):Field|'record_id'|'weight'|'weight_unit'|null{
  const original=normalize(value).toLowerCase();
  if((editableFields as readonly string[]).includes(original)) return original as Field;
  return aliases[canonicalize(original)]??null;
}
export function parseStatus(value:unknown):boolean{
  const v=fold(normalize(value));if(['active','true','yes','y','1'].includes(v))return true;if(['inactive','false','no','n','0'].includes(v))return false;throw new Error('Status must be Active or Inactive');
}
export function parsePrice(value:unknown):number{
  const raw=normalize(value).replace(/^(?:BDT|Tk\.?|৳)\s*/i,'').replace(/,/g,'');
  if(!/^\d{1,12}(?:\.\d+)?$/.test(raw))throw new Error('MRP must be a nonnegative numeric amount');
  const [whole,fraction='']=raw.split('.');const cents=BigInt(whole)*100n+BigInt((fraction+'00').slice(0,2))+(Number((fraction+'000')[2])>=5?1n:0n);
  if(cents>99999999999999n)throw new Error('MRP exceeds the supported amount');return Number(cents)/100;
}
export function parseField(field:Field,value:unknown,blankIsNull=false):string|number|boolean|null|undefined{
  const v=normalize(value);
  if(v==='')return blankIsNull?null:undefined;
  if(field==='is_active')return parseStatus(v);
  if(field==='mrp')return parsePrice(v);
  if(field==='sku_code'&&v.length>120)throw new Error('SKU code is too long');
  if(field==='product_name'&&v.length>500)throw new Error('Product name is too long');
  if(field==='image_url'){try{const u=new URL(v);if(u.protocol!=='https:'||u.username||u.password)throw Error();}catch{throw new Error('Image URL must be a valid HTTPS link')}}
  return v;
}
export function extractRows(sheet:string,rows:{row:number;cells:unknown[]}[]):UploadRow[]{
  const headerIndex=rows.slice(0,15).findIndex(({cells})=>{
    const keys=cells.map(headerKey);return (keys.includes('sku_code')||keys.includes('record_id'))&&keys.some(k=>k&&k!=='sku_code'&&k!=='record_id');
  });
  if(headerIndex<0) return [];
  const headerCells=rows[headerIndex].cells;
  const keys=headerCells.map(headerKey);
  if(headerCells.some(c=>canonicalize(normalize(c))==='ublcode')) headerCells.forEach((c,i)=>{if(canonicalize(normalize(c))==='sku')keys[i]=null});
  const recognised=keys.filter(Boolean);if(new Set(recognised).size!==recognised.length)throw new Error(sheet+': duplicate recognized column headers');
  const result:UploadRow[]=[];
  for(const {row,cells} of rows.slice(headerIndex+1)){
    if(!cells.some(x=>normalize(x)!==''))continue;
    const values:Partial<Record<NonNullable<ReturnType<typeof headerKey>>,unknown>>={};
    for(let i=0;i<keys.length;i++){const key=keys[i];if(key)values[key]=cells[i]}
    // Skip actual summary/footer rows only when they contain no identified product fields.
    if(!Object.values(values).some(x=>normalize(x)!==''))continue;
    const errors:string[]=[],fields:Fields={};
    if(!normalize(values.pack_size)&&normalize(values.weight)) values.pack_size=[normalize(values.weight),normalize(values.weight_unit)].filter(Boolean).join(' ');
    for(const field of editableFields){
      try{const value=parseField(field,values[field]);if(value!==undefined)fields[field]=value;}
      catch(e){errors.push(e instanceof Error?e.message:String(e))}
    }
    result.push({sheet,row,fields,recordId:normalize(values.record_id)||undefined,errors});
  }
  return result;
}
export function buildPreview(rows:UploadRow[],existing:ProductKey[]):PreviewRow[]{
  const byId=new Map(existing.map(p=>[p.id,p]));
  const byCode=new Map<string,ProductKey[]>(),bySource=new Map(existing.map(p=>[p.source_sheet+':'+p.source_row,p]));
  existing.forEach(p=>{const key=fold(p.sku_code);byCode.set(key,[...(byCode.get(key)??[]),p])});
  const seenIds=new Set<string>(),seenNew=new Set<string>();
  return rows.map(row=>{
    const sku=String(row.fields.sku_code??''),code=fold(sku),name=String(row.fields.product_name??'');
    const base={sheet:row.sheet,row:row.row,sku,name};
    const fail=(error:string):PreviewRow=>({...base,action:'error',error});
    if(row.errors.length)return fail(row.errors.join('; '));
    if(!sku&&!row.recordId)return fail('Missing SKU code or record ID');
    let target:ProductKey|undefined;
    if(row.recordId){
      target=byId.get(row.recordId);
      if(!target)return fail('Record ID not found. Export the current catalogue before updating.');
    }else{
      const candidates=byCode.get(code)??[];
      if(candidates.length===1)target=candidates[0];
      else if(candidates.length>1){
        const source=workbookSheets.includes(row.sheet)?bySource.get(row.sheet+':'+row.row):undefined;
        if(source&&fold(source.sku_code)===code)target=source;
        else return fail('SKU code matches multiple records. Use the exported record ID to choose the exact product.');
      }
    }
    if(target){
      if(seenIds.has(target.id))return fail('An earlier upload row already targets this record');
      if(sku&&fold(target.sku_code)!==code&&(byCode.get(code)??[]).some(p=>p.id!==target!.id))return fail('New SKU code is already used by another record');
      seenIds.add(target.id);
      const fields={...row.fields};if(fields.sku_code===target.sku_code)delete fields.sku_code;
      if(!Object.keys(fields).length)return fail('No product information supplied for update');
      return {...base,sku:sku||target.sku_code,name:name||target.product_name,action:'update',save:{id:target.id,expected_updated_at:target.updated_at,fields}};
    }
    if(!name)return fail('New products require a product name');
    if(typeof row.fields.is_active!=='boolean')return fail('New products require Active or Inactive status');
    if(seenNew.has(code))return fail('Duplicate new SKU code in the file');
    seenNew.add(code);
    return {...base,action:'create',save:{id:null,expected_updated_at:null,fields:row.fields}};
  })
}
export const templateHeaders=['record_id',...editableFields];
