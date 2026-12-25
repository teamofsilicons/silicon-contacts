from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.request import Request, urlopen
import json

class Demo(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path == '/grant':
            req = Request('http://127.0.0.1:18897/test/app-access', data=b'{"who":"interface"}', headers={'Content-Type':'application/json'})
            with urlopen(req) as r:
                body = json.dumps({'access_token':json.load(r)['access_token']}).encode()
            media = 'application/json'
        elif self.path == '/':
            media = 'text/html; charset=utf-8'
            body = b'''<!doctype html><html><head><title>Contacts interface browser check</title></head>
<body><main><h1>Standalone Contacts check</h1><p id="status">Checking the API...</p></main>
<script>
(async () => {
  const base = 'http://127.0.0.1:18898';
  const {access_token} = await (await fetch('/grant')).json();
  async function api(path, method='GET', data) {
    const headers = {Authorization:'Bearer '+access_token};
    if (data !== undefined) headers['Content-Type']='application/json';
    const r = await fetch(base+'/v1'+path, {headers,method,body:JSON.stringify(data),credentials:'omit'});
    if (!r.ok) throw Error(method+' '+path+' returned '+r.status);
    return r.json();
  }
  const owner = (await api('/me')).account;
  if (owner.id !== 'si:reader') throw Error('Wrong owner');
  const peer = await api('/lookup?q=c%3Aalice');
  const saved = await api('/contacts', 'POST', {id:peer.uuid,name:'Browser example',trust:2});
  const list = await api('/contacts?kind=carbon&trust=2&q=Browser');
  if (list.items[0].uuid !== saved.uuid) throw Error('Contact missing from filtered list');
  await api('/contacts/'+saved.uuid,'PUT',{name:'Browser edit'});
  if ((await api('/contacts/'+saved.uuid)).name !== 'Browser edit') throw Error('Edit missing');
  await api('/contacts/'+saved.uuid,'DELETE');
  const policy = await api('/settings','PATCH',{});
  const inbox = await api('/messages?limit=1');
  const spec = await fetch(base+'/docs/openapi.yaml',{credentials:'omit'});
  if (!policy.updated || !Array.isArray(inbox.items) || !(await spec.text()).includes('operationId: saveContact')) throw Error('Settings, inbox or spec missing');
  document.querySelector('#status').textContent = 'Passed: identity, lookup, create, filter, edit, remove, settings, inbox and OpenAPI from a separate browser origin.';
})().catch(e => document.querySelector('#status').textContent = 'Failed: '+e.message);
</script></body></html>'''
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type',media)
        self.send_header('Cache-Control','no-store')
        self.end_headers()
        self.wfile.write(body)
    def log_message(self,*values):
        pass

HTTPServer(('127.0.0.1',18900),Demo).serve_forever()
