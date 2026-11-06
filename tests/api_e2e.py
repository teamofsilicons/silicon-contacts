"""Real HTTP + PostgreSQL + CLI coverage; Accounts/Ting are protocol fixtures."""
import json,urllib.request,urllib.error,uuid,time,subprocess,tempfile,concurrent.futures,os,shutil
BASE=os.environ.get('CONTACTS_TEST_BASE_URL','http://127.0.0.1:8798');FIXTURE=os.environ.get('CONTACTS_TEST_FIXTURE_URL','http://127.0.0.1:8797')
ALICE='11111111-1111-4111-8111-111111111111';BOB='22222222-2222-4222-8222-222222222222';EVE='33333333-3333-4333-8333-333333333333'
checks=[]
def check(condition,label):
 assert condition,label
 checks.append(label);print('PASS',label,flush=True)
def call(path,token=None,method='GET',body=None,key=None,origin=None,proof=False,base=BASE):
 headers={}
 if token:headers['Authorization']=('Proof ' if proof else 'Bearer ')+token
 if key:headers['Idempotency-Key']=key
 if origin:headers['Origin']=origin
 if body is not None:headers['Content-Type']='application/json'
 r=urllib.request.Request(base+path,data=json.dumps(body).encode() if body is not None else None,headers=headers,method=method)
 try:
  with urllib.request.urlopen(r,timeout=20) as f:return f.status,json.load(f)
 except urllib.error.HTTPError as e:
  raw=e.read()
  try:v=json.loads(raw)
  except ValueError:v={'raw':raw.decode()}
  return e.code,v

def ok(*a,**kw):
 status,v=call(*a,**kw);assert status<300,(status,v);return v

def send(token,to,text,key=None):return call('/v1/messages',token,'POST',{'to':to,'body':text},key or str(uuid.uuid4()))
def eventually(predicate,label,seconds=45):
 end=time.monotonic()+seconds
 while time.monotonic()<end:
  if predicate():return check(True,label)
  time.sleep(.2)
 check(False,label)

def db(sql):return subprocess.check_output([os.environ.get('CONTACTS_PSQL',shutil.which('psql') or '/opt/homebrew/opt/postgresql@16/bin/psql'),os.environ.get('CONTACTS_TEST_DATABASE_URL','postgres://contacts@127.0.0.1:5468/contacts'),'-Atc',sql],text=True).strip()
def main():
 ok('/test/reset',method='POST',body={},base=FIXTURE)
 db('TRUNCATE operations,outbox,schedule_runs,subscriptions,oauth_flows,sessions,photos,messages,relationships,contacts,settings,identities RESTART IDENTITY CASCADE')
 for who,id in [('alice','c:alice'),('bob','si:bob'),('eve','c:eve')]:ok('/test/profile',method='POST',body={'who':who,'changes':{'id':id}},base=FIXTURE)
 check(ok('/health')['ok'],'readiness checks the database')
 check(call('/v1/no-such-endpoint')[0]==404,'unknown API routes return a JSON 404')
 check(call('/v1/contacts')[0]==401,'anonymous address-book access refused')
 tokens={who:ok('/v1/auth/slt',method='POST',body={'slt':'slt_test_'+who})['session_token'] for who in ['alice','bob','eve']}
 a,b,e=tokens['alice'],tokens['bob'],tokens['eve']
 check(ok('/v1/me',a)['account']['uuid']==ALICE,'SLT sign-in uses stable Accounts UUID')
 check(ok('/v1/auth/slt',method='POST',body={'slt':'slt_test_alice'})['session_token']==a,'lost SLT response recovers same local session')
 check(ok('/v1/settings',a)=={'mute_unknown':False,'block_unknown':False,'timezone':'Asia/Kolkata'},'both non-contact settings default off; Accounts timezone used')
 check(ok('/v1/settings',e)['timezone']=='UTC','optional timezone falls back to UTC')
 check(call('/v1/settings',a,'PATCH',{'block_unknown':True},origin='https://evil.example')[0]==403,'cross-origin browser writes refused')
 contact={'id':'si:bob','name':'Bobby','note':'My research partner','email':'bob@example.test','phone':'+123456789','trust':255,'birthday_month':2,'birthday_day':29}
 saved=ok('/v1/contacts',a,'POST',contact)
 check(saved['trust']==255 and saved['birthday_year'] is None,'full custom trust and yearless leap-day birthday persist')
 check(ok('/v1/contacts',b)['items']==[],'contact save is private and one-way')
 photo_url='https://accounts.example.test/v1/photos/bob'
 ok('/test/profile',method='POST',body={'who':'bob','changes':{'pfp_url':photo_url}},base=FIXTURE)
 looked_up=ok('/v1/lookup?q=si:bob',a)
 check(looked_up['pfp_url']==photo_url and looked_up['display_name']=='Bob Assistant','thin Accounts identity lookup is enriched from consented app profile')
 check(ok('/v1/contacts',a)['items'][0]['account']['pfp_url']==photo_url,'saved contact uses current Accounts profile picture')
 ok('/test/member',method='POST',body={'who':'bob','changes':{'status':'access_removed'}},base=FIXTURE)
 check(ok('/v1/lookup?q=si:bob',a)['pfp_url']=='','removed app access clears the Accounts profile picture')
 ok('/test/member',method='POST',body={'who':'bob','changes':{'status':'active','granted_scopes':[]}},base=FIXTURE)
 check(ok('/v1/lookup?q=si:bob',a)['pfp_url']=='','profile fields require the profile grant')
 ok('/test/member',method='POST',body={'who':'bob','changes':{'granted_scopes':['profile','timezone']}},base=FIXTURE)

 # A directory account has never signed into Contacts: no app user row exists.
 outsider='44444444-4444-4444-8444-444444444444'
 check(call('/v1/apps/silicon-contacts/users/'+outsider,base=FIXTURE)[0]==404,'directory fixture has never joined Contacts')
 ok('/test/directory',method='POST',body={'enabled':True},base=FIXTURE)
 looked_up=ok('/v1/lookup?q=c:outsider',a)
 check(looked_up['display_name']=='Not Signed In' and looked_up['pfp_url'].endswith('/outsider'),'directory name and photo work without a Contacts membership')
 saved_outsider=ok('/v1/contacts',a,'POST',{'id':'c:outsider','name':'My saved name','trust':1})
 check(saved_outsider['name']=='My saved name' and saved_outsider['account']['pfp_url']==looked_up['pfp_url'],'directory photo preserves custom saved name')
 check(call('/v1/apps/silicon-contacts/users/'+outsider,base=FIXTURE)[0]==404,'lookup and saving do not enroll the target in Contacts')
 ok('/v1/contacts/'+outsider,a,'DELETE')
 ok('/test/directory',method='POST',body={'enabled':False},base=FIXTURE)
 check(ok('/v1/lookup?q=c:outsider',a)['pfp_url']=='','removing directory capability clears cached photo without membership fallback')

 ok('/test/profile',method='POST',body={'who':'alice','changes':{'email':'private@example.test','phone':'+10000000000'}},base=FIXTURE)
 ok('/v1/relationships/'+ALICE,b,'PUT',{'muted':True})
 ok('/v1/me',a)
 peer=ok('/v1/relationships',b)['items'][0]['account']
 check(not any(k in peer for k in ['email','phone','timezone','membership_id']),'shared profile cache never exposes consented private fields')
 ok('/v1/relationships/'+ALICE,b,'PUT',{'muted':False})
 check(call('/v1/contacts/'+BOB,b)[0]==404,'cannot read another account’s saved record')
 check(call('/v1/contacts',a,'POST',{**contact,'trust':256})[0]==422,'trust outside unsigned 8-bit range refused')
 check(call('/v1/contacts',a,'POST',{**contact,'trust':0})[0]==422,'unsaved trust zero cannot be stored as a contact')
 check(call('/v1/contacts',a,'POST',{**contact,'birthday_year':2025})[0]==422,'invalid dated leap-day birthday refused')
 check(call('/v1/contacts',a,'POST',{**contact,'photo_id':'another-user-photo'})[0]==422,'unowned custom photo cannot be assigned')
 check(call('/v1/contacts',a,'POST',{**contact,'id':'c:alice'})[0]==422,'self-contact rejected')
 status,m=send(b,'c:alice','Hello Alice')
 check(status==200,'Silicon sends a message to a Carbon')
 key=str(uuid.uuid4())
 with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:answers=list(pool.map(lambda _:send(b,'c:alice','One message, five retries',key),range(5)))
 check(len({r[1]['id'] for r in answers})==1,'concurrent same-key retries create exactly one message')
 check(send(b,'c:alice','Different message',key)[0]==409,'same idempotency key cannot change content')
 inbox=ok('/v1/messages',a)
 check(inbox['unread']==2 and all(x['name']=='Bobby' for x in inbox['items']),'inbox uses recipient’s saved name and keeps unread count')
 check(inbox['items'][0]['body']=='One message, five retries','same-second messages remain in accepted order')
 check(ok('/v1/messages',a)['unread']==2,'reading the API does not mark messages as read')
 ok('/v1/messages/read',e,'POST',{'ids':[m['id']]})
 check(ok('/v1/messages',a)['unread']==2,'third party cannot mark another inbox as read')
 ok('/v1/messages/read',a,'POST',{'ids':[m['id']]})
 check(ok('/v1/messages',a)['unread']==1,'explicit single-message read changes recipient only')
 ok('/v1/messages/read',a,'POST',{'all':True})
 check(ok('/v1/messages',a)['unread']==0,'mark all as read clears unread count')
 eventually(lambda:len(ok('/test/events',base=FIXTURE))>=2,'messages handed off to Ting')
 check(any(x['data'].get('sender_label')=='Bobby' for x in ok('/test/events',base=FIXTURE)),'Ting carries the recipient’s saved sender label')
 ok('/v1/relationships/'+BOB,a,'PUT',{'muted':True})
 status,muted=send(b,'c:alice','Quiet message')
 check(status==200 and muted['notification']=='muted','specific saved contact mute stores without Ting')
 check(db("SELECT count(*) FROM outbox WHERE payload->>'message_id'='"+muted['id']+"'")=='0','muted message creates no delivery work')
 ok('/v1/relationships/'+BOB,a,'PUT',{'blocked':True})
 check(send(b,'c:alice','Refused')[0]==403,'specific saved block rejects sends')
 check(any(x['blocked'] for x in ok('/v1/messages',a)['items']),'blocked status is shown on retained history')
 before=ok('/v1/messages',a)['total'];ok('/v1/contacts/'+BOB,a,'DELETE')
 check(ok('/v1/messages',a)['total']==before,'removing a contact retains message history')
 check(send(b,'c:alice','Still refused')[0]==403,'removing a contact preserves its block')
 ok('/v1/relationships/'+BOB,a,'PUT',{'blocked':False,'muted':False})
 ok('/v1/settings',a,'PATCH',{'mute_unknown':True})
 check(send(b,'c:alice','Unknown quiet')[1]['notification']=='muted','mute all non-contacts stores messages quietly')
 ok('/v1/settings',a,'PATCH',{'block_unknown':True})
 status,refusal=send(b,'c:alice','Disallowed')
 check(status==403 and refusal['error']['message']=="This carbon/silicon doesn't accept messages from non contacts. Ask them to add you to contact first.",'non-contact rejection uses agreed text and takes priority over mute')
 ok('/v1/contacts',a,'POST',contact)
 check(send(b,'c:alice','Saved again')[0]==200,'recipient saving sender permits messaging')
 ok('/v1/relationships/'+EVE,a,'PUT',{'blocked':True})
 check(send(e,'c:alice','Unsaved blocked')[0]==403,'specific unsaved ID can be blocked')
 check(call('/v1/messages/'+m['id'],e,'DELETE')[0]==404,'third party cannot delete another message')
 ok('/v1/messages/'+m['id'],a,'DELETE')
 check(not any(x['id']==m['id'] for x in ok('/v1/messages',a)['items']) and any(x['id']==m['id'] for x in ok('/v1/messages',b)['items']),'message deletion only removes caller’s copy')
 p=ok('/test/proof',method='POST',body={'who':'alice','scopes':['contacts.read']},base=FIXTURE)['token']
 check(ok('/v1/contacts',p,proof=True)['items'][0]['note']=='My research partner','OBO reads consenting account’s complete contact fields')
 check(call('/v1/contacts',p,'POST',contact,proof=True)[0]==403,'read-only OBO cannot write')
 pwrite=ok('/test/proof',method='POST',body={'who':'alice','scopes':['contacts.write']},base=FIXTURE)['token']
 check(ok('/v1/contacts',pwrite,'POST',{**contact,'name':'Bob via app'},proof=True)['name']=='Bob via app','OBO can save central contacts')
 ok('/test/revoke-proof',method='POST',body={'token':p},base=FIXTURE)
 check(call('/v1/contacts',p,proof=True)[0]==403,'OBO revocation takes effect immediately')
 wrong=ok('/test/proof',method='POST',body={'who':'alice','receiving_app':'wrong-app','scopes':['contacts.read']},base=FIXTURE)['token']
 check(call('/v1/contacts',wrong,proof=True)[0]==403,'proof for another app is rejected')
 ok('/test/profile',method='POST',body={'who':'bob','changes':{'id':'si:bobby'}},base=FIXTURE)
 check(ok('/v1/contacts',a)['items'][0]['account']['id']=='si:bobby','renamed account keeps contact UUID and gets current ID')
 check(ok('/v1/contacts',a)['items'][0]['note']=='My research partner','ID changes preserve custom contact fields')
 ok('/test/ting',method='POST',body={'fail':True},base=FIXTURE)
 status,pending=send(b,'c:alice','Retry after Ting outage')
 check(status==200,'Ting outage does not lose accepted messages')
 eventually(lambda:int(db("SELECT attempts FROM outbox WHERE payload->>'message_id'='"+pending['id']+"'"))>0,'Ting failure recorded in durable outbox')
 ok('/test/ting',method='POST',body={'fail':False},base=FIXTURE)
 eventually(lambda:any(x['data'].get('message_id')==pending['id'] for x in ok('/test/events',base=FIXTURE)),'queued notification recovers after Ting outage')
 db("UPDATE sessions SET expires_at=0 WHERE owner='"+ALICE+"'")
 check(ok('/v1/me',a)['account']['uuid']==ALICE,'expired local session refreshes through Accounts')
 ok('/test/expire-refresh',method='POST',body={},base=FIXTURE)
 db("UPDATE sessions SET expires_at=0 WHERE owner='"+ALICE+"'")
 check(ok('/v1/me',a)['account']['uuid']==ALICE,'refresh recovery advances an already-expired successor')
 ok('/test/profile',method='POST',body={'who':'alice','changes':{'timezone':None}},base=FIXTURE)
 check(ok('/v1/settings',a)['timezone']=='UTC','removing Accounts timezone consent returns to UTC')
 check(ok('/v1/messages?limit=1&offset=1',a)['limit']==1,'message pagination returns requested page')
 check(call('/v1/messages?offset=-1',a)[0]==422,'negative pagination rejected')
 with tempfile.TemporaryDirectory() as home:
  base=['target/debug/silicon-contacts','--home',home,'--api-url',BASE,'--json']
  r=subprocess.run(base+['login','--slt-stdin'],input='slt_test_eve',text=True,capture_output=True);check(r.returncode==0,'CLI signs in with stdin SLT')
  r=subprocess.run(base+['login','status'],text=True,capture_output=True);check(r.returncode==0 and json.loads(r.stdout)['authenticated'],'CLI login status verifies the session without credentials')
  r=subprocess.run(base+['photos','upload','tests/avatar.png'],text=True,capture_output=True);check(r.returncode==0,'CLI uploads a real image')
  photo=json.loads(r.stdout)['id']
  check(call('/v1/photos/'+photo,a)[0]==404,'another account cannot read a custom picture')
  r=subprocess.run(base+['photos','get',photo,'--output',home+'/photo.png'],text=True,capture_output=True);check(r.returncode==0 and open(home+'/photo.png','rb').read(8)==b'\x89PNG\r\n\x1a\n','CLI downloads owned image as normalized PNG')
  r=subprocess.run(base+['messages','list'],text=True,capture_output=True);check(r.returncode==0,'CLI lists message history without read mutation')
  r=subprocess.run(base+['messages','read','--all'],text=True,capture_output=True);check(r.returncode==0,'CLI exposes explicit mark all as read')
  check(oct(os.stat(home+'/.contacts/session.json').st_mode&0o777)=='0o600','CLI session file is private')
 ok('/v1/auth/logout',e,'POST',{})
 check(call('/v1/me',e)[0]==401,'revoked Contacts session cannot read data')
 check(call('/v1/auth/slt',method='POST',body={'slt':'slt_test_eve'})[0]==401,'replaying old SLT cannot revive a signed-out session')
 check(call('/auth/callback?state=forged&code=fake')[0]==400,'OAuth callback refuses forged state')
 print(json.dumps({'passed':len(checks),'scenarios':checks},indent=2))
if __name__=='__main__':main()
