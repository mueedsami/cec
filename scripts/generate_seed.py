"""Generate an idempotent initial-catalogue seed from the supplied eCom tracker.
Requires openpyxl. Usage: python scripts/generate_seed.py path.xlsx --out supabase/seed.sql
This uses source sheet + row as snapshot identity, not a unique product code.
Do NOT use a rearranged workbook as an incremental update without reconciling source identities.
"""
import argparse, json, re, pathlib, decimal, collections
import openpyxl

parser=argparse.ArgumentParser()
parser.add_argument('workbook',type=pathlib.Path)
parser.add_argument('--out',type=pathlib.Path,default=pathlib.Path('supabase/seed.sql'))
parser.add_argument('--batch-dir',type=pathlib.Path)
args=parser.parse_args()
workbook=openpyxl.load_workbook(args.workbook,read_only=True,data_only=True)
sheets=['Master SKU Tracker','Unilever Pureit','ARTISAN & ARC INTERNATIONAL','Bundle & CPP']
def clean(v):
    if v is None:return ''
    if isinstance(v,float) and v.is_integer():return str(int(v))
    return str(v).strip()
def price(v):
    try:
        n=decimal.Decimal(v.replace(',',''))
        return str(n.quantize(decimal.Decimal('.01'))) if n.is_finite() and n>=0 else None
    except decimal.InvalidOperation:return None
rows=[]
for sheet in sheets:
    if sheet not in workbook.sheetnames: raise ValueError('Missing sheet '+sheet)
    header_row=2 if sheet=='Master SKU Tracker' else 1
    iterator=workbook[sheet].values
    for _ in range(header_row): header=next(iterator)
    for row_number,row in enumerate(iterator,header_row+1):
        if not row or not re.fullmatch(r'\d+',clean(row[0])): continue
        d={str(k).strip():clean(v) for k,v in zip(header,row) if k is not None}
        status=d.get('Status','').lower()
        if status not in ('active','inactive'): raise ValueError(f'Unexpected product status: {sheet}:{row_number} {status!r}')
        name=d.get('Sku Updated Perfect Name','')
        if not name: raise ValueError(f'Missing product name at {sheet}:{row_number}')
        rows.append(dict(id=f'{sheet}:{row_number}',source_sheet=sheet,source_row=row_number,sku_code=d['UBL Code'],product_name=name,dms_name=d.get('SKU Name(DMS)') or None,brand=d.get('Brand','').upper() or None,business_group=d.get('BUSINESS GROUP','').upper() or None,category=d.get('UBL CAT','').upper() or None,subcategory=d.get('Sub Category') or None,variant=d.get('VARIANT') or None,is_active=status=='active',product_type=d.get('Type') or None,pack_size=' '.join(filter(None,[d.get('WEIGHT'),d.get('TYPE OF WEIGHT')])) or None,pack_descriptor=d.get('Packsize') or None,mrp=price(d.get('MRP','')),shelf_life=d.get('Products shelflife',d.get('Products shelf life')) or None,description=d.get('Description') or None,highlights=d.get('Highlights') or None,image_url=d.get('Updated Hero Image') or None))
assert rows
fields=list(rows[0]); types={'source_row':'integer','is_active':'boolean','mrp':'numeric'}
defs=', '.join(f'{k} {types.get(k,"text")}' for k in fields)
cols=', '.join(fields)
update=', '.join(f'{k}=excluded.{k}' for k in fields if k!='id')
def sql(batch):
    payload=json.dumps(batch,ensure_ascii=False,separators=(',',':'))
    delimiter='$catalogue_seed$'
    if delimiter in payload: raise ValueError('Reserved SQL delimiter found')
    return f'insert into public.catalogue_products ({cols})\nselect {cols}\nfrom jsonb_to_recordset({delimiter}{payload}{delimiter}::jsonb) as x({defs})\non conflict (id) do update set {update}, updated_at=now();\n'
batches=[sql(rows[i:i+40]) for i in range(0,len(rows),40)]
args.out.parent.mkdir(parents=True,exist_ok=True)
args.out.write_text('begin;\n'+'\n'.join(batches)+'\ncommit;\n',encoding='utf-8')
if args.batch_dir:
    args.batch_dir.mkdir(parents=True,exist_ok=True)
    for i,b in enumerate(batches): (args.batch_dir/f'{i:03}.sql').write_text(b,encoding='utf-8')
print(f'Records: {len(rows)} | Active: {sum(r["is_active"] for r in rows)} | Inactive: {sum(not r["is_active"] for r in rows)}')
print(dict(collections.Counter(r['source_sheet'] for r in rows)))
print(f'Batches: {len(batches)} | Maximum bytes: {max(len(b.encode()) for b in batches)}')
