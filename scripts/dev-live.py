#!/usr/bin/env python3
"""Run Contacts locally against live Accounts and Ting, with the shared agent app receipt.
Contacts data is stored in a separate local database. Accounts sessions are real.
Serve the pages with: SILICON_CONTACTS_URL=http://127.0.0.1:8799 SILICON_CONTACTS_BACKEND_URL=http://127.0.0.1:8808 pnpm dev
"""
import os,json,base64,subprocess
from pathlib import Path
os.chdir(Path(__file__).resolve().parent.parent)
private=Path(os.environ.get('CONTACTS_AGENT_APPS_DIR', str(Path.home()/'.config/silicon/agent/apps')))
receipt=json.loads((private/'silicon-contacts-created.json').read_text())
keyfile=private/'silicon-contacts-encryption-key'
if not keyfile.exists():
 fd=os.open(keyfile,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 with os.fdopen(fd,'w') as f:f.write(base64.b64encode(os.urandom(32)).decode())
env={**os.environ,'DATABASE_URL':'postgres://contacts@127.0.0.1:5468/contacts_live','CONTACTS_BIND':'127.0.0.1:8808','SILICON_CONTACTS_URL':'http://127.0.0.1:8799','SILICON_CONTACTS_BACKEND_URL':'http://127.0.0.1:8808','CONTACTS_APP_SECRET':receipt['app_secret'],'CONTACTS_ENCRYPTION_KEY':keyfile.read_text().strip(),'RUST_LOG':'info'}
subprocess.run(['target/debug/contacts-api','migrate'],env=env,check=True)
os.execve('target/debug/contacts-api',['contacts-api','serve'],env)
