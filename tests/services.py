"""Loopback-only Accounts and Ting protocol fixtures. No Contacts authentication bypass."""
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse,parse_qs,urlencode,unquote
import json,time,uuid,hashlib,base64,html,threading,copy,os
from datetime import datetime,timezone,timedelta
ACCOUNTS={
 'alice':{'uuid':'11111111-1111-4111-8111-111111111111','id':'c:alice','display_name':'Alice Morgan','kind':'carbon','timezone':'Asia/Kolkata'},
 'bob':{'uuid':'22222222-2222-4222-8222-222222222222','id':'si:bob','display_name':'Bob Assistant','kind':'silicon','timezone':'UTC'},
 'eve':{'uuid':'33333333-3333-4333-8333-333333333333','id':'c:eve','display_name':'Eve Chen','kind':'carbon'},
}
ACCOUNTS['outsider']={'uuid':'44444444-4444-4444-8444-444444444444','id':'c:outsider','display_name':'Not Signed In','pfp_url':'https://accounts.example.test/v1/photos/outsider','kind':'carbon'}
DEFAULT_ACCOUNTS=copy.deepcopy(ACCOUNTS)
DIRECTORY=False
EXPIRE_REFRESH=False
TOKENS={};REFRESH={};CODES={};RECEIPTS={};PROOFS={};EVENTS={};MEMBERS={};SUBS=set();FAIL_TING=False;LOCK=threading.RLock()
def issue(who):
 token='test_access_'+uuid.uuid4().hex;refresh='test_refresh_'+uuid.uuid4().hex
 TOKENS[token]=who;REFRESH[refresh]=who
 MEMBERS.setdefault(who,{'status':'active','granted_scopes':['profile','timezone']})
 return {'access_token':token,'refresh_token':refresh,'expires_in':1800,'access_token_expires_at':(datetime.now(timezone.utc)+timedelta(seconds=1800)).isoformat(),'token_type':'Bearer','account':profile(who)}
def profile(who):return {'pfp_url':'',**ACCOUNTS[who],'status':'active','membership_id':'silicon-contacts:'+ACCOUNTS[who]['uuid'],'version':1}
class Handler(BaseHTTPRequestHandler):
 def log_message(self,*a):pass
 def respond(self,status,value):
  self.send_response(status);self.send_header('content-type','application/json');self.end_headers();self.wfile.write(json.dumps(value).encode())
 def fail(self,status,code):self.respond(status,{'error':{'code':code,'message':code}})
 def do_GET(self):
  u=urlparse(self.path);q=parse_qs(u.query);p=unquote(u.path)
  if p=='/authorize':
   self.send_response(200);self.send_header('content-type','text/html');self.end_headers()
   fields=''.join(f'<input type="hidden" name="{html.escape(k)}" value="{html.escape(v[0])}">' for k,v in q.items())
   self.wfile.write(f'<html><body><h1>Accounts test fixture</h1><form action="/test/authorize">{fields}<label>Account<select name="who"><option value="alice">Alice Morgan</option><option value="bob">Bob Assistant</option></select></label><button>Approve sign-in</button></form></body></html>'.encode());return
  if p=='/test/authorize':
   code='code_'+uuid.uuid4().hex;CODES[code]={'who':q['who'][0],'challenge':q['code_challenge'][0],'redirect':q['redirect_uri'][0]}
   self.send_response(302);self.send_header('location',q['redirect_uri'][0]+'?'+urlencode({'code':code,'state':q['state'][0]}));self.end_headers();return
  if p=='/test/events':return self.respond(200,list(EVENTS.values()))
  if p=='/test/state':return self.respond(200,{'events':len(EVENTS),'subscriptions':len(SUBS),'grants':len(RECEIPTS)})
  if p.startswith('/v1/apps/silicon-contacts/users/'):
   needle=p.rsplit('/',1)[1];who=next((k for k,v in ACCOUNTS.items() if v['uuid']==needle),None)
   return self.respond(200,{**profile(who),**MEMBERS[who]}) if who in MEMBERS else self.fail(404,'user_not_found')
  if p=='/v1/userinfo':
   who=TOKENS.get(self.headers.get('authorization','').removeprefix('Bearer '))
   return self.respond(200,profile(who)) if who else self.fail(401,'invalid_token')
  if p.startswith('/v1/accounts/'):
   needle=p.rsplit('/',1)[1];who=next((k for k,v in ACCOUNTS.items() if v['uuid']==needle or v['id']==needle),None)
   return self.respond(200,{k:v for k,v in profile(who).items() if k in (['uuid','id','kind','status','display_name','pfp_url'] if DIRECTORY else ['uuid','id','kind','status'])}) if who else self.fail(404,'account_not_found')
  self.fail(404,'not_found')
 def do_POST(self):
  global FAIL_TING,EXPIRE_REFRESH,DIRECTORY
  p=urlparse(self.path).path;raw=self.rfile.read(int(self.headers.get('content-length',0)))
  body=json.loads(raw or b'{}') if 'json' in self.headers.get('content-type','') else {k:v[0] for k,v in parse_qs(raw.decode()).items()}
  if p=='/test/reset':
   for store in [TOKENS,REFRESH,CODES,RECEIPTS,PROOFS,EVENTS,MEMBERS,SUBS]:store.clear()
   ACCOUNTS.clear();ACCOUNTS.update(copy.deepcopy(DEFAULT_ACCOUNTS));FAIL_TING=False;EXPIRE_REFRESH=False;DIRECTORY=False
   return self.respond(200,{'ok':True})
  if p=='/test/directory':DIRECTORY=body['enabled'];return self.respond(200,{'ok':True})
  if p=='/test/expire-refresh':EXPIRE_REFRESH=True;return self.respond(200,{'ok':True})
  if p=='/test/ting':FAIL_TING=body['fail'];return self.respond(200,{'ok':True})
  if p=='/test/profile':ACCOUNTS[body['who']].update(body['changes']);return self.respond(200,{'ok':True})
  if p=='/test/member':MEMBERS[body['who']].update(body['changes']);return self.respond(200,{'ok':True})
  if p=='/test/proof':
   token='sap_'+uuid.uuid4().hex;PROOFS[token]={'valid':True,'proof_id':str(uuid.uuid4()),'kind':body.get('kind','user_verification'),'expires_at':'2099-01-01T00:00:00Z','issuing_app':{'app_id':'test-notes'},'receiving_app':{'app_id':body.get('receiving_app','silicon-contacts')},'user':profile(body['who']),'scopes':body['scopes']};return self.respond(200,{'token':token})
  if p=='/test/revoke-proof':PROOFS.pop(body['token'],None);return self.respond(200,{'ok':True})
  if p=='/v1/oauth/token':
   key=self.headers.get('Idempotency-Key');fingerprint=json.dumps(body,sort_keys=True)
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
  if p=='/v1/oauth/introspect':return self.respond(200,{'active':body['token'] in TOKENS,'sub':ACCOUNTS[TOKENS[body['token']]]['uuid'] if body['token'] in TOKENS else None})
  if p=='/v1/oauth/revoke':
   who=TOKENS.pop(body['token'],None)
   for token in list(TOKENS):
    if TOKENS[token]==who:TOKENS.pop(token)
   for token in list(REFRESH):
    if REFRESH[token]==who:REFRESH.pop(token)
   return self.respond(200,{})
  if p=='/v1/proofs/verify':return self.respond(200,PROOFS.get(body['proof_token'],{'valid':False,'expires_at':None}))
  if p in ['/v1/proofs/app-verification','/v1/proofs/user-verification']:return self.respond(200,{'proof_token':'sap_fixture','scopes':body['scopes']})
  if p.endswith('/types'):return self.respond(201,{})
  if p=='/v1/subscriptions':SUBS.add(body['for']);return self.respond(201,{})
  if p=='/v1/tings':
   if FAIL_TING:return self.fail(503,'temporarily_unavailable')
   if body['for'] not in SUBS:return self.fail(403,'not_subscribed')
   if body['key'] in EVENTS and EVENTS[body['key']]!=body:return self.fail(409,'idempotency_conflict')
   EVENTS[body['key']]=body;return self.respond(201,{'accepted':True})
  self.fail(404,'not_found')
if __name__=='__main__':
 print('Accounts and Ting fixtures listening on 127.0.0.1:8797',flush=True)
 ThreadingHTTPServer(('127.0.0.1',int(os.environ.get('CONTACTS_TEST_FIXTURE_PORT','8797'))),Handler).serve_forever()
