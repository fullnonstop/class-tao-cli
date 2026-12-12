"""Export teacher Base JSON snapshot. Never include student fields in catalog."""
import argparse, json, pathlib, re
from datetime import datetime
parser=argparse.ArgumentParser()
parser.add_argument("snapshot",type=pathlib.Path)
parser.add_argument("revision",type=int)
parser.add_argument("--private-packs",type=pathlib.Path)
parser.add_argument("--out",default="data/catalog.json",type=pathlib.Path)
args=parser.parse_args()
ids=json.loads(pathlib.Path(__file__).with_name("ids.json").read_text())
rows=json.loads(args.snapshot.read_text())
fields=['第一轮申请截止','首轮另交材料截止','第二轮申请截止','次轮另交材料截止','第三轮申请截止','第四轮申请截止']
rules=json.loads(pathlib.Path('data/rules.json').read_text())
schools=[]
packs={}
for r in rows.values():
    name=r['学校名称']
    key=ids[name]
    dates=[(k,r[k]) for k in fields if r[k]]
    events=[]
    for k,stamp in dates:
        dt=datetime.fromisoformat(stamp)
        date=dt.date().isoformat() if stamp[11:16]=='00:00' else dt.isoformat(timespec='minutes')
        title=rules.get(key,{}).get('titles',{}).get(str(fields.index(k)+1), k.removesuffix('截止') if len(dates)>1 else '申请')
        events.append(dict(id=str(fields.index(k)+1),date=date,title=title))
    url=re.fullmatch(r'\[.*?\]\((https://.+)\)',r['Admission链接']).group(1)
    spec=rules.get(key,{}).get('spec')
    schools.append(dict(spec=spec,id=key,name=name,university=r['院校全称'],program=r['专业名'],region=r['地区'],degree=r['学历'],url=url,events=events,notes=r['日期说明'],details=r['申请细则'],portfolio=r['作品集规格'] or [],language=r['语言速查'] or [],fees=r['费用速查'] or []))
    for student in r['选校人'] or []:packs.setdefault(student,[]).append(key)
assert len(set(x['id'] for x in schools))==len(schools)
catalog=dict(schema=1,season='2027-fall',revision=args.revision,schools=schools)
content=json.dumps(catalog,ensure_ascii=False,indent=2)
assert not any(n+'·' in content or '"'+n+'"' in content for n in packs)
assert not re.search(r'feishu.cn|larkoffice.com|/Users/',content)
args.out.write_text(content)
if args.private_packs:
    p=args.private_packs.resolve()
    assert pathlib.Path.cwd() not in [p,*p.parents]
    p.mkdir(mode=0o700,parents=True,exist_ok=True)
    for n,items in packs.items():
        assert re.fullmatch(r'[\w -]+',n)
        (p/(n+'.json')).write_text(json.dumps(dict(season=catalog['season'],base_revision=args.revision,program_ids=items),indent=2))
print(len(schools),'programs',sum(map(len,packs.values())),'selections')
