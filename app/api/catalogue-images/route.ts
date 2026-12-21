import { NextRequest, NextResponse } from 'next/server';
import {supabase} from '../../../lib/supabase';
import {folderListingUrl,parseImageSource,parsePublicDriveFolder,validDriveId} from '../../../lib/product-images';
export const runtime='nodejs';
export async function GET(request:NextRequest){
  const id=request.nextUrl.searchParams.get('folder');
  if(!validDriveId(id))return NextResponse.json({status:'invalid',images:[]},{status:400});
  if(!supabase)return NextResponse.json({status:'unavailable',images:[]},{status:503});
  // Limit requests to folders actually registered in this catalogue. No arbitrary URL proxy.
  const {data,error}=await supabase.from('catalogue_products').select('image_url')
    .or('image_url.like.https://drive.google.com/drive/folders/'+id+'%,image_url.like.https://drive.google.com/drive/u/%/folders/'+id+'%').limit(30);
  if(error)return NextResponse.json({status:'unavailable',images:[]},{status:503});
  const source=(data??[]).map(p=>parseImageSource(p.image_url)).find(p=>p.kind==='folder'&&p.id===id);
  if(!source||source.kind!=='folder')return NextResponse.json({status:'not_registered',images:[]},{status:404});
  try{
    const res=await fetch(folderListingUrl(id,source.resourceKey),{redirect:'follow',signal:AbortSignal.timeout(10000),next:{revalidate:3600},headers:{'User-Agent':'Mozilla/5.0 (compatible; ProductCatalogueImageResolver/1.0)'}});
    if(!res.ok||new URL(res.url).hostname!=='drive.google.com')return NextResponse.json({status:'access_required',images:[]});
    const length=Number(res.headers.get('content-length')||0);
    if(length>2_000_000)return NextResponse.json({status:'unavailable',images:[]});
    const html=await res.text();
    if(html.length>2_000_000)return NextResponse.json({status:'unavailable',images:[]});
    const images=parsePublicDriveFolder(html);
    return NextResponse.json({status:images.length?'resolved':'no_images',images},{headers:{'Cache-Control':'public, max-age=60, s-maxage=3600, stale-while-revalidate=3600'}});
  }catch{return NextResponse.json({status:'unavailable',images:[]})}
}
