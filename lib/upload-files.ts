import Papa from 'papaparse';
import type { Row } from 'write-excel-file/browser';
import { extractRows, normalize, templateHeaders, workbookSheets, type UploadRow, type Field } from './product-import';
export async function readUpload(file:File):Promise<UploadRow[]>{
  if(file.size>10*1024*1024)throw Error('File exceeds the 10 MB limit');
  let rows:UploadRow[]=[];
  if(file.name.toLowerCase().endsWith('.csv')){
    const result=Papa.parse<string[]>(await file.text(),{skipEmptyLines:false});
    if(result.errors.length)throw Error('Invalid CSV: '+result.errors[0].message);
    rows=extractRows('CSV',result.data.map((cells,i)=>({row:i+1,cells})));
  }else if(file.name.toLowerCase().endsWith('.xlsx')){
    const {default:readExcelFile}=await import('read-excel-file/browser');
    const sheets=await readExcelFile(file,{worker:false});
    const hasMaster=sheets.some(s=>workbookSheets.includes(s.sheet));
    for(const s of sheets){
      if(s.sheet==='Previous Master SKU Tracker'||(hasMaster&&!workbookSheets.includes(s.sheet)))continue;
      rows.push(...extractRows(s.sheet,s.data.map((cells,i)=>({row:i+1,cells}))));
    }
  }else throw Error('Select an .xlsx or .csv file');
  if(!rows.length)throw Error('No product rows or valid column headers found');
  if(rows.length>3000)throw Error('Import at most 3,000 product rows at a time');
  return rows;
}
function download(name:string,blob:Blob){const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}
export function downloadCsvTemplate(){download('UBL_Product_Import_Template.csv',new Blob(['\ufeff'+Papa.unparse([templateHeaders])+'\r\n'],{type:'text/csv;charset=utf-8'}))}
export async function downloadXlsx(records:Record<string,unknown>[]=[],filename='UBL_Product_Import_Template.xlsx'){
  const {default:writeExcelFile}=await import('write-excel-file/browser');
  const header:Row=templateHeaders.map(h=>({value:h,type:String,fontWeight:'bold',color:'#FFFFFF',backgroundColor:'#173C75'}));
  const data:Row[]=[header,...records.map(p=>templateHeaders.map(h=>h==='record_id'?normalize(p.id):h==='is_active'?(p.is_active?'Active':'Inactive'):h==='mrp'?(p.mrp==null?null:Number(p.mrp)):normalize(p[h as Field])))];
  const blob=await writeExcelFile(data,{sheet:'Products',stickyRowsCount:1,columns:templateHeaders.map(h=>({width:h==='description'||h==='highlights'?60:h==='product_name'?38:24}))},{worker:false}).toBlob();
  download(filename,blob);
}
