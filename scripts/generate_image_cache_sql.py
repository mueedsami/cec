"""Convert public Drive resolver JSONL output to upsert SQL (run in Supabase SQL editor)."""
import argparse, json, pathlib, re
p=argparse.ArgumentParser()
p.add_argument('input')
p.add_argument('--out',required=True)
args=p.parse_args()
rows=[]
for line in pathlib.Path(args.input).read_text(encoding='utf-8').splitlines():
    row=json.loads(line)
    if not re.fullmatch(r'[A-Za-z0-9_-]{10,200}',row.get('folder_id','')):continue
    rows.append({key:row[key] for key in ('folder_id','images','status')})
statements=[]
for i in range(0,len(rows),90):
    payload=json.dumps(rows[i:i+90],ensure_ascii=False)
    delimiter='$catalogue_images$'
    while delimiter in payload:delimiter=delimiter[:-1]+'_x$'
    statements.append("insert into public.catalogue_drive_image_cache(folder_id,images,status) "
        "select folder_id,images,status from jsonb_to_recordset("+delimiter+payload+delimiter+
        "::jsonb) as x(folder_id text,images jsonb,status text) on conflict(folder_id) "
        "do update set images=excluded.images,status=excluded.status,resolved_at=now();")
pathlib.Path(args.out).write_text('\n'.join(statements)+'\n',encoding='utf-8')
