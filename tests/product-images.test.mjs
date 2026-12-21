import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseImageSource,parsePublicDriveFolder,productThumb,imageThumbnail,imageOriginal,cleanImageList} from '../lib/product-images.ts';
const id='ABCDEFGHIJKLMNOPQRSTUV123456';
const id2='anotherImageIdABCDEF987654321';
const folder='folderIdABCDEFGHIJKLMN123456';
test('recognizes Drive folders, files, resource keys and generic HTTPS images',()=>{
 assert.equal(parseImageSource('https://drive.google.com/drive/u/0/folders/'+folder).kind,'folder');
 assert.equal(parseImageSource('https://drive.google.com/file/d/'+id+'/view?resourcekey=key-a').resourceKey,'key-a');
 assert.equal(parseImageSource('https://img.example.com/photo.png').kind,'direct');
 assert.equal(parseImageSource('javascript:alert(1)').kind,'missing');
 assert.equal(parseImageSource('https://user:pass@drive.google.com/file/d/'+id).kind,'missing');
});
test('public folder parser picks actual image files and prioritizes hero shots',()=>{
 const html='<a href="https://drive.google.com/file/d/'+id2+'/view"><img alt="Image">2. Back.png</a>'+
 '<a href="https://drive.google.com/file/d/'+id+'/view?resourcekey=foo&amp;usp=drive"><img alt="Image">1. Hero.png</a>'+
 '<a href="https://drive.google.com/file/d/documentIdABCDEFGHIJK123/view"><img alt="PDF">specification.pdf</a>';
 const results=parsePublicDriveFolder(html);
 assert.equal(results.length,2);
 assert.equal(results[0].id,id);
 assert.equal(results[0].resource_key,'foo');
 assert.equal(results[1].id,id2);
});
test('creates thumbnails from actual file rather than folder ID',()=>{
 const image={id,name:'Hero.jpg',resource_key:'key-a'};
 const url=new URL(productThumb('https://drive.google.com/drive/folders/'+folder,image));
 assert.equal(url.searchParams.get('id'),id);
 assert.equal(url.searchParams.get('sz'),'w180');
 assert.equal(url.searchParams.get('resourcekey'),'key-a');
 assert.equal(productThumb('https://drive.google.com/drive/folders/'+folder,null),'');
 assert.equal(new URL(imageOriginal(image)).pathname,'/file/d/'+id+'/view');
 assert.equal(new URL(imageThumbnail(image,800)).searchParams.get('sz'),'w800');
});
test('malformed image references are rejected',()=>{
 assert.deepEqual(cleanImageList([null,{id:'evil/path',name:'Image'}, {id,name:42}]),[]);
 assert.equal(imageThumbnail({id:'evil/path',name:'Image'}),'');
});
