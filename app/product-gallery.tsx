'use client';
import {useEffect,useRef,useState} from 'react';
import {supabase} from '../lib/supabase';
import {cleanImageList,imageOriginal,imageThumbnail,parseImageSource,productThumb,type DriveImage} from '../lib/product-images';
type Visual={src:string;large:string;thumb:string;original:string;name:string};
const toVisual=(f:DriveImage):Visual=>({src:imageThumbnail(f,800),large:imageThumbnail(f,1600),thumb:imageThumbnail(f,180),original:imageOriginal(f),name:f.name});
function PictureIcon(){return <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="m21 15-5-5-4 5-2-2-7 7"/></svg>}
function ImageFrame({src,alt,small=false,lazy=false}:{src:string;alt:string;small?:boolean;lazy?:boolean}){
  const [error,setError]=useState(false);
  useEffect(()=>setError(false),[src]);
  if(!src||error)return <div className={'image-unavailable '+(small?'small':'')}><PictureIcon/>{!small&&<span>Image preview unavailable</span>}</div>;
  return <img src={src} alt={alt} loading={lazy?'lazy':'eager'} decoding="async" referrerPolicy="no-referrer" onError={()=>setError(true)}/>
}
// A newly created or edited folder may not be present in the precomputed cache yet.
const pendingFolderPreviews=new Map<string,Promise<DriveImage|null>>();
function getFolderPreview(id:string){
  let request=pendingFolderPreviews.get(id);
  if(!request){
    request=fetch('/api/catalogue-images?folder='+encodeURIComponent(id)).then(r=>r.ok?r.json():null)
      .then(data=>cleanImageList(data?.images)[0]??null).catch(()=>null);
    pendingFolderPreviews.set(id,request);
    // Avoid permanently retaining a failed or stale response.
    setTimeout(()=>pendingFolderPreviews.delete(id),300000);
  }
  return request;
}
export function ProductThumbnail({source,preview,imageStatus}:{source?:string|null;preview?:DriveImage|null;imageStatus?:string|null}){
  const [fallback,setFallback]=useState<{id:string;image:DriveImage}|null>(null);
  const parsed=parseImageSource(source);
  const folderId=parsed.kind==='folder'?parsed.id:null;
  useEffect(()=>{
    if(!folderId||preview||imageStatus)return;
    let current=true;
    getFolderPreview(folderId).then(image=>{if(current&&image)setFallback({id:folderId,image})});
    return()=>{current=false};
  },[folderId,preview,imageStatus]);
  const src=productThumb(source,preview??(fallback?.id===folderId?fallback?.image:null));
  return <div className="product-thumbnail" aria-hidden="true"><ImageFrame src={src} alt="" small lazy/></div>
}
export function ProductGallery({sourceUrl,productName}:{sourceUrl:string|null;productName:string}){
  const [pictures,setPictures]=useState<Visual[]>([]),[loading,setLoading]=useState(false),[selected,setSelected]=useState(0),[zoom,setZoom]=useState(false),[status,setStatus]=useState(''),[retry,setRetry]=useState(0);
  const closeRef=useRef<HTMLButtonElement>(null);const zoomTrigger=useRef<HTMLButtonElement>(null);
  useEffect(()=>{
    let current=true;const controller=new AbortController();const source=parseImageSource(sourceUrl);
    setSelected(0);setPictures([]);setStatus('');setZoom(false);
    if(source.kind==='missing'){setLoading(false);setStatus('missing');return}
    if(source.kind==='direct'){setLoading(false);setPictures([{src:source.url,large:source.url,thumb:source.url,original:source.url,name:'Product image'}]);return}
    if(source.kind==='file'){setLoading(false);setPictures([toVisual({id:source.id,name:'Product image',resource_key:source.resourceKey})]);return}
    setLoading(true);
    (async()=>{
      try{
        if(supabase&&retry===0){
          const {data}=await supabase.from('catalogue_drive_image_cache').select('images,status').eq('folder_id',source.id).maybeSingle();
          if(!current)return;
          const known=cleanImageList(data?.images);
          if(known.length){setPictures(known.map(toVisual));setStatus('resolved');return}
          if(data?.status&&data.status!=='resolved'){setStatus(data.status);return}
        }
        const response=await fetch('/api/catalogue-images?folder='+encodeURIComponent(source.id),{signal:controller.signal});
        const result=await response.json();if(!current)return;
        setPictures(cleanImageList(result.images).map(toVisual));setStatus(result.status??'unavailable');
      }catch{if(current)setStatus('unavailable')}finally{if(current)setLoading(false)}
    })();
    return()=>{current=false;controller.abort()};
  },[sourceUrl,retry]);
  useEffect(()=>{
    if(!zoom)return;closeRef.current?.focus();
    const handler=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){setZoom(false);zoomTrigger.current?.focus()}
      if(e.key==='ArrowRight')setSelected(i=>(i+1)%pictures.length);
      if(e.key==='ArrowLeft')setSelected(i=>(i+pictures.length-1)%pictures.length);
    };window.addEventListener('keydown',handler);return()=>window.removeEventListener('keydown',handler);
  },[zoom,pictures.length]);
  const source=parseImageSource(sourceUrl),picture=pictures[selected],multiple=pictures.length>1;
  const navigate=(delta:number)=>setSelected(i=>(i+delta+pictures.length)%pictures.length);
  function close(){setZoom(false);zoomTrigger.current?.focus()}
  return <section className="product-gallery" aria-label="Product images">
    <div className="gallery-heading"><h3>Product images</h3>{pictures.length>0&&<span>{selected+1} / {pictures.length}</span>}</div>
    {loading?<div className="gallery-empty"><div className="spinner"/>Loading product images…</div>:picture?<><div className="gallery-main">
      <button type="button" ref={zoomTrigger} className="gallery-zoom-target" onClick={()=>setZoom(true)} aria-label="Enlarge product image"><ImageFrame src={picture.src} alt={productName+' — '+picture.name}/><span className="zoom-label">Enlarge ↗</span></button>
      {multiple&&<><button className="gallery-nav previous" type="button" aria-label="Previous image" onClick={()=>navigate(-1)}>‹</button><button className="gallery-nav next" type="button" aria-label="Next image" onClick={()=>navigate(1)}>›</button></>}
    </div>{multiple&&<div className="gallery-thumbnails">{pictures.map((p,i)=><button key={p.src} type="button" className={i===selected?'selected':''} aria-label={'View image '+(i+1)} aria-pressed={i===selected} onClick={()=>setSelected(i)}><ImageFrame src={p.thumb} alt="" small lazy/></button>)}</div>}
    <div className="gallery-caption"><span title={picture.name}>{picture.name}</span><a href={picture.original} target="_blank" rel="noopener noreferrer">Open original image ↗</a></div></>:<div className="gallery-empty"><PictureIcon/><span>{status==='missing'?'No product image recorded':'The source did not provide a visible image preview'}</span>{source.kind==='folder'&&<button type="button" className="secondary" onClick={()=>setRetry(x=>x+1)}>Retry preview</button>}</div>}
    {source.kind==='folder'&&<a className="gallery-source" href={source.url} target="_blank" rel="noopener noreferrer">Open source Drive folder ↗</a>}
    {zoom&&picture&&<div className="image-lightbox" role="dialog" aria-modal="true" aria-label="Enlarged product image" onClick={close}><div className="lightbox-panel" onClick={e=>e.stopPropagation()}><div className="lightbox-header"><span>{productName} · {selected+1} / {pictures.length}</span><button type="button" ref={closeRef} onClick={close} aria-label="Close image">×</button></div><div className="lightbox-image"><ImageFrame src={picture.large} alt={productName+' — '+picture.name}/>{multiple&&<><button className="gallery-nav previous" type="button" aria-label="Previous image" onClick={()=>navigate(-1)}>‹</button><button className="gallery-nav next" type="button" aria-label="Next image" onClick={()=>navigate(1)}>›</button></>}</div><a href={picture.original} target="_blank" rel="noopener noreferrer">Open original image ↗</a></div></div>}
  </section>
}
