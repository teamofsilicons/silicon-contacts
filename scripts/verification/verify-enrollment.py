"""Production checks using a fresh test-only Contacts grant in memory."""
import base64, hashlib, json, subprocess, uuid
from pathlib import Path
from urllib import error, parse, request

api='https://contacts.teamofsilicons.com'
accounts='https://accounts.teamofsilicons.com'
origin='https://interface.example'
agent=Path('/Users/codanium/.config/silicon/agent')
expected_owner='si:saket-agents'
checks=[]
def passed(name):
    print('PASS',name,flush=True)
    checks.append(name)

def http(url,method='GET',headers=None,body=None):
    req=request.Request(url,method=method,headers=headers or {},data=body)
    try: response=request.urlopen(req,timeout=35)
    except error.HTTPError as e: response=e
    with response:
        return response.status,response.headers,response.read()

def resource(path,method='GET',body=None,status=200,token=None,headers=None):
    request_headers={'Origin':origin,**(headers or {})}
    if token is not None:request_headers['Authorization']='Bearer '+token
    if body is not None:request_headers['Content-Type']='application/json'
    code,h,raw=http(api+path,method,request_headers,json.dumps(body).encode() if body is not None else None)
    try: data=json.loads(raw)
    except ValueError: data={}
    if code!=status:
        err=data.get('error',{})
        raise RuntimeError(f'{method} {path} expected {status}, received {code} {err.get("code","")}')
    if h.get('Access-Control-Allow-Origin')!='*' or h.get('Access-Control-Allow-Credentials'):
        raise RuntimeError('Unexpected CORS policy for '+path)
    return data

code,_,raw=http('https://apps.teamofsilicons.com/v1/apps/silicon-contacts')
catalog=json.loads(raw)
assert code==200 and catalog['published'] and catalog['interface_api_documentation_url']==api+'/docs/api.md'
for url,local in [(catalog['interface_api_documentation_url'],'docs/API.md'),(api+'/docs/openapi.yaml','web/public/docs/openapi.yaml')]:
    status,headers,body=http(url,headers={'Origin':origin})
    assert status==200 and body==Path(local).read_bytes() and headers.get('Access-Control-Allow-Origin')=='*'
    passed('Published '+local+' matches the release')
status,headers,_=http(api+'/v1/messages','OPTIONS',{'Origin':origin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type,idempotency-key'})
assert status in (200,204) and headers.get('Access-Control-Allow-Origin')=='*' and 'idempotency-key' in headers['Access-Control-Allow-Headers'].lower() and not headers.get('Access-Control-Allow-Credentials')
passed('Browser send preflight')
status,_,raw=http(api+'/v1/contacts')
assert status==401
passed('Anonymous address book refused')
config=json.loads((agent/'apps/silicon-contacts-created.json').read_text())
basic=base64.b64encode(('silicon-contacts:'+config['app_secret']).encode()).decode()
def oauth(path,values):
    return http(accounts+'/v1/oauth/'+path,'POST',{'Authorization':'Basic '+basic,'Content-Type':'application/x-www-form-urlencoded','Idempotency-Key':str(uuid.uuid4())},parse.urlencode(values).encode())
slt=subprocess.check_output(['/Users/codanium/.apps/bin/silicon-accounts','--home',str(agent/'home'),'login','--app','silicon-contacts'],text=True).strip()
assert slt.startswith('slt_') and '\n' not in slt, 'Unexpected Accounts SLT response'
code,_,raw=oauth('token',{'slt':slt,'grant_type':'urn:silicon:params:oauth:grant-type:slt'})
if code!=200: raise RuntimeError('App credential exchange returned '+str(code))
pair=json.loads(raw)
access=pair['access_token']
assert pair['account']['id']==expected_owner
def own(path,method='GET',body=None,status=200):
    return resource(path,method,body,status,access)


import time
before=int(time.time())-2
try:
    assert own('/v1/notifications/subscription','POST') == {'subscribed':True}
    assert own('/v1/notifications/subscription','POST') == {'subscribed':True}
    passed('Production Ting enrollment for the already subscribed shared Silicon and idempotent repeat')
finally:
    end=int(time.time())+2
    assert oauth('revoke',{'token':access})[0]==200
    Path('artifacts/production/enrollment-interval.json').write_text(json.dumps([before,end]))
