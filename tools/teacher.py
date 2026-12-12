"""Preview changes from a teacher's personal Base, then explicitly release locally."""
import argparse, json, os, pathlib, subprocess, tempfile, time
from pathlib import Path
parser=argparse.ArgumentParser()
parser.add_argument('--base', required=True)
parser.add_argument('--table', required=True)
parser.add_argument('--profile',default='personal')
parser.add_argument('--write',action='store_true')
parser.add_argument('--private-packs',type=Path)
args=parser.parse_args()
os.umask(0o077)
cmd=['lark-cli','--profile',args.profile,'base','+record-list','--as','user','--base-token',args.base,'--table-id',args.table,'--limit','200','--format','json']
result=json.loads(subprocess.check_output(cmd))['data']
if result['has_more']:raise SystemExit('记录未读完，已停止')
rows={key:dict(zip(result['fields'],line)) for key,line in zip(result['record_id_list'],result['data'])}
path=Path('data/catalog.json')
old=json.loads(path.read_text())
with tempfile.TemporaryDirectory() as folder:
    snap=Path(folder)/'snapshot.json'
    snap.write_text(json.dumps(rows))
    out=Path(folder)/'preview.json'
    revision=max(old['revision']+1,int(time.strftime('%Y%m%d%H%M%S')))
    cmd=['python3','tools/catalog.py',str(snap),str(revision),'--out',str(out)]
    subprocess.run(cmd,check=True)
    new=json.loads(out.read_text())
    index={r['id']:r for r in old['schools']}
    if set(index)-{x['id'] for x in new['schools']}:raise SystemExit('有项目消失，请核对表格')
    changed=False
    for x in new['schools']:
        prev=index.get(x['id'],{})
        diff=[k for k,v in x.items() if v!=prev.get(k)]
        if not diff:continue
        changed=True
        print(x['name'],', '.join(diff))
        if 'events' in diff:print(prev.get('events'),'→',x['events'])
    if not changed:print('院校内容没有变化')
    if args.write:
        if changed:
            temp=path.with_suffix('.tmp')
            temp.write_bytes(out.read_bytes())
            temp.replace(path)
        if args.private_packs:
            cmd[3]=str(new['revision'] if changed else old['revision'])
            subprocess.run(cmd+['--private-packs',str(args.private_packs)],check=True)
    else:print('预览结束，未写入')
