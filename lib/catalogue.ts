export type Status='all'|'active'|'inactive';
export type ProductSummary={id:string;sku_code:string;product_name:string;brand:string|null;category:string|null;pack_size:string|null;mrp:number|null;is_active:boolean};
export type Product=ProductSummary&{source_sheet:string;source_row:number;dms_name:string|null;business_group:string|null;subcategory:string|null;variant:string|null;product_type:string|null;pack_descriptor:string|null;shelf_life:string|null;description:string|null;highlights:string|null;image_url:string|null;updated_at:string};
export type SearchResponse={counts:Record<Status,number>;total:number;items:ProductSummary[]};
export const emptySearch:SearchResponse={counts:{all:0,active:0,inactive:0},total:0,items:[]};
const aliases:Record<string,string>={'শ্যাম্পু':'shampoo','সাবান':'soap','টুথপেস্ট':'toothpaste','ডাভ':'dove','লাক্স':'lux','লাইফবয়':'lifebuoy','লাইফবয়':'lifebuoy','সানসিল্ক':'sunsilk','ভ্যাসলিন':'vaseline','হরলিক্স':'horlicks','shampu':'shampoo','sabaan':'soap','shaban':'soap'};
export function normaliseQuery(value:string){return value.normalize('NFC').trim().toLowerCase().split(/\s+/).map(word=>aliases[word]||word).join(' ').slice(0,200)}
export function price(value:number|null){return value==null?'Not recorded':new Intl.NumberFormat('en-BD',{style:'currency',currency:'BDT',currencyDisplay:'narrowSymbol',maximumFractionDigits:2,minimumFractionDigits:0}).format(value)}
export function safeImageUrl(value:string|null){if(!value)return null;try{const url=new URL(value);return url.protocol==='https:'&&['drive.google.com','docs.google.com'].includes(url.hostname)?url.toString():null}catch{return null}}
export const columns='id,sku_code,product_name,brand,category,pack_size,mrp,is_active,source_sheet,source_row,dms_name,business_group,subcategory,variant,product_type,pack_descriptor,shelf_life,description,highlights,image_url,updated_at';
