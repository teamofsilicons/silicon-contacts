"""Loopback-only Accounts and Ting protocol fixtures. No Contacts authentication bypass."""
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse,parse_qs,urlencode,unquote
import json,time,uuid,hashlib,base64,html,threading,copy,re,os
from datetime import datetime,timezone,timedelta
ACCOUNTS={
 'alice':{'uuid':'11111111-1111-4111-8111-111111111111','id':'c:alice','display_name':'Alice Morgan','kind':'carbon','timezone':'Asia/Kolkata'},
 'bob':{'uuid':'22222222-2222-4222-8222-222222222222','id':'si:bob','display_name':'Bob Assistant','kind':'silicon','timezone':'UTC'},
 'eve':{'uuid':'33333333-3333-4333-8333-333333333333','id':'c:eve','display_name':'Eve Chen','kind':'carbon'},
}
ACCOUNTS['outsider']={'uuid':'44444444-4444-4444-8444-444444444444','id':'c:outsider','display_name':'Not Signed In','pfp_url':'https://accounts.example.test/v1/photos/outsider','kind':'carbon'}
ACCOUNTS['interface']={'uuid':'Reader7Z','id':'si:reader','display_name':'Interface Reader','kind':'silicon'}
DEFAULT_ACCOUNTS=copy.deepcopy(ACCOUNTS)
DIRECTORY=False
EXPIRE_REFRESH=False
INTROSPECTION={}
APPS={} # Access tokens that belong to another app than Contacts.
TOKENS={};REFRESH={};CODES={};RECEIPTS={};PROOFS={};EVENTS={};MEMBERS={};SUBS=set();TYPES={};RECEIVERS={};DELIVERIES={};FAIL_TING=False;FAIL_HISTORY=False;LOCK=threading.RLock()
# How long a token lasts, how long Accounts takes to answer, and which exchanges it is working on.
LIFE=1800;SLOW=0;BUSY=set()
# DOWN: Accounts answers nothing. Without FEED it only does not tell anybody who signed out.
DOWN=False;FEED=True
# The accounts that signed out, in order, and how many of them each listener has acknowledged.
SIGNED_OUT=[];LISTENERS={};NEWS=threading.Condition()
# Every notification and subscription that was accepted, repeated ones too, and which copy of Contacts sent it.
HANDOFFS=[]
# Every proof Contacts asked for to use with Ting, and those that Ting refuses from now on.
APP_PROOFS=[];REFUSED=set()
# How often each call of Accounts was used, and how many people were asked about.
ASKED={}
def asked(what,n=1):
 with LOCK:ASKED[what]=ASKED.get(what,0)+n
def valid_type(name):return isinstance(name,str) and re.fullmatch(r'silicon-contacts\.[A-Za-z0-9]+',name) is not None
def matches_schema(value,schema):
 # The fixture implements the JSON Schema keywords used by Contacts' catalog.
 # Unknown keywords fail rather than silently weakening the contract.
 if isinstance(schema,bool):return schema
 if set(schema)-{'type','properties','required','additionalProperties','minLength','minimum','pattern','enum'}:return False
 if 'enum' in schema and value not in schema['enum']:return False
 types=schema.get('type',[]);types=[types] if isinstance(types,str) else types
 kind='null' if value is None else 'boolean' if isinstance(value,bool) else 'integer' if isinstance(value,int) else 'string' if isinstance(value,str) else 'object' if isinstance(value,dict) else 'array'
 if types and kind not in types:return False
 if isinstance(value,dict):
  props=schema.get('properties',{})
  if any(k not in value for k in schema.get('required',[])):return False
  if schema.get('additionalProperties') is False and set(value)-set(props):return False
  if any(not matches_schema(v,props[k]) for k,v in value.items() if k in props):return False
 if isinstance(value,str) and (len(value)<schema.get('minLength',0) or ('pattern' in schema and not re.search(schema['pattern'],value))):return False
 if kind=='integer' and value<schema.get('minimum',value):return False
 return True
# Access tokens are signed like the real ones (Ed25519, RFC 8032). Python has no signatures of its own.
P=2**255-19;ORDER=2**252+27742317777372353535851937790883648493;TWICE_D=-2*121665*pow(121666,-1,P)%P
X=15112221349535400772501151409588531511454012693041857206046113283949847762202;Y=4*pow(5,-1,P)%P
def plus(a,b):
 u=(a[1]-a[0])*(b[1]-b[0])%P;v=(a[1]+a[0])*(b[1]+b[0])%P;w=a[3]*b[3]*TWICE_D%P;z=2*a[2]*b[2]%P
 e,f,g,h=v-u,z-w,z+w,v+u;return e*f%P,g*h%P,f*g%P,e*h%P
def times(n):
 result=(0,1,1,0);point=(X,Y,1,X*Y%P)
 while n:
  if n&1:result=plus(result,point)
  point=plus(point,point);n>>=1
 x,y,z,_=result;z=pow(z,-1,P);return (y*z%P|(x*z%P&1)<<255).to_bytes(32,'little')
def number(*parts):return int.from_bytes(hashlib.sha512(b''.join(parts)).digest(),'little')
SEED=hashlib.sha512(b'only for the tests of Contacts').digest()
SECRET=int.from_bytes(SEED[:32],'little')&(2**254-8)|2**254;PUBLIC=times(SECRET)
def sign(message):
 r=number(SEED[32:],message)%ORDER;start=times(r)
 return start+((r+number(start,PUBLIC,message)*SECRET)%ORDER).to_bytes(32,'little')
def b64(data):return base64.urlsafe_b64encode(data).decode().rstrip('=')
ISSUER='https://accounts.example.test'
def access_token(who,app,expires):
 account=ACCOUNTS[who];now=int(time.time())
 claims={'iss':ISSUER,'aud':app,'sub':account['uuid'],'iat':now,'nbf':now,'exp':expires,'jti':uuid.uuid4().hex,'kind':account['kind'],'id':account['id'],'mid':app+':'+account['uuid'],'fid':str(uuid.uuid4()),'scope':'profile timezone'}
 signed='.'.join(b64(json.dumps(part).encode()) for part in [{'typ':'JWT','alg':'EdDSA','kid':'test-1'},claims])
 return signed+'.'+b64(sign(signed.encode()))
def expiry(token):
 claims=token.split('.')[1];return json.loads(base64.urlsafe_b64decode(claims+'='*(-len(claims)%4)))['exp']
def signed_out(who):
 with NEWS:SIGNED_OUT.append(ACCOUNTS[who]['uuid']);NEWS.notify_all()
def issue(who,app='silicon-contacts',expires=None):
 token=access_token(who,app,expires or int(time.time())+LIFE);refresh='sar_'+uuid.uuid4().hex
 TOKENS[token]=who;REFRESH[refresh]=who
 MEMBERS.setdefault(who,{'status':'active','granted_scopes':['profile','timezone']})
 return {'access_token':token,'refresh_token':refresh,'expires_in':LIFE,'access_token_expires_at':(datetime.now(timezone.utc)+timedelta(seconds=LIFE)).isoformat(),'token_type':'Bearer','account':profile(who)}
def profile(who):return {'pfp_url':'',**ACCOUNTS[who],'status':'active','membership_id':'silicon-contacts:'+ACCOUNTS[who]['uuid'],'version':1}
def summary(needle):
 who=next((k for k,v in ACCOUNTS.items() if v['uuid']==needle or v['id']==needle),None)
 return who and {k:v for k,v in profile(who).items() if k in (['uuid','id','kind','status','display_name','pfp_url'] if DIRECTORY else ['uuid','id','kind','status'])}
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def respond(self,status,value):
  self.send_response(status);self.send_header('content-type','application/json');self.end_headers();self.wfile.write(json.dumps(value).encode())
 def fail(self,status,code):self.respond(status,{'error':{'code':code,'message':code}})
 def down(self,p):
  # Ting has the same address here, and goes on.
  if DOWN and not p.startswith(('/test/','/v1/tings','/v1/subscriptions','/v1/sent/')) and not p.endswith('/types'):
   self.fail(503,'unavailable');return True
 def stream(self,q):
  """Tells one listener which accounts signed out, until the feed closes or the listener is gone."""
  def send(event,data=None,n=None):self.wfile.write((event if data is None else f'event: {event}\ndata: {json.dumps(data)}\n'+(f'id: {n}\n' if n is not None else '')+'\n').encode())
  if not FEED:return self.fail(503,'unavailable')
  name=q['receiver'][0];new=name not in LISTENERS;at=LISTENERS.setdefault(name,len(SIGNED_OUT));at=max(at,int(q.get('after',[0])[0]));ready=False
  self.send_response(200);self.send_header('content-type','text/event-stream');self.end_headers()
  try:
   send(': connected\nretry: 5000\n\n')
   if new:send('reset',{},at)
   while FEED and not DOWN:
    for n,account in enumerate(SIGNED_OUT[at:],at+1):send('signed_out',{'account_uuid':account},n);at=n
    if not ready:send('ready',{});ready=True
    with NEWS:quiet=len(SIGNED_OUT)==at and FEED and not DOWN and not NEWS.wait(15)
    if quiet:send(': heartbeat\n\n')
  except OSError:pass
 def do_GET(self):
  u=urlparse(self.path);q=parse_qs(u.query);p=unquote(u.path)
  if self.down(p):return
  if p=='/v1/events/stream':return self.stream(q) if q['feed']==['sign_outs'] and self.headers.get('authorization','').startswith('Basic ') else self.fail(403,'forbidden')
  if p=='/.well-known/jwks.json':return self.respond(200,{'keys':[{'kty':'OKP','crv':'Ed25519','alg':'EdDSA','use':'sig','kid':'test-1','x':b64(PUBLIC)}]})
  if p=='/.well-known/openid-configuration':
   at='http://'+self.headers['host']
   return self.respond(200,{'issuer':ISSUER,'authorization_endpoint':at+'/authorize','token_endpoint':at+'/v1/oauth/token','jwks_uri':at+'/.well-known/jwks.json'})
  if p=='/authorize':
   self.send_response(200);self.send_header('content-type','text/html');self.end_headers()
   fields=''.join(f'<input type="hidden" name="{html.escape(k)}" value="{html.escape(v[0])}">' for k,v in q.items())
   self.wfile.write(f'<html><body><h1>Accounts test fixture</h1><form action="/test/authorize">{fields}<label>Account<select name="who"><option value="alice">Alice Morgan</option><option value="bob">Bob Assistant</option></select></label><button>Approve sign-in</button></form></body></html>'.encode());return
  if p=='/test/authorize':
   code='code_'+uuid.uuid4().hex;CODES[code]={'who':q['who'][0],'challenge':q['code_challenge'][0],'redirect':q['redirect_uri'][0]}
   self.send_response(302);self.send_header('location',q['redirect_uri'][0]+'?'+urlencode({'code':code,'state':q['state'][0]}));self.end_headers();return
  if p=='/test/handoffs':return self.respond(200,HANDOFFS)
  if p=='/test/asked':
   with LOCK:v=dict(ASKED);ASKED.clear()
   return self.respond(200,v)
  if p=='/test/events':return self.respond(200,list(EVENTS.values()))
  if p=='/test/types':return self.respond(200,list(TYPES.values()))
  if p=='/test/deliveries':return self.respond(200,DELIVERIES.get(q['session_id'][0],[]))
  if p=='/test/state':return self.respond(200,{'events':len(EVENTS),'subscriptions':len(SUBS),'grants':len(RECEIPTS),'proofs':[p['scopes'] for p in APP_PROOFS]})
  if p.startswith('/v1/apps/silicon-contacts/users/'):
   asked('user')
   needle=p.rsplit('/',1)[1];who=next((k for k,v in ACCOUNTS.items() if v['uuid']==needle),None)
   return self.respond(200,{**profile(who),**MEMBERS[who]}) if who in MEMBERS else self.fail(404,'user_not_found')
  if p=='/v1/userinfo':
   asked('userinfo');token=self.headers.get('authorization','').removeprefix('Bearer ');who=TOKENS.get(token)
   if not who:return self.fail(401,'invalid_token')
   uuid_=ACCOUNTS[who]['uuid'];return self.respond(200,{**profile(who),'sub':uuid_,'membership_id':APPS.get(token,'silicon-contacts')+':'+uuid_})
  if p.startswith('/v1/accounts/'):
   time.sleep(SLOW);asked('lookup');asked('people');found=summary(p.rsplit('/',1)[1])
   return self.respond(200,found) if found else self.fail(404,'account_not_found')
  self.fail(404,'not_found')
 def accepted(self,what):HANDOFFS.append({'what':what,'from':self.client_address[0]})
 def exchange(self,body,key,fingerprint):
  global EXPIRE_REFRESH
  with LOCK:
   if key in RECEIPTS:
    f,v=RECEIPTS[key]
    return self.respond(200,v) if f==fingerprint else self.fail(409,'idempotency_conflict')
   if 'code' in body:
    c=CODES.get(body['code']);challenge=base64.urlsafe_b64encode(hashlib.sha256(body.get('code_verifier','').encode()).digest()).decode().rstrip('=')
    if not c or c['challenge']!=challenge or c['redirect']!=body.get('redirect_uri'):return self.fail(400,'invalid_grant')
    who=c['who'];del CODES[body['code']]
   elif 'refresh_token' in body:who=REFRESH.pop(body['refresh_token'],None)
   else:who=body.get('slt','').removeprefix('slt_test_')
   if who not in ACCOUNTS:return self.fail(400,'invalid_grant')
   v=issue(who)
   if EXPIRE_REFRESH and 'refresh_token' in body:
    v['access_token_expires_at']='2020-01-01T00:00:00Z';EXPIRE_REFRESH=False
   RECEIPTS[key]=(fingerprint,v);return self.respond(200,v)
 def do_POST(self):
  global FAIL_TING,FAIL_HISTORY,EXPIRE_REFRESH,DIRECTORY,LIFE,SLOW,DOWN,FEED
  p=urlparse(self.path).path;raw=self.rfile.read(int(self.headers.get('content-length',0)))
  body=json.loads(raw or b'{}') if 'json' in self.headers.get('content-type','') else {k:v[0] for k,v in parse_qs(raw.decode()).items()}
  if self.down(p):return
  if p=='/test/reset':
   for store in [TOKENS,APPS,ASKED,REFRESH,INTROSPECTION,CODES,RECEIPTS,PROOFS,EVENTS,MEMBERS,SUBS,RECEIVERS,DELIVERIES,HANDOFFS]:store.clear()
   ACCOUNTS.clear();ACCOUNTS.update(copy.deepcopy(DEFAULT_ACCOUNTS));FAIL_TING=False;FAIL_HISTORY=False;EXPIRE_REFRESH=False;DIRECTORY=False;LIFE=1800;SLOW=0;DOWN=False;FEED=True
   return self.respond(200,{'ok':True})
  if p=='/test/accounts':
   with NEWS:LIFE=body.get('life',LIFE);SLOW=body.get('slow',SLOW);DOWN=body.get('down',DOWN);FEED=body.get('feed',FEED);NEWS.notify_all()
   return self.respond(200,{'ok':True})
  if p=='/test/directory':DIRECTORY=body['enabled'];return self.respond(200,{'ok':True})
  if p=='/test/expire-refresh':EXPIRE_REFRESH=True;return self.respond(200,{'ok':True})
  if p=='/test/ting':FAIL_TING=body.get('fail',FAIL_TING);FAIL_HISTORY=body.get('history_fail',FAIL_HISTORY);return self.respond(200,{'ok':True})
  if p=='/test/refuse-proofs':REFUSED.update(x['proof_token'] for x in APP_PROOFS);return self.respond(200,{'ok':True})
  if p=='/test/seed-event':EVENTS[body['key']]=body;return self.respond(200,{'ok':True})
  if p=='/test/receiver':RECEIVERS[body['session_id']]=body['owner'];DELIVERIES.setdefault(body['session_id'],[]);return self.respond(200,{'ok':True})
  if p=='/test/close-receiver':RECEIVERS.pop(body['session_id'],None);return self.respond(200,{'ok':True})
  if p=='/test/profile':ACCOUNTS[body['who']].update(body['changes']);return self.respond(200,{'ok':True})
  if p=='/test/app-access':
   claims=body.get('introspection',{});pair=issue(body['who'],body.get('app',claims.get('client_id','silicon-contacts')),claims.get('exp'))
   INTROSPECTION[pair['access_token']]=claims
   if 'app' in body:APPS[pair['access_token']]=body['app'];INTROSPECTION[pair['access_token']]={'client_id':body['app']}
   return self.respond(200,pair)
  if p=='/test/people':
   # Many made-up people, for lists.
   for n in range(body['count']):ACCOUNTS[f'crowd{n}']={'uuid':str(uuid.uuid5(uuid.NAMESPACE_OID,f'crowd{n}')),'id':f'c:crowd{n}','display_name':f'Person {n}','kind':'carbon'}
   return self.respond(200,[ACCOUNTS[f'crowd{n}']['uuid'] for n in range(body['count'])])
  if p=='/test/member':MEMBERS[body['who']].update(body['changes']);return self.respond(200,{'ok':True})
  if p=='/test/proof':
   token='sap_'+uuid.uuid4().hex;PROOFS[token]={'valid':True,'proof_id':str(uuid.uuid4()),'kind':body.get('kind','user_verification'),'expires_at':'2099-01-01T00:00:00Z','issuing_app':{'app_id':body.get('issuing_app','test-notes')},'receiving_app':{'app_id':body.get('receiving_app','silicon-contacts')},'user':profile(body['who']) if body.get('kind') != 'app_verification' else None,'scopes':body['scopes']};return self.respond(200,{'token':token})
  if p=='/test/sign-out':
   # Accounts ended this account's sessions, and only its feed says so.
   for store in [TOKENS,REFRESH]:
    for token in [t for t,w in store.items() if w==body['who']]:store.pop(token)
   signed_out(body['who']);return self.respond(200,{'ok':True})
  if p=='/v1/events/ack':
   LISTENERS[body['receiver']]=max(body['id'],LISTENERS.get(body['receiver'],0));self.send_response(204);self.end_headers();return
  if p=='/test/revoke-proof':PROOFS.pop(body['token'],None);return self.respond(200,{'ok':True})
  if p=='/v1/oauth/token':
   key=self.headers.get('Idempotency-Key');fingerprint=json.dumps(body,sort_keys=True)
   with LOCK:
    if key in BUSY:return self.fail(409,'refresh_in_progress' if 'refresh_token' in body else 'exchange_in_progress')
    if key:BUSY.add(key)
   try:time.sleep(SLOW);return self.exchange(body,key,fingerprint)
   finally:BUSY.discard(key)
  if p=='/v1/accounts/lookup':
   needles=body['accounts'];time.sleep(SLOW);asked('lookup');asked('people',len(needles))
   if not 1<=len(needles)<=100:return self.fail(422,'validation_failed')
   answers=[(needle,summary(needle)) for needle in needles]
   return self.respond(200,{'items':[{'query':needle,**({'account':found} if found else {'error':{'code':'account_not_found','message':'account_not_found'}})} for needle,found in answers]})
  if p=='/v1/oauth/introspect':
   asked('introspect')
   time.sleep(SLOW)
   token=body['token'];who=TOKENS.get(token) or REFRESH.get(token)
   if not who:return self.respond(200,{'active':False})
   claims={'active':True,'token_type':'access_token' if token in TOKENS else 'refresh_token','client_id':'silicon-contacts','sub':ACCOUNTS[who]['uuid'],'exp':expiry(token) if token in TOKENS else int(time.time())+86400,**INTROSPECTION.get(token,{})}
   if claims.get('outage'):return self.fail(503,'unavailable')
   if claims['exp']<=time.time():return self.respond(200,{'active':False})
   return self.respond(200,claims)
  if p=='/v1/oauth/revoke':
   who=TOKENS.pop(body['token'],None)
   for token in list(TOKENS):
    if TOKENS[token]==who:TOKENS.pop(token)
   for token in list(REFRESH):
    if REFRESH[token]==who:REFRESH.pop(token)
   if who:signed_out(who)
   return self.respond(200,{})
  if p=='/v1/proofs/verify':asked('proof');return self.respond(200,PROOFS.get(body['proof_token'],{'valid':False,'expires_at':None}))
  if p in ['/v1/proofs/app-verification','/v1/proofs/user-verification']:
   issued={'proof_token':'sap_'+uuid.uuid4().hex,'expires_at':(datetime.now(timezone.utc)+timedelta(seconds=body['access_ttl_seconds'])).isoformat(),'scopes':body['scopes']}
   if p.endswith('app-verification'):APP_PROOFS.append(issued)
   return self.respond(201,issued)
  if self.headers.get('authorization','').removeprefix('Bearer ') in REFUSED:return self.fail(403,'permission_denied')
  if p.endswith('/types'):
   if not valid_type(body.get('type')) or not isinstance(body.get('schema'),(dict,bool)) or not body.get('description'):return self.fail(422,'invalid_request')
   if body['type'] in TYPES:return self.respond(200,TYPES[body['type']]) if TYPES[body['type']]==body else self.fail(409,'type_exists')
   TYPES[body['type']]=body;return self.respond(201,{})
  if p=='/v1/subscriptions':self.accepted('subscription:'+body['for']);SUBS.add(body['for']);return self.respond(201,{})
  if p=='/v1/sent/query':
   if FAIL_HISTORY:return self.fail(503,'temporarily_unavailable')
   if 'type' in body and not valid_type(body['type']):return self.fail(422,'invalid_request')
   events=[{**v,'id':'msg_'+hashlib.sha256(k.encode()).hexdigest()} for k,v in reversed(list(EVENTS.items()))]
   if 'id' in body:
    event=next((v for v in events if v['id']==body['id']),None)
    return self.respond(200,event) if event else self.fail(404,'not_found')
   events=[v for v in events if v['for']==body['for'] and ('type' not in body or v['type']==body['type'])]
   start=int(body.get('cursor',0));end=start+body['limit']
   return self.respond(200,{'items':[{k:v for k,v in event.items() if k not in ['data','metadata']} for event in events[start:end]],'next_cursor':str(end) if end<len(events) else None})
  if p=='/v1/tings':
   if FAIL_TING:return self.fail(503,'temporarily_unavailable')
   if not valid_type(body.get('type')):return self.fail(422,'invalid_request')
   if body['key'] in EVENTS and EVENTS[body['key']]!=body:return self.fail(409,'idempotency_conflict')
   if body['key'] in EVENTS:self.accepted(body['key']);return self.respond(200,{'accepted':True})
   if 'session_id' in body and RECEIVERS.get(body['session_id'])!=body['for']:return self.fail(409,'session_gone')
   if body['for'] not in SUBS:return self.fail(403,'not_subscribed')
   if body['type'] not in TYPES:return self.fail(404,'not_found')
   if not matches_schema(body['data'],TYPES[body['type']]['schema']):return self.fail(422,'invalid_request')
   EVENTS[body['key']]=body;self.accepted(body['key'])
   for session_id,owner in list(RECEIVERS.items()):
    if owner==body['for'] and ('session_id' not in body or body['session_id']==session_id):DELIVERIES[session_id].append(body)
   return self.respond(201,{'accepted':True})
  self.fail(404,'not_found')
if __name__=='__main__':
 print('Accounts and Ting fixtures listening on port 8797',flush=True)
 ThreadingHTTPServer((os.environ.get('CONTACTS_TEST_FIXTURE_HOST','127.0.0.1'),int(os.environ.get('CONTACTS_TEST_FIXTURE_PORT','8797'))),Handler).serve_forever()
