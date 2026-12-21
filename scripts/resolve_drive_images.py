"""Resolve publicly shared Google Drive folder links into image references.

No Google credentials are sent. Private/inaccessible folders are not bypassed.
Input JSON: [{"source_url": "https://drive.google.com/drive/folders/...", "active": true}].
Output JSONL is safe to re-run and contains only file IDs, names, and public resource keys.
Google's embedded folder HTML is not a stable official API; unresolved rows remain visible in the app.
"""
import argparse, concurrent.futures, html, json, pathlib, re, time, urllib.error, urllib.parse, urllib.request
from html.parser import HTMLParser

DRIVE_ID=re.compile(r'^[A-Za-z0-9_-]{10,200}$')
FILE_PATH=re.compile(r'^/file/d/([A-Za-z0-9_-]{10,200})(?:/|$)')
FOLDER_PATH=re.compile(r'^/drive/(?:u/\d+/)?folders/([A-Za-z0-9_-]{10,200})(?:/|$)')
EXT=re.compile(r'\.(jpe?g|png|webp|gif|bmp|tiff?|heic|avif)$',re.I)
class FolderParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True);self.current=None;self.images=[]
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if tag=='a':
            u=urllib.parse.urlparse(a.get('href',''));m=FILE_PATH.match(u.path)
            if u.scheme=='https' and u.hostname=='drive.google.com' and m:
                key=urllib.parse.parse_qs(u.query).get('resourcekey',[''])[0]
                self.current={'id':m.group(1),'name_parts':[],'is_image':False,'resource_key':key}
        if tag=='img' and self.current and 'image' in a.get('alt','').lower():
            self.current['is_image']=True
    def handle_data(self,data):
        if self.current and data.strip():self.current['name_parts'].append(data.strip())
    def handle_endtag(self,tag):
        if tag=='a' and self.current:
            a=self.current;self.current=None;name=' '.join(a['name_parts']).strip()
            if a['is_image'] or EXT.search(name):
                f={'id':a['id'],'name':name or 'Product image'}
                if a['resource_key']:f['resource_key']=a['resource_key']
                self.images.append(f)
def order_key(f):
    name=f['name'].lower();stem=re.sub(r'\.[^.]+$','',name).strip()
    primary=0 if re.search(r'\b(hero|front|main|primary|cover)\b',stem) and not re.search(r'\b(back|side)\b',stem) else 1 if re.fullmatch(r'0*1',stem) else 2
    return (primary,[int(x) if x.isdigit() else x for x in re.split(r'(\d+)',stem)],f['id'])
def resolve(row):
    url=row['source_url'];u=urllib.parse.urlparse(url);m=FOLDER_PATH.match(u.path)
    if u.scheme!='https' or u.hostname!='drive.google.com' or not m:
        return {'folder_id':'','status':'invalid','images':[],'source_url':url}
    folder=m.group(1);q={'id':folder};key=urllib.parse.parse_qs(u.query).get('resourcekey',[''])[0]
    if key:q['resourcekey']=key
    endpoint='https://drive.google.com/embeddedfolderview?'+urllib.parse.urlencode(q)
    result={'folder_id':folder,'status':'unavailable','images':[],'source_url':url}
    for attempt in range(2):
        try:
            request=urllib.request.Request(endpoint,headers={'User-Agent':'Mozilla/5.0 (compatible; ProductCatalogueImageResolver/1.0)'})
            with urllib.request.urlopen(request,timeout=12) as r:
                if r.geturl().split('/')[2] not in ('drive.google.com','drive.googleusercontent.com'):
                    result['status']='access_required';return result
                content=r.read(2_000_000).decode('utf-8','replace')
            parser=FolderParser();parser.feed(content)
            unique={f['id']:f for f in parser.images}
            # Natural order, hero/front images first. Do not invent images.
            result['images']=sorted(unique.values(),key=order_key)[:30]
            result['status']='resolved' if result['images'] else 'no_images'
            return result
        except urllib.error.HTTPError as e:
            if e.code in (401,403,404):result['status']='access_required_or_missing';return result
            if e.code==429:result['status']='rate_limited';time.sleep(4*(attempt+1))
            else:result['status']='http_'+str(e.code);time.sleep(1)
        except Exception as e:
            result['status']='unavailable';time.sleep(1)
    return result
def main():
    p=argparse.ArgumentParser();p.add_argument('input');p.add_argument('--out',required=True);p.add_argument('--workers',type=int,default=8);p.add_argument('--active-only',action='store_true');a=p.parse_args()
    rows=json.loads(pathlib.Path(a.input).read_text());rows=[r for r in rows if not a.active_only or r.get('active')]
    rows.sort(key=lambda r:not r.get('active',False))
    out=pathlib.Path(a.out);seen=set()
    if out.exists():
        for l in out.read_text().splitlines():
            try:seen.add(json.loads(l)['folder_id'])
            except (ValueError,KeyError):pass
    rows=[r for r in rows if (FOLDER_PATH.match(urllib.parse.urlparse(r['source_url']).path) and FOLDER_PATH.match(urllib.parse.urlparse(r['source_url']).path).group(1) not in seen)]
    with out.open('a',encoding='utf-8') as f,concurrent.futures.ThreadPoolExecutor(max_workers=min(10,max(1,a.workers))) as pool:
        total=len(rows);good=0
        for i,result in enumerate(pool.map(resolve,rows),1):
            f.write(json.dumps(result,ensure_ascii=False)+'\n');f.flush();good+=result['status']=='resolved'
            if i%25==0 or i==total:print(f'{i}/{total} resolved attempts, {good} usable image folders',flush=True)
if __name__=='__main__':main()
