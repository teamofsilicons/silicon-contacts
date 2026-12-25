import json, uuid
from urllib.request import Request,urlopen
from pathlib import Path
import yaml
from jsonschema import Draft202012Validator

base='http://127.0.0.1:18898'
spec=yaml.safe_load(urlopen(base+'/docs/openapi.yaml').read())
token=json.load(urlopen(Request('http://127.0.0.1:18897/test/app-access',data=b'{"who":"interface"}',headers={'Content-Type':'application/json'})))['access_token']
done=set()
peer='11111111-1111-4111-8111-111111111111'
def validate(schema,body):
    Draft202012Validator({'components':spec['components'],**schema}).validate(body)
def op(path,method,body=None,id=None,query='',binary=None):
    desc=spec['paths'][path][method]
    h={'Authorization':'Bearer '+token,'Origin':'http://localhost:19900'}
    payload=None
    if body is not None:
        validate(desc['requestBody']['content']['application/json']['schema'],body)
        h['Content-Type']='application/json'
        payload=json.dumps(body).encode()
    if binary:
        h['Content-Type']='multipart/form-data; boundary=sample'
        payload=b'--sample\r\nContent-Disposition: form-data; name="file"; filename="avatar.png"\r\nContent-Type: image/png\r\n\r\n'+binary+b'\r\n--sample--\r\n'
    if desc['operationId']=='sendMessage':h['Idempotency-Key']=str(uuid.uuid4())
    request_path=path.replace('{id}', id) if id else path
    with urlopen(Request(base+'/v1'+request_path+query,method=method.upper(),data=payload,headers=h)) as r:
        assert r.status==200
        response=desc['responses']['200']
        if '$ref' in response:response=spec['components']['responses'][response['$ref'].split('/')[-1]]
        media=r.headers.get_content_type()
        schema=response['content'][media]['schema']
        if media=='image/png':
            assert r.read(8)==b'\x89PNG\r\n\x1a\n'
            data=None
        else:
            data=json.load(r)
            validate(schema,data)
    done.add(desc['operationId'])
    return data
op('/me','get')
op('/lookup','get',query='?q=c:alice')
op('/contacts','get')
photo=op('/photos','post',binary=Path('tests/avatar.png').read_bytes())
op('/photos/{id}','get',id=photo['id'])
op('/contacts','post',{'id':peer,'name':'Spec example','photo_id':photo['id'],'trust':2})
op('/contacts/{id}','get',id=peer)
op('/contacts/{id}','put',{'name':'Updated','birthday_month':2,'birthday_day':29},id=peer)
op('/relationships/{id}','put',{'muted':True},id=peer)
op('/relationships','get')
op('/settings','patch',{'mute_unknown':True})
op('/settings','get')
op('/notifications/subscription','post')
sent=op('/messages','post',{'to':'si:bobby','body':'Check the documented receipt'})
op('/messages','get',query='?box=sent&limit=1')
op('/messages/read','post',{'ids':[]})
op('/messages/{id}','delete',id=sent['id'])
op('/contacts/{id}','delete',id=peer)
assert len(done)==sum('operationId' in x for path in spec['paths'].values() for x in path.values())
print(len(done),'operations matched real HTTP success responses and supplied request schemas.')
