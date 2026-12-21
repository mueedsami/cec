export type DriveImage={id:string;name:string;resource_key?:string};
export type ImageSource={kind:'folder'|'file';id:string;resourceKey?:string;url:string}|{kind:'direct';url:string}|{kind:'missing'};
const idPattern=/^[A-Za-z0-9_-]{10,200}$/;
export function validDriveId(id:unknown):id is string{return typeof id==='string'&&idPattern.test(id)}
export function parseImageSource(value:string|null|undefined):ImageSource{
  if(!value)return {kind:'missing'};
  try{
    const u=new URL(value);
    if(u.protocol!=='https:'||u.username||u.password)return {kind:'missing'};
    if(u.hostname==='drive.google.com'){
      const folder=u.pathname.match(/^\/drive\/(?:u\/\d+\/)?folders\/([A-Za-z0-9_-]+)(?:\/|$)/);
      const file=u.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]+)(?:\/|$)/);
      const id=folder?.[1]??file?.[1]??(['open','uc','thumbnail'].includes(u.pathname.slice(1))?u.searchParams.get('id'):null);
      const resourceKey=u.searchParams.get('resourcekey')??undefined;
      if(validDriveId(id))return {kind:folder?'folder':'file',id,resourceKey,url:u.href};
      return {kind:'missing'};
    }
    return {kind:'direct',url:u.href};
  }catch{return {kind:'missing'}}
}
export function imageThumbnail(file:DriveImage,width=800){
  if(!validDriveId(file.id))return '';
  const u=new URL('https://drive.google.com/thumbnail');
  u.searchParams.set('id',file.id);u.searchParams.set('sz','w'+Math.max(80,Math.min(1600,width)));
  if(file.resource_key)u.searchParams.set('resourcekey',file.resource_key);
  return u.href;
}
export function imageOriginal(file:DriveImage){
  if(!validDriveId(file.id))return '';
  const u=new URL('https://drive.google.com/file/d/'+file.id+'/view');
  if(file.resource_key)u.searchParams.set('resourcekey',file.resource_key);
  return u.href;
}
export function folderListingUrl(id:string,resourceKey?:string){
  if(!validDriveId(id))throw Error('Invalid Drive folder ID');
  const u=new URL('https://drive.google.com/embeddedfolderview');u.searchParams.set('id',id);if(resourceKey)u.searchParams.set('resourcekey',resourceKey);
  return u.href;
}
export function isDriveImage(value:unknown):value is DriveImage{
  if(typeof value!=='object'||!value)return false;
  const v=value as Partial<DriveImage>;return validDriveId(v.id)&&typeof v.name==='string'&&(!v.resource_key||typeof v.resource_key==='string');
}
export function cleanImageList(value:unknown):DriveImage[]{
  if(!Array.isArray(value))return [];
  return value.filter(isDriveImage).slice(0,30);
}
function decode(s:string){
  return s.replace(/&(?:amp|quot|apos|lt|gt|nbsp|#\d+|#x[0-9a-f]+);/gi,x=>{
    const v=x.slice(1,-1);const named:Record<string,string>={amp:'&',quot:'"',apos:"'",lt:'<',gt:'>',nbsp:' '};
    if(v.startsWith('#')){const n=v[1].toLowerCase()==='x'?parseInt(v.slice(2),16):parseInt(v.slice(1),10);return Number.isInteger(n)&&n>=0&&n<=0x10ffff?String.fromCodePoint(n):''}
    return named[v.toLowerCase()]??x
  });
}
function primaryRank(name:string){const s=name.toLowerCase().replace(/\.[^.]+$/,'').trim();return /\b(hero|front|main|primary|cover)\b/.test(s)&&!/\b(back|side)\b/.test(s)?0:/^0*1$/.test(s)?1:2}
// Public folder HTML fallback; only actual image entries and actual Drive file IDs are accepted.
export function parsePublicDriveFolder(html:string):DriveImage[]{
  const images=new Map<string,DriveImage>();
  for(const link of html.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)){
    const source=parseImageSource(decode(link[1]));
    if(source.kind!=='file')continue;
    const inner=link[2];const name=decode(inner.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim());
    const imageType=/<img\b[^>]*alt="[^"]*\bImage\b[^"]*"/i.test(inner);
    if(!imageType&&!/\.(jpe?g|png|webp|gif|bmp|tiff?|heic|avif)$/i.test(name))continue;
    images.set(source.id,{id:source.id,name:name||'Product image',resource_key:source.resourceKey});
  }
  return [...images.values()].sort((a,b)=>primaryRank(a.name)-primaryRank(b.name)||a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'})).slice(0,30)
}
export function productThumb(sourceUrl:string|null|undefined,preview?:DriveImage|null){
  const source=parseImageSource(sourceUrl);
  if(source.kind==='file')return imageThumbnail({id:source.id,name:'Product image',resource_key:source.resourceKey},180);
  if(source.kind==='folder'&&isDriveImage(preview))return imageThumbnail(preview,180);
  if(source.kind==='direct')return source.url;
  return '';
}
