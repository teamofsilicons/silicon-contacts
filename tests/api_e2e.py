"""Real HTTP + PostgreSQL + CLI coverage; Accounts/Ting are protocol fixtures."""
import json,urllib.parse,urllib.request,urllib.error,uuid,time,subprocess,tempfile,concurrent.futures,os,shutil
BASE=os.environ.get('CONTACTS_TEST_BASE_URL','http://127.0.0.1:8798');FIXTURE=os.environ.get('CONTACTS_TEST_FIXTURE_URL','http://127.0.0.1:8797');SITE=os.environ.get('CONTACTS_TEST_SITE_URL','http://127.0.0.1:8799')
# What the service and the site are told their addresses are. A browser resolves them, Python does not.
PAGES='http://contacts.localhost:8799';BACKEND='http://backend.contacts.localhost:8798'
ALICE='11111111-1111-4111-8111-111111111111';BOB='22222222-2222-4222-8222-222222222222';EVE='33333333-3333-4333-8333-333333333333'
CLI=os.environ.get('CARGO_TARGET_DIR','target')+'/debug/silicon-contacts'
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

class NoRedirect(urllib.request.HTTPRedirectHandler):
 def http_error_302(self,req,fp,code,msg,headers):return fp
 http_error_303=http_error_302

def page(path,cookie=None,base=SITE,method='GET',origin=None):
 """A browser's plain request: status, headers and text."""
 r=urllib.request.Request(base+path,headers={k:v for k,v in {'Cookie':cookie,'Origin':origin}.items() if v},method=method)
 try:
  with urllib.request.build_opener(NoRedirect).open(r,timeout=20) as f:return f.status,f.headers,f.read().decode()
 except urllib.error.HTTPError as e:return e.code,e.headers,e.read().decode()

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
def share_check_proof(recipient, sender, **overrides):
 body={'issuing_app':'briefcase','kind':'app_verification','scopes':['briefcase.share.check','recipient:'+recipient,'sender:'+sender],**overrides}
 return ok('/test/proof',method='POST',body=body,base=FIXTURE)['token']

def share_check(token, recipient, sender):
 return call('/v1/integrations/briefcase/share-check',token,'POST',{'recipient':recipient,'sender':sender},proof=True)

def main():
 ok('/test/reset',method='POST',body={},base=FIXTURE)
 db('TRUNCATE operations,outbox,schedule_runs,subscriptions,oauth_flows,sessions,photos,messages,relationships,contacts,settings,identities RESTART IDENTITY CASCADE')
 db("INSERT INTO oauth_flows(state_hash,verifier,session_token,created_at) VALUES('abandoned','x','x',0)")
 for who,id in [('alice','c:alice'),('bob','si:bob'),('eve','c:eve')]:ok('/test/profile',method='POST',body={'who':who,'changes':{'id':id}},base=FIXTURE)
 check(ok('/health')['ok'] and ok('/readyz')['ok'],'readiness checks the database')
 check(ok('/healthz')=={'ok':True},'the program says that it runs')
 check(call('/v1/no-such-endpoint')[0]==404,'unknown API routes return a JSON 404')
 check(call('/v1/contacts')[0]==401,'anonymous address-book access refused')
 status,headers,landing=page('/inbox')
 check(status==200 and "default-src 'self'; connect-src "+BACKEND+';' in headers.get('content-security-policy','') and 'One address book' in landing,'signed-out deep links serve the landing page under a content security policy')
 check('{{' not in landing and 'href="https://accounts.teamofsilicons.com"' in landing and 'href="/api/sign-in"' in landing,'the landing page gets its addresses when it is requested')
 for path,location in [('/api/sign-in',BACKEND+'/auth/start'),('/api/sign-in?intent=signup',BACKEND+'/auth/start?intent=signup'),('/api/sign-in?intent=//evil.example',BACKEND+'/auth/start')]:
  status,headers,_=page(path);check(status==303 and headers['location']==location,'the site hands sign-in to the backend '+path)
 status,headers,_=page('/api/signed-in')
 check(status==303 and headers['location']=='/' and headers['set-cookie'].startswith('sc_signed_in=1; Path=/; HttpOnly; SameSite=Lax') and 'domain' not in headers['set-cookie'].lower(),'the site marks a signed-in browser on its own address only')
 status,headers,_=page('/api/signed-out')
 check(status==303 and headers['set-cookie'].startswith('sc_signed_in=;'),'the site forgets a signed-out browser')
 for path in ['/','/inbox','/docs/api.md','/assets/x.js']:
  status,headers,body=page(path,base=BASE);check(status==404 and json.loads(body)['error']['code']=='not_found' and headers['cache-control']=='no-store','the backend serves no pages '+path)
 tokens={who:ok('/v1/auth/slt',method='POST',body={'slt':'slt_test_'+who})['session_token'] for who in ['alice','bob','eve']}
 a,b,e=tokens['alice'],tokens['bob'],tokens['eve']
 check(ok('/v1/me',a)['account']['uuid']==ALICE,'SLT sign-in uses stable Accounts UUID')
 status,headers,app=page('/inbox','sc_signed_in=1')
 check(status==200 and headers['cache-control']=='no-store' and 'id="root" data-backend="'+BACKEND+'"' in app and '{{' not in app,'a signed-in browser gets the app and the backend address, never cached')
 script=next(part.split('"')[0] for part in app.split('src="')[1:])
 check(page(script)[0]==200,'the app loads its built files from the site')
 status,headers,_=page('/assets/index-from-an-earlier-release.js')
 check(status==404 and headers['cache-control']=='no-store','a missing built file is a 404, never a cached page')
 status,headers,_=page('/v1/me','sc_session=ended-session',BASE,origin=PAGES)
 check(status==401 and headers['set-cookie'].startswith('sc_session=;') and 'set-cookie' not in page('/v1/me','sc_session='+a,BASE,origin=PAGES)[1],'an ended browser session loses its cookie and an active one keeps it')
 for method,path in [('GET','/v1/me'),('POST','/v1/messages'),('GET','/auth/start'),('GET','/api/other')]:check(page(path,'sc_signed_in=1',method=method)[0]==404,'the site answers no backend call '+method+' '+path)
 check(ok('/v1/auth/slt',method='POST',body={'slt':'slt_test_alice'})['session_token']==a,'lost SLT response recovers same local session')
 check(ok('/v1/settings',a)=={'mute_unknown':False,'block_unknown':False,'timezone':'Asia/Kolkata'},'both non-contact settings default off; Accounts timezone used')
 check(ok('/v1/settings',e)['timezone']=='UTC','optional timezone falls back to UTC')
 for origin in ['https://evil.example',BACKEND,'http://contacts.localhost']:check(call('/v1/settings',a,'PATCH',{'block_unknown':True},origin=origin)[0]==403,'browser writes from any other address refused '+origin)
 contact={'id':'si:bob','name':'Bobby','note':'My research partner','email':'bob@example.test','phone':'+123456789','trust':255,'birthday_month':2,'birthday_day':29}
 saved=ok('/v1/contacts',a,'POST',contact)
 check(saved['trust']==255 and saved['birthday_year'] is None,'full custom trust and yearless leap-day birthday persist')
 check(ok('/v1/contacts',b)['items']==[],'contact save is private and one-way')
 check_proof=share_check_proof(ALICE,BOB)
 check(share_check(check_proof,ALICE,BOB)==(200,{'saved':True}),'Briefcase receives only the saved-sender decision')
 check(share_check(share_check_proof(BOB,ALICE),BOB,ALICE)==(200,{'saved':False}),'only the recipient address book counts')
 check(share_check(check_proof,BOB,ALICE)[0]==403,'a proof cannot be reused for a different pair')
 check(call('/v1/contacts',check_proof,proof=True)[0]==403,'share check cannot read the address book')
 for changes in [{'issuing_app':'other-app'},{'receiving_app':'other-app'},{'scopes':['contacts.read']},{'kind':'user_verification','who':'alice'}]:
  check(share_check(share_check_proof(ALICE,BOB,**changes),ALICE,BOB)[0]==403,'share check rejects mismatched proof '+str(changes))
 dm_proof = share_check_proof(ALICE,BOB,issuing_app='dm',scopes=['dm.contact.check','recipient:'+ALICE,'sender:'+BOB])
 def dm_check(proof,recipient,sender):
  return call('/v1/integrations/dm/contact-check',proof,'POST',{'recipient':recipient,'sender':sender},proof=True)
 check(dm_check(dm_proof,ALICE,BOB)==(200,{'saved':True}),'DM gets only the saved-peer decision')
 check(dm_check(check_proof,ALICE,BOB)[0]==403 and dm_check(dm_proof,BOB,ALICE)[0]==403,'DM requires its own proof for the exact pair')
 check(share_check(None,ALICE,BOB)[0]==401,'share check requires server proof')
 db("INSERT INTO identities(uuid,public_id,profile,updated_at) VALUES ('Peer7Z','si:legacy','{}',0)")
 db("INSERT INTO contacts(owner,peer,name,created_at,updated_at) VALUES ('"+EVE+"','Peer7Z','Legacy contact',0,0)")
 check(share_check(share_check_proof(EVE,'Peer7Z'),EVE,'Peer7Z')==(200,{'saved':True}),'a saved legacy account retains its exact identity')
 check(share_check(share_check_proof(EVE,'peer7z'),EVE,'peer7z')==(200,{'saved':False}),'legacy account identifiers are case-sensitive')
 check(share_check(share_check_proof(EVE,'si:legacy'),EVE,'si:legacy')[0]==422,'share checks require permanent identifiers')
 photo_url='https://accounts.example.test/v1/photos/bob'
 ok('/test/profile',method='POST',body={'who':'bob','changes':{'pfp_url':photo_url}},base=FIXTURE)
 looked_up=ok('/v1/lookup?q=si:bob',a)
 check(looked_up['pfp_url']==photo_url and looked_up['display_name']=='Bob Assistant','thin Accounts identity lookup is enriched from consented app profile')
 check(ok('/v1/contacts',a)['items'][0]['account']['pfp_url']==photo_url,'saved contact uses current Accounts profile picture')
 check(ok('/v1/lookup?q=%20si:bob%20',a)['uuid']==BOB,'surrounding whitespace does not change which ID is looked up')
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
 check(call('/v1/contacts/si:bob',a,'DELETE')[0]==404 and ok('/v1/contacts',a)['total']==1,'removal that matches no saved UUID is reported, not shown as success')
 db("INSERT INTO outbox(event_key,recipient,kind,payload,created_at) VALUES('undeliverable','"+ALICE+"','unknown.kind','{}',0)")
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
 check(send(e,'c:alice','Hello from Eve')[0]==200,'a second sender starts another conversation')
 threads=ok('/v1/conversations',a)
 check([(t['peer']['uuid'],t['name'],t['unread'],t['message']['body']) for t in threads['items']]==[(EVE,None,1,'Hello from Eve'),(BOB,'Bobby',1,'One message, five retries')] and (threads['total'],threads['unread'])==(2,2),'conversations carry the latest message and unread count per account')
 check([t['peer']['uuid'] for t in ok('/v1/conversations?limit=1&offset=1',a)['items']]==[BOB],'conversation pagination returns the requested page')
 check(ok('/v1/conversations',b)['unread']==0 and ok('/v1/conversations',b)['items'][0]['message']['sender']==BOB,'a sender sees their own latest message and no unread count')
 check(call('/v1/conversations')[0]==401,'anonymous conversation access refused')
 ok('/v1/messages/'+threads['items'][0]['message']['id'],a,'DELETE')
 check([t['peer']['uuid'] for t in ok('/v1/conversations',a)['items']]==[BOB],'deleting the last message of a conversation removes it')
 ok('/v1/messages/read',a,'POST',{'all':True})
 check(ok('/v1/messages',a)['unread']==0,'mark all as read clears unread count')
 eventually(lambda:len(ok('/test/events',base=FIXTURE))>=2,'messages handed off to Ting')
 check(db("SELECT last_error FROM outbox WHERE event_key='undeliverable'")=='internal_error','an undeliverable event backs off instead of blocking the events queued behind it')
 check(any(x['data'].get('sender_label')=='Bobby' for x in ok('/test/events',base=FIXTURE)),'Ting carries the recipient’s saved sender label')
 events=ok('/test/events',base=FIXTURE)
 check(all(x['type']=='silicon-contacts.messageReceived' and x['from']==BOB and x['for']==ALICE and 'session_id' not in x for x in events),'messages use Ting 0.4 names, sender attribution and account-wide session delivery')
 catalog=ok('/test/types',base=FIXTURE)
 check({x['type'] for x in catalog}=={'silicon-contacts.messageReceived','silicon-contacts.messageSent','silicon-contacts.birthdayReminded','silicon-contacts.inboxUnread'} and all(x['schema']['required'] for x in catalog),'all four notification types register payload schemas')
 sample=events[0]
 check(call('/v1/tings',method='POST',body={**sample,'type':'silicon-contacts.message.received','key':'invalid-legacy'},base=FIXTURE)[0]==422,'Ting fixture rejects legacy names instead of masking compatibility regressions')
 check(call('/v1/tings',method='POST',body={**sample,'data':{},'key':'invalid-schema'},base=FIXTURE)[0]==422,'Ting fixture enforces the registered message schema')
 for name,data in [('birthdayReminded',{'contact':BOB,'name':'Buddy','age':None,'body':'Birthday today','date':'2026-11-10'}),('inboxUnread',{'unread':3,'body':'Three unread','date':'2026-11-10'})]:
  check(call('/v1/tings',method='POST',body={'type':'silicon-contacts.'+name,'for':ALICE,'key':'schema-'+name,'data':data},base=FIXTURE)[0]==201,'registered schema accepts '+name+' payload')
 ok('/v1/relationships/'+BOB,a,'PUT',{'muted':True})
 status,muted=send(b,'c:alice','Quiet message')
 check(status==200 and muted['notification']=='muted','specific saved contact mute stores without Ting')
 check(db("SELECT count(*) FROM outbox WHERE payload->>'message_id'='"+muted['id']+"'")=='0','muted message creates no delivery work')
 ok('/v1/relationships/'+BOB,a,'PUT',{'blocked':True})
 check(send(b,'c:alice','Refused')[0]==403,'specific saved block rejects sends')
 check(any(x['blocked'] for x in ok('/v1/messages',a)['items']),'blocked status is shown on retained history')
 before=ok('/v1/messages',a)['total'];ok('/v1/contacts/'+BOB,a,'DELETE')
 check(share_check(check_proof,ALICE,BOB)==(200,{'saved':False}),'removing a contact affects the next share check')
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
 db("UPDATE identities SET updated_at=updated_at-120 WHERE uuid='"+BOB+"'")
 check(ok('/v1/contacts',a)['items'][0]['account']['id']=='si:bobby','renamed account keeps contact UUID and gets current ID')
 ok('/test/profile',method='POST',body={'who':'bob','changes':{'id':'si:unasked'}},base=FIXTURE)
 check(ok('/v1/contacts',a)['items'][0]['account']['id']=='si:bobby' and ok('/v1/messages',a)['items'][0]['peer']['id']=='si:bobby','lists do not ask Accounts about the same account again within a minute')
 ok('/test/profile',method='POST',body={'who':'bob','changes':{'id':'si:bobby'}},base=FIXTURE)
 check(ok('/v1/contacts',a)['items'][0]['note']=='My research partner','ID changes preserve custom contact fields')
 ok('/test/ting',method='POST',body={'fail':True},base=FIXTURE)
 status,pending=send(b,'c:alice','Retry after Ting outage')
 check(status==200,'Ting outage does not lose accepted messages')
 eventually(lambda:int(db("SELECT attempts FROM outbox WHERE payload->>'message_id'='"+pending['id']+"'"))>0,'Ting failure recorded in durable outbox')
 ok('/test/ting',method='POST',body={'fail':False},base=FIXTURE)
 eventually(lambda:any(x['data'].get('message_id')==pending['id'] for x in ok('/test/events',base=FIXTURE)),'queued notification recovers after Ting outage')
 legacy_recovery(b)
 session_delivery(b)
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
  base=[CLI,'--home',home,'--contacts-backend-url',BASE,'--json']
  r=subprocess.run(base+['login','--slt-stdin'],input='slt_test_eve',text=True,capture_output=True);check(r.returncode==0,'CLI signs in with stdin SLT')
  cli_addresses(home)
  r=subprocess.run(base+['login','status'],text=True,capture_output=True);check(r.returncode==0 and json.loads(r.stdout)['authenticated'],'CLI login status verifies the session without credentials')
  r=subprocess.run(base+['photos','upload','tests/avatar.png'],text=True,capture_output=True);check(r.returncode==0,'CLI uploads a real image')
  photo=json.loads(r.stdout)['id']
  check(call('/v1/photos/'+photo,a)[0]==404,'another account cannot read a custom picture')
  r=subprocess.run(base+['photos','get',photo,'--output',home+'/photo.png'],text=True,capture_output=True);check(r.returncode==0 and open(home+'/photo.png','rb').read(8)==b'\x89PNG\r\n\x1a\n','CLI downloads owned image as normalized PNG')
  r=subprocess.run(base+['messages','list'],text=True,capture_output=True);check(r.returncode==0,'CLI lists message history without read mutation')
  r=subprocess.run(base+['messages','read','--all'],text=True,capture_output=True);check(r.returncode==0,'CLI exposes explicit mark all as read')
  ok('/test/receiver',method='POST',body={'session_id':'recv_eve','owner':EVE},base=FIXTURE)
  r=subprocess.run(base+['messages','send','si:bobby','--text','CLI session confirmation','--session-id','recv_eve'],text=True,capture_output=True)
  check(r.returncode==0 and json.loads(r.stdout)['confirmation_session_id']=='recv_eve','CLI sends with its initiating Ting session')
  check(oct(os.stat(home+'/.contacts/session.json').st_mode&0o777)=='0o600','CLI session file is private')
  r=subprocess.run(base+['contacts','save','-'],input=json.dumps({'id':'si:bobby','name':'Bobby','nickname':'B'}),text=True,capture_output=True);check(r.returncode==1 and 'nickname' in r.stdout,'CLI reports why the server rejected input')
  r=subprocess.run(base+['contacts','save','-'],input=json.dumps({'id':'si:bobby','name':'Bobby'}),text=True,capture_output=True);check(r.returncode==0,'CLI saves a contact from stdin')
  r=subprocess.run(base+['messages','delete','../contacts/'+BOB],text=True,capture_output=True)
  check(r.returncode==1 and subprocess.run(base+['contacts','get',BOB],capture_output=True).returncode==0,'a crafted message ID cannot reach another endpoint')
 ok('/v1/auth/logout',e,'POST',{})
 check(call('/v1/me',e)[0]==401,'revoked Contacts session cannot read data')
 check(call('/v1/auth/slt',method='POST',body={'slt':'slt_test_eve'})[0]==401,'replaying old SLT cannot revive a signed-out session')
 check(call('/auth/callback?state=forged&code=fake')[0]==400,'OAuth callback refuses forged state')
 o=ok('/v1/auth/slt',method='POST',body={'slt':'slt_test_outsider'})['session_token']
 ok('/test/sign-out',method='POST',body={'who':'outsider'},base=FIXTURE)
 db("UPDATE sessions SET expires_at=0 WHERE owner='"+outsider+"'")
 check(call('/v1/auth/logout',o,'POST',{})[0]==200 and db("SELECT revoked FROM sessions WHERE owner='"+outsider+"'")=='t','sign-out ends the local session even after Accounts has ended its own')
 eventually(lambda:db("SELECT count(*) FROM oauth_flows WHERE state_hash='abandoned'")=='0','abandoned sign-in attempts are purged')
 interface_access(a,b)
 browser_session(a) # Signs Alice out everywhere, so it comes last.
 print(json.dumps({'passed':len(checks),'scenarios':checks},indent=2))

def browser_session(session):
    """The website's browser code uses the session cookie from its own address, and no other site can."""
    allowed = ["Access-Control-Allow-Origin", "Access-Control-Allow-Credentials"]
    cookie = "sc_session=" + session
    status, headers, body = page("/v1/me", cookie, BASE, origin=PAGES)
    check(
        status == 200
        and [headers[h] for h in allowed] == [PAGES, "true"]
        and json.loads(body)["account"]["uuid"] == ALICE,
        "the website reads the backend with its session cookie",
    )
    status, headers, _ = page("/v1/me", cookie, BASE, origin="https://evil.teamofsilicons.com")
    check(
        status == 403 and not headers[allowed[1]],
        "a sibling address cannot use the session cookie",
    )
    for path in ["/v1/settings", "/v1/auth/logout"]:
        for origin, expected in [(PAGES, "true"), ("https://evil.example", None)]:
            request = urllib.request.Request(
                BASE + path,
                headers={"Origin": origin, "Access-Control-Request-Method": "POST"},
                method="OPTIONS",
            )
            with urllib.request.urlopen(request, timeout=20) as r:
                check(
                    r.headers[allowed[1]] == expected,
                    f"only the website may send the cookie {path} {origin}",
                )
    # Sign-in as a browser does it, across the website, the backend and Accounts.
    status, headers, _ = page("/auth/start?intent=signup", base=BASE)
    login = headers["set-cookie"].split(";")[0]
    asked = urllib.parse.parse_qs(urllib.parse.urlsplit(headers["location"]).query)
    check(
        headers["location"].startswith(FIXTURE + "/authorize?")
        and asked["intent"] == ["signup"]
        and asked["redirect_uri"] == [BACKEND + "/auth/callback"],
        "sign-in opens the page Accounts names and returns to the backend",
    )
    query = urllib.parse.urlencode({k: v[0] for k, v in asked.items()} | {"who": "alice"})
    _, headers, _ = page("/test/authorize?" + query, base=FIXTURE)
    back = headers["location"]
    status, headers, _ = page(back.removeprefix(BACKEND), login, BASE)
    issued = headers["set-cookie"]
    check(
        status == 303
        and headers["location"] == PAGES + "/api/signed-in"
        and issued.startswith("sc_session=")
        and "HttpOnly; SameSite=Lax" in issued
        and "domain" not in issued.lower(),
        "the session cookie stays on the backend address and the browser returns to the website",
    )
    browser = issued.split(";")[0]
    # Tokens are only ever used with the Accounts that issued them.
    held = "WHERE hash=encode(sha256('" + browser.removeprefix("sc_session=") + "'),'hex')"
    check(
        db("SELECT issuer FROM sessions " + held) == "https://accounts.example.test",
        "a sign-in remembers which Accounts issued it, by name",
    )
    db("UPDATE sessions SET expires_at=0,issuer='https://other.example' " + held)
    grants = ok("/test/state", base=FIXTURE)["grants"]
    status, headers, _ = page("/v1/me", browser, BASE, origin=PAGES)
    check(
        status == 401 and ok("/test/state", base=FIXTURE)["grants"] == grants,
        "a sign-in from another Accounts has to be made again and its tokens are not sent",
    )
    db("UPDATE sessions SET expires_at=9999999999,issuer='https://accounts.example.test' " + held)
    status, headers, _ = page("/v1/auth/logout", browser, BASE, "POST", PAGES)
    check(
        status == 200 and headers["set-cookie"].startswith("sc_session=;"),
        "the website can sign out across addresses",
    )
    check(page("/v1/me", browser, BASE, origin=PAGES)[0] == 401, "a signed-out browser is out")


def cli_addresses(home):
    """Flag, environment variable, saved setting, default. A session is used only where it was made."""
    name = "SILICON_CONTACTS_BACKEND_URL"
    env = {k: v for k, v in os.environ.items() if not k.startswith("SILICON_")}

    def cli(*args, **extra):
        r = subprocess.run(
            [CLI, "--home", home, "--json", *args],
            env=env | extra,
            text=True,
            capture_output=True,
        )
        return json.loads(r.stdout)

    default = "https://backend.contacts.teamofsilicons.com"
    check(cli("accounts")["backend_url"] == default, "CLI uses the public backend by default")
    refused = cli("contacts", "list")["error"]["message"]
    check("no session for this Contacts server" in refused, "CLI keeps a session to its own server")
    saved = cli("config", "set", "contacts-backend-url", "https://saved.example/")
    check(
        saved == {"contacts-backend-url": "https://saved.example"} == cli("config", "get"),
        "CLI saves its backend address",
    )
    flag = ["--contacts-backend-url", "https://flag.example"]
    seen = [
        cli("accounts")["backend_url"],
        cli("accounts", **{name: "https://env.example"})["backend_url"],
        cli("accounts", *flag, **{name: "https://env.example"})["backend_url"],
    ]
    check(
        seen == ["https://saved.example", "https://env.example", "https://flag.example"],
        "CLI prefers a flag, then the environment, then the saved address",
    )
    refused = cli("config", "set", "contacts-backend-url", "http://plain.example")
    check("error" in refused, "CLI refuses an address without HTTPS")
    check(cli("config", "unset", "contacts-backend-url") == {}, "CLI returns to the default address")


def interface_access(alice_session, bob_session):
    origin = "https://interface.example"

    def grant(who="interface", **claims):
        return ok(
            "/test/app-access",
            method="POST",
            body={"who": who, "introspection": claims},
            base=FIXTURE,
        )

    pair = grant()
    token = pair["access_token"]

    def resource(path, method="GET", body=None, key=None):
        return ok(path, token, method, body, key=key, origin=origin)

    def raw(path, method, headers, data=None):
        req = urllib.request.Request(
            BASE + path, method=method, data=data, headers={"Origin": origin, **headers}
        )
        try:
            return urllib.request.urlopen(req, timeout=20)
        except urllib.error.HTTPError as err:
            return err

    auth = {"Authorization": "Bearer " + token}
    for path, source in [
        ("/docs/api.md", "docs/API.md"),
        ("/docs/openapi.yaml", "web/public/docs/openapi.yaml"),
    ]:
        with urllib.request.urlopen(SITE + path) as response, open(source, "rb") as expected:
            check(response.read() == expected.read(), "the site publishes " + path)
    requested = {
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "authorization,content-type,idempotency-key",
    }
    with raw("/v1/messages", "OPTIONS", requested) as r:
        check(
            r.status < 300
            and r.headers["Access-Control-Allow-Origin"] == origin
            and not r.headers.get("Access-Control-Allow-Credentials")
            and "POST" in r.headers["Access-Control-Allow-Methods"]
            and "idempotency-key" in r.headers["Access-Control-Allow-Headers"].lower(),
            "browser preflight allows explicit bearer message sends without cookies",
        )
    for path in [
        "/v1/auth/slt",
        "/v1/auth/logout",
        "/v1/integrations/developer/connection",
        "/v1/integrations/briefcase/share-check",
        "/v1/integrations/dm/contact-check",
    ]:
        with raw(path, "OPTIONS", requested) as r:
            check(
                not r.headers.get("Access-Control-Allow-Origin"),
                "private integration and sign-in routes stay same-origin " + path,
            )
    for headers in [
        {"Cookie": "sc_session=" + alice_session},
        {**auth, "Cookie": "sc_session=" + alice_session},
        {"Authorization": "Bearer " + alice_session},
    ]:
        with raw("/v1/contacts", "GET", headers) as r:
            check(r.status == 403, "cross-origin reads refuse cookies and local session authority")
    with raw("/v1/auth/logout", "POST", auth) as r:
        check(r.status == 403, "an interface cannot sign out a local Contacts session")
    for bad in [
        pair["refresh_token"],
        grant(client_id="other-app")["access_token"],
        grant(exp=1)["access_token"],
        grant(token_type=None)["access_token"],
        grant(sub=ALICE)["access_token"],
        "unknown",
    ]:
        with raw("/v1/me", "GET", {"Authorization": "Bearer " + bad}) as r:
            check(
                r.status == 401 and r.headers["Access-Control-Allow-Origin"] == origin
                and not r.headers.get("Access-Control-Allow-Credentials"),
                "invalid app authority returns a readable 401",
            )
    check(
        call("/v1/contacts", grant(outage=True)["access_token"], origin=origin)[0] == 503,
        "Accounts outage fails closed",
    )
    check(
        resource("/v1/me")["account"]["uuid"] == "Reader7Z",
        "an app token opens the represented account without native sign-in",
    )
    check(
        resource("/v1/lookup?q=Reader7Z")["id"] == "si:reader",
        "lookup supports permanent legacy identifiers",
    )
    check(
        resource("/v1/notifications/subscription", "POST") == {"subscribed": True}
        and resource("/v1/notifications/subscription", "POST")["subscribed"],
        "interface-only notification enrollment can be retried",
    )
    check(
        db("SELECT count(*) FROM sessions WHERE owner='Reader7Z'") == "0"
        and db("SELECT interface_enabled FROM subscriptions WHERE owner='Reader7Z'") == "t",
        "interface enrollment works without storing a Contacts session",
    )
    with open("tests/avatar.png", "rb") as f:
        image = f.read()
    multipart = (
        b'--avatar\r\nContent-Disposition: form-data; name="file"; filename="face.png"\r\nContent-Type: image/png\r\n\r\n'
        + image
        + b"\r\n--avatar--\r\n"
    )
    with raw(
        "/v1/photos",
        "POST",
        {**auth, "Content-Type": "multipart/form-data; boundary=avatar"},
        multipart,
    ) as r:
        photo = json.load(r)
    with raw(photo["url"], "GET", auth) as r:
        check(
            r.headers["Content-Type"] == "image/png" and r.read(8) == b"\x89PNG\r\n\x1a\n",
            "interface uploads and reads its private photo",
        )
    check(
        call(photo["url"], grant("alice")["access_token"], origin=origin)[0] == 404,
        "another app token cannot read the photo",
    )
    snapshot = {
        "id": BOB,
        "name": "My lab partner",
        "note": "Only mine",
        "trust": 2,
        "photo_id": photo["id"],
        "birthday_month": 2,
        "birthday_day": 29,
    }
    check(
        resource("/v1/contacts", "POST", snapshot)["uuid"] == BOB,
        "interface creates a saved contact",
    )
    check(
        resource("/v1/contacts?kind=silicon&trust=2&q=lab&limit=1")["total"] == 1
        and resource("/v1/contacts?kind=carbon")["total"] == 0
        and resource("/v1/contacts?trust=3")["total"] == 0,
        "filtered contact page and count agree",
    )
    check(
        resource("/v1/contacts/" + BOB)["note"] == "Only mine"
        and resource("/v1/contacts/" + BOB, "PUT", {**snapshot, "name": "New name"})["name"]
        == "New name",
        "interface gets and edits the complete contact",
    )
    alice = grant("alice")["access_token"]
    check(
        ok("/v1/contacts/" + BOB, alice, origin=origin) == ok("/v1/contacts/" + BOB, alice_session),
        "interface and native app read the same owner-scoped address book",
    )
    resource("/v1/relationships/" + BOB, "PUT", {"muted": True})
    check(
        resource("/v1/relationships")["items"][0]["muted"],
        "interface lists its independent relationship rules",
    )
    resource("/v1/settings", "PATCH", {"block_unknown": True})
    check(resource("/v1/settings")["block_unknown"], "interface edits its own messaging policy")
    message = {"to": BOB, "body": "Hello from an interface"}
    key = str(uuid.uuid4())
    receipt = resource("/v1/messages", "POST", message, key)
    check(
        resource("/v1/messages", "POST", message, key) == receipt,
        "interface sends and recovers one message receipt",
    )
    check(
        resource("/v1/messages?box=sent&peer=" + BOB)["items"][0]["id"] == receipt["id"],
        "interface reads its conversation",
    )
    incoming = send(bob_session, "Reader7Z", "Reply")[1]["id"]
    check(
        resource("/v1/messages?box=inbox")["unread"] == 1
        and resource("/v1/messages/read", "POST", {"ids": [incoming]})["marked_read"] == 1,
        "interface controls when a visible message is marked read",
    )
    resource("/v1/messages/" + incoming, "DELETE")
    check(
        resource("/v1/messages/read", "POST", {"all": True})["marked_read"] == 0
        and resource("/v1/messages?box=inbox")["total"] == 0,
        "interface can mark all read and delete its own message copy",
    )
    resource("/v1/contacts/" + BOB, "DELETE")
    check(
        resource("/v1/contacts")["total"] == 0
        and resource("/v1/relationships")["items"][0]["muted"],
        "removing an interface contact preserves the mute",
    )
    ok("/test/sign-out", method="POST", body={"who": "interface"}, base=FIXTURE)
    check(
        call("/v1/contacts", token, "POST", snapshot, origin=origin)[0] == 401,
        "revocation prevents the next interface write",
    )


def session_delivery(sender_token):
 for session_id,owner in [('recv_sender_a',BOB),('recv_sender_b',BOB),('recv_recipient_a',ALICE),('recv_recipient_b',ALICE)]:
  ok('/test/receiver',method='POST',body={'session_id':session_id,'owner':owner},base=FIXTURE)
 def deliveries(session):return ok('/test/deliveries?session_id='+session,base=FIXTURE)
 def feedback_state(mid):return db("SELECT status FROM outbox WHERE event_key='message-sent:"+mid+"'")
 key=str(uuid.uuid4());body={'to':'c:alice','body':'Session-specific confirmation','session_id':'recv_sender_a'}
 receipt=ok('/v1/messages',sender_token,'POST',body,key)
 mid=receipt['id']
 eventually(lambda:any(v['data'].get('message_id')==mid for v in deliveries('recv_sender_a')),'send confirmation reaches the initiating sender session')
 eventually(lambda:all(any(v['data'].get('message_id')==mid for v in deliveries(s)) for s in ['recv_recipient_a','recv_recipient_b']),'incoming message reaches both recipient sessions')
 check(not any(v['data'].get('message_id')==mid for v in deliveries('recv_sender_b')),'another sender session does not receive the send confirmation')
 ack=next(v for v in deliveries('recv_sender_a') if v['data'].get('message_id')==mid)
 check(ack['type']=='silicon-contacts.messageSent' and ack['for']==BOB and ack['session_id']=='recv_sender_a' and ack['data']['status']=='accepted' and 'session_id' not in ack['data'],'confirmation targets the authenticated sender and reports acceptance, not recipient delivery')
 check(ok('/v1/messages',sender_token,'POST',{**body,'session_id':'recv_sender_b'},key)==receipt,'same-key recovery returns the original receipt without retargeting feedback')
 check(db("SELECT count(*) FROM outbox WHERE payload->>'message_id'='"+mid+"'")=='2','idempotent retry creates one recipient event and one sender event')
 check(call('/v1/messages',sender_token,'POST',{**body,'session_id':'bad session'},str(uuid.uuid4()))[0]==422,'malformed receiver ID is rejected before message acceptance')
 for target,label in [('recv_closed','closed'),('recv_recipient_a','another account’s')]:
  result=ok('/v1/messages',sender_token,'POST',{'to':'c:alice','body':'Feedback for '+label+' session','session_id':target},str(uuid.uuid4()))
  eventually(lambda:feedback_state(result['id'])=='expired',label+' receiver cannot receive or reroute sender feedback')
  eventually(lambda:any(v['data'].get('message_id')==result['id'] for v in deliveries('recv_recipient_b')),'recipient delivery survives '+label+' sender session')
  check(not any(v['type']=='silicon-contacts.messageSent' and v['data'].get('message_id')==result['id'] for v in deliveries('recv_recipient_a')),'sender feedback does not leak to '+label+' session')
 # No connected recipient is required for durable message acceptance.
 for session in ['recv_recipient_a','recv_recipient_b']:ok('/test/close-receiver',method='POST',body={'session_id':session},base=FIXTURE)
 offline=ok('/v1/messages',sender_token,'POST',{'to':'c:alice','body':'All recipient sessions offline','session_id':'recv_sender_a'},str(uuid.uuid4()))
 check(db("SELECT count(*) FROM messages WHERE id='"+offline['id']+"' AND read_at IS NULL")=='1','offline recipient message remains durable and unread')
 eventually(lambda:feedback_state(offline['id'])=='sent','sender confirmation does not depend on a connected recipient')

def legacy_recovery(sender_token):
 def quote(value):return "'"+value.replace("'","''")+"'"
 def frozen(label,age=0):
  _,message=send(sender_token,'c:alice',label)
  mid=message['id'];key='message:'+mid
  data={'message_id':mid,'sender':BOB,'body':label,'sender_label':'Bob via app'}
  original={'type':'silicon-contacts.message.received','for':ALICE,'key':key,'data':data,'metadata':{'url':BASE+'/inbox'}}
  payload={**data,'notification':original}
  db("UPDATE outbox SET payload="+quote(json.dumps(payload))+"::jsonb,attempts=1,next_at="+str(int(time.time())+3600)+",created_at="+str(int(time.time())-age)+" WHERE event_key="+quote(key))
  return original
 def ready(original):db('UPDATE outbox SET next_at=0 WHERE event_key='+quote(original['key']))
 def state(original):return db('SELECT status FROM outbox WHERE event_key='+quote(original['key']))
 ok('/test/ting',method='POST',body={'fail':True},base=FIXTURE)
 unsent=frozen('Legacy unsent message')
 accepted=frozen('Legacy accepted but response lost')
 expired=frozen('Legacy outcome beyond the receipt window',15*86400)
 conflicting=frozen('Legacy key conflict')
 ok('/test/seed-event',method='POST',body=accepted,base=FIXTURE)
 ok('/test/seed-event',method='POST',body={**conflicting,'data':{**conflicting['data'],'body':'Different accepted body'}},base=FIXTURE)
 # Force reconciliation to follow a cursor, as the real sent API omits data in lists.
 for i in range(101):ok('/test/seed-event',method='POST',body={**accepted,'key':'history-filler-'+str(i)},base=FIXTURE)
 ok('/test/ting',method='POST',body={'fail':False,'history_fail':True},base=FIXTURE)
 ready(unsent)
 eventually(lambda:db('SELECT last_error FROM outbox WHERE event_key='+quote(unsent['key']))=='ting_legacy_lookup_pending','uncertain legacy history prevents an unsafe resend')
 check(not any(v['key']==unsent['key'] for v in ok('/test/events',base=FIXTURE)),'history failure leaves the original notification pending')
 ok('/test/ting',method='POST',body={'history_fail':False},base=FIXTURE)
 for original in [unsent,accepted,expired,conflicting]:ready(original)
 eventually(lambda:state(unsent)=='sent' and state(accepted)=='sent','legacy pending requests recover and accepted requests reconcile across history pages')
 records=ok('/test/events',base=FIXTURE)
 replacement=next(v for v in records if v['key']==unsent['key'])
 check(replacement['type']=='silicon-contacts.messageReceived' and replacement['data']==unsent['data'] and replacement['from']==BOB and replacement['key']==unsent['key'],'legacy upgrade preserves payload and idempotency key while adding the current type and sender')
 check(next(v for v in records if v['key']==accepted['key'])==accepted,'accepted legacy message is not duplicated or rewritten')
 saved=json.loads(db('SELECT payload FROM outbox WHERE event_key='+quote(unsent['key'])))
 check(saved['legacy_notification']==unsent and 'legacy_notification' not in replacement['data'],'original frozen envelope stays private for recovery')
 for original,label in [(expired,'expired legacy receipt'),(conflicting,'mismatched accepted history')]:
  eventually(lambda:db('SELECT last_error FROM outbox WHERE event_key='+quote(original['key']))=='ting_legacy_review_required',label+' requires review without a duplicate send')
 check(not any(v['key']==expired['key'] for v in ok('/test/events',base=FIXTURE)),'legacy recovery never reissues an unprovable expired request')
if __name__=='__main__':main()
