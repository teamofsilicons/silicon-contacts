import subprocess,json,http.client,zipfile,sys
from pathlib import Path
name=sys.argv[1];out=Path(sys.argv[2]);out.mkdir(parents=True,exist_ok=True)
artifacts=json.loads(subprocess.check_output(['gh','api','repos/teamofsilicons/silicon-contacts/actions/runs/42819664980/artifacts'],text=True))['artifacts']
a=next(a for a in artifacts if a['name']==name)
token=subprocess.check_output(['gh','auth','token'],text=True).strip()
c=http.client.HTTPSConnection('api.github.com',timeout=30)
c.request('GET',f"/repos/teamofsilicons/silicon-contacts/actions/artifacts/{a['id']}/zip",headers={'Authorization':'Bearer '+token,'User-Agent':'contacts-release','Accept':'application/vnd.github+json'})
r=c.getresponse();assert r.status==302
url=r.getheader('Location');c.close()
archive=out.with_suffix('.zip')
download=subprocess.run(['curl','--ipv4','--fail','--silent','--show-error','--location','--retry','3','--connect-timeout','30','--max-time','180','--config','-','--output',str(archive)],input='url = '+json.dumps(url)+'\n',text=True,capture_output=True,timeout=240)
if download.returncode:raise SystemExit('Artifact download failed; signed URL withheld.')
with zipfile.ZipFile(archive) as z:
 assert all(not Path(n).is_absolute() and '..' not in Path(n).parts for n in z.namelist())
 z.extractall(out)
print('Downloaded '+name,flush=True)
