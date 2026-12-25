import json, os, subprocess, time, uuid, urllib.request, urllib.error
from pathlib import Path
BASE=Path('/Users/codanium/Documents/silicon/silicon-contacts')
PROFILE='/Users/codanium/.config/silicon/agent/home'
OWNER='912fff6e-e7f8-4057-ab03-201aceac9513'
API='https://ting.teamofsilicons.com'
LOGS=[BASE/'artifacts/production/ting-session-a.jsonl', BASE/'artifacts/production/ting-session-b.jsonl']
def rows(path):
 out=[]
 for line in path.read_text().splitlines():
  try:out.append(json.loads(line))
  except ValueError:pass
 return out
def registered(path):
 r=next(r for r in rows(path) if r.get('op')=='registered')
 assert r['for']==OWNER
 return r['session_id']
SESSIONS=[registered(p) for p in LOGS]
credential=json.loads(Path('/Users/codanium/.config/silicon/agent/apps/silicon-contacts-created.json').read_text())
r=subprocess.run(['/Users/codanium/.apps/bin/silicon-accounts','--home',PROFILE,'app','proof','app-verification','--to','ting','--scope','tings.send','--ttl','300','--app-id','silicon-contacts','--app-secret-stdin','--json'],input=credential['app_secret']+'\n',text=True,capture_output=True,timeout=45)
if r.returncode:raise RuntimeError('Could not obtain a scoped app proof; authentication output withheld.')
proof=json.loads(r.stdout)['proof_token']
def request(body):
 req=urllib.request.Request(API+'/v1/tings',data=json.dumps(body).encode(),headers={'Authorization':'Bearer '+proof,'Content-Type':'application/json'})
 try:
  with urllib.request.urlopen(req,timeout=30) as f:return f.status,json.load(f)
 except urllib.error.HTTPError as e:return e.code,json.load(e)
key='contacts-deployment-'+uuid.uuid4().hex
mid='deployment-check-'+uuid.uuid4().hex
broadcast={'type':'silicon-contacts.messageReceived','for':OWNER,'from':OWNER,'key':key+'-broadcast','data':{'message_id':mid,'sender':OWNER,'sender_label':'Saket Agents (deployment check)','body':'Contacts 0.1.1 deployment routing check'},'metadata':{'deployment_check':True}}
confirmation={'type':'silicon-contacts.messageSent','for':OWNER,'session_id':SESSIONS[0],'key':key+'-confirmation','data':{'message_id':mid,'recipient':OWNER,'status':'accepted'},'metadata':{'deployment_check':True}}
responses=[]
for body in [broadcast,confirmation]:
 status,response=request(body)
 assert status in (200,202), (status,response.get('error',{}).get('code'))
 responses.append(response)
def received(path,key):return any(t.get('key')==key for r in rows(path) for t in r.get('tings',[]))
deadline=time.monotonic()+25
while time.monotonic()<deadline:
 if all(received(p,broadcast['key']) for p in LOGS) and received(LOGS[0],confirmation['key']):break
 time.sleep(.3)
else:raise RuntimeError('Live receiver delivery timed out.')
time.sleep(6)
assert not received(LOGS[1],confirmation['key']), 'Confirmation reached the wrong sender session'
status,response=request({**confirmation,'key':key+'-inactive','session_id':'recv_deployment_inactive_'+uuid.uuid4().hex})
assert status==409 and response['error']['code']=='session_gone'
result={'account':'si:saket-agents','broadcast_received_by_both_sessions':True,'confirmation_received_only_by_initiating_session':True,'inactive_session_rejected':True,'session_ids':SESSIONS,'ting_ids':[r['id'] for r in responses]}
(BASE/'artifacts/production/ting-0.1.1-routing-verification.json').write_text(json.dumps(result,indent=2)+'\n')
print(json.dumps(result),flush=True)
env={**os.environ,'SILICON_HOME':PROFILE}
read=subprocess.run(['/Users/codanium/.apps/bin/ting','--api-url',API,'inbox','mark-read',*[r['id'] for r in responses],'--json'],env=env,text=True,capture_output=True,timeout=30)
assert read.returncode==0, 'Could not acknowledge the self-only diagnostic notifications'
