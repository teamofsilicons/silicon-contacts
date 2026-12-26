#!/usr/bin/env python3
"""Install a checksum-verified release on the dedicated Contacts AL2023 host."""
import argparse, base64, fcntl, hashlib, json, os, pwd, re, subprocess, tarfile, time
from pathlib import Path
from urllib.parse import urlsplit, unquote
from urllib.request import urlopen

def backend_host(url):
    """The name this host answers to. Pages are on Vercel, never here."""
    match=re.fullmatch(r'https://([a-z0-9-]+(?:\.[a-z0-9-]+)+)',url)
    if not match:raise ValueError('--backend-url must be an https address without a path')
    return match[1]

def run(*args, **kw):
    kw.setdefault('check',True)
    return subprocess.run(args,**kw)

def write(path, body, mode=0o644):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    path.write_text(body);path.chmod(mode)

def sql(query):
    return run('runuser','-u','postgres','--','psql','-d','postgres','-v','ON_ERROR_STOP=1','-At',input=query,text=True,capture_output=True).stdout.strip()

def install(a):
    if os.geteuid()!=0 or not re.fullmatch(r'[0-9a-f]{40}',a.revision):raise ValueError('Root and full source revision required')
    backend_host(a.backend_url)
    if not re.fullmatch(r'[a-z0-9.-]+',a.bucket) or not re.fullmatch(r'[a-z0-9-]+',a.region):raise ValueError('Invalid bucket or region')
    digest=hashlib.sha256()
    with open(a.archive,'rb') as f:
        for chunk in iter(lambda:f.read(1024*1024),b''):digest.update(chunk)
    if digest.hexdigest()!=a.sha256:raise ValueError('Archive checksum mismatch')
    run('cloud-init','status','--wait')
    release=Path('/opt/contacts/releases')/a.revision
    if release.exists():raise ValueError('Immutable release already exists')
    release.mkdir(parents=True)
    with tarfile.open(a.archive) as t:
        for member in t.getmembers():
            if not (member.isfile() or member.isdir()) or member.name.startswith('/') or '..' in Path(member.name).parts:
                raise ValueError('Unsafe release archive member')
        t.extractall(release)
    if json.loads((release/'build.json').read_text())['revision']!=a.revision:raise ValueError('Source revision mismatch')
    run('chmod','-R','a+rX',str(release))
    run('chmod','755','/opt/contacts','/opt/contacts/releases')
    for user in ['contacts','contacts-caddy']:
        try:pwd.getpwnam(user)
        except KeyError:run('useradd','--system','--home-dir','/var/lib/'+user,'--create-home','--shell','/sbin/nologin',user)
    secret=json.loads(json.loads(subprocess.check_output(['aws','secretsmanager','get-secret-value','--region',a.region,'--secret-id',a.secret]))['SecretString'])
    if any(not secret.get(k) for k in ['DATABASE_URL','CONTACTS_APP_SECRET','CONTACTS_ENCRYPTION_KEY']):raise ValueError('Incomplete runtime secret')
    if len(base64.b64decode(secret['CONTACTS_ENCRYPTION_KEY']))!=32:raise ValueError('Invalid encryption key')
    db=urlsplit(secret['DATABASE_URL'])
    if db.scheme!='postgres' or db.hostname!='127.0.0.1' or db.path!='/contacts' or db.username!='contacts' or not db.password:raise ValueError('Expected dedicated loopback Contacts database')
    # Other addresses have defaults in the program. Add SILICON_<APP>_BACKEND_URL to the secret to change one.
    env={**secret,'CONTACTS_APP_ID':'silicon-contacts','CONTACTS_BIND':'127.0.0.1:8798','SILICON_CONTACTS_BACKEND_URL':a.backend_url,'TING_APP_ID':'ting','RUST_LOG':'info'}
    def quote(value):
        if any(c in value for c in '\r\n\0'):raise ValueError('Invalid environment value')
        return '"'+value.replace('\\','\\\\').replace('"','\\"')+'"'
    write('/etc/contacts/api.env',''.join(k+'='+quote(v)+'\n' for k,v in env.items()),0o600)
    if not Path('/var/lib/pgsql/data/PG_VERSION').exists():run('postgresql-setup','--initdb')
    write('/var/lib/pgsql/data/pg_hba.conf','local all all peer\nhost all all 127.0.0.1/32 scram-sha-256\nhost all all ::1/128 scram-sha-256\n',0o600)
    run('systemctl','enable','--now','postgresql')
    run('systemctl','reload','postgresql')
    if sql("SELECT 1 FROM pg_roles WHERE rolname='contacts'")!='1':
        sql("CREATE ROLE contacts LOGIN PASSWORD '"+unquote(db.password).replace("'","''")+"'")
    if sql("SELECT 1 FROM pg_database WHERE datname='contacts'")!='1':run('runuser','-u','postgres','--','createdb','-O','contacts','contacts')
    backups=Path('/var/lib/contacts/backups');backups.mkdir(exist_ok=True);backups.chmod(0o700)
    stamp=time.strftime('%Y%m%dT%H%M%SZ',time.gmtime())
    backup=backups/(stamp+'.dump')
    with backup.open('wb') as f:run('runuser','-u','postgres','--','pg_dump','-Fc','contacts',stdout=f)
    run('aws','s3','cp',str(backup),f's3://{a.bucket}/backups/predeploy-{stamp}.dump','--region',a.region,'--only-show-errors')
    current=Path('/opt/contacts/current')
    if current.is_symlink():write('/opt/contacts/previous-release',str(current.resolve())+'\n',0o600)
    next_link=Path('/opt/contacts/current.next');next_link.unlink(missing_ok=True);next_link.symlink_to(release);os.replace(next_link,current)
    try:activate(a)
    except Exception:
        run('systemctl','stop','contacts-api','contacts-caddy',check=False)
        print('Activation failed. Services stopped; inspect the schema and pre-deploy backup before recovery.')
        raise

def activate(a):
    run('install','-d','-m','755','/etc/contacts-caddy')
    write('/etc/systemd/system/contacts-api.service','''[Unit]
Description=Silicon Contacts backend
After=network-online.target postgresql.service
Wants=network-online.target
[Service]
User=contacts
Group=contacts
WorkingDirectory=/opt/contacts/current
EnvironmentFile=/etc/contacts/api.env
ExecStartPre=/opt/contacts/current/bin/contacts-api migrate
ExecStart=/opt/contacts/current/bin/contacts-api serve
Restart=on-failure
RestartSec=3
TimeoutStopSec=45
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
UMask=0077
[Install]
WantedBy=multi-user.target
''')
    write('/etc/contacts-caddy/Caddyfile','''{
    email lords@teamofsilicons.com
}
'''+backend_host(a.backend_url)+''' {
    encode zstd gzip
    header Strict-Transport-Security "max-age=31536000"
    reverse_proxy 127.0.0.1:8798
}
''')
    write('/etc/systemd/system/contacts-caddy.service','''[Unit]
Description=Silicon Contacts HTTPS
After=network-online.target
Wants=network-online.target
[Service]
User=contacts-caddy
Group=contacts-caddy
Environment=HOME=/var/lib/contacts-caddy
ExecStart=/opt/contacts/current/bin/caddy run --config /etc/contacts-caddy/Caddyfile --adapter caddyfile
ExecReload=/opt/contacts/current/bin/caddy reload --config /etc/contacts-caddy/Caddyfile --adapter caddyfile
Restart=on-failure
AmbientCapabilities=CAP_NET_BIND_SERVICE
CapabilityBoundingSet=CAP_NET_BIND_SERVICE
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ReadWritePaths=/var/lib/contacts-caddy
[Install]
WantedBy=multi-user.target
''')
    write('/usr/local/sbin/contacts-backup',f'''#!/bin/sh
set -eu
umask 077
stamp=$(date -u +%Y%m%dT%H%M%SZ)
path=/var/lib/contacts/backups/$stamp.dump
runuser -u postgres -- pg_dump -Fc contacts > "$path"
aws s3 cp "$path" s3://{a.bucket}/backups/$stamp.dump --region {a.region} --only-show-errors
find /var/lib/contacts/backups -name '*.dump' -mtime +3 -delete
''',0o700)
    write('/etc/systemd/system/contacts-backup.service','[Unit]\nDescription=Back up Contacts\nAfter=postgresql.service\n[Service]\nType=oneshot\nExecStart=/usr/local/sbin/contacts-backup\n')
    write('/etc/systemd/system/contacts-backup.timer','[Unit]\nDescription=Hourly Contacts backup\n[Timer]\nOnCalendar=hourly\nPersistent=true\n[Install]\nWantedBy=timers.target\n')
    run('/opt/contacts/current/bin/caddy','validate','--config','/etc/contacts-caddy/Caddyfile','--adapter','caddyfile')
    run('systemctl','daemon-reload')
    run('systemctl','enable','--now','contacts-backup.timer')
    run('systemctl','enable','contacts-api','contacts-caddy')
    run('systemctl','restart','contacts-api')
    for _ in range(45):
        try:
            with urlopen('http://127.0.0.1:8798/health',timeout=3) as response:
                if response.status==200:break
        except Exception:pass
        time.sleep(2)
    else:raise RuntimeError('Contacts readiness failed')
    run('systemctl','restart','contacts-caddy')
    print('Contacts installed. Verify public HTTPS and authenticated flows.')

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    for name in ['archive','sha256','revision','secret','bucket','backend-url']:parser.add_argument('--'+name,required=True)
    parser.add_argument('--region',default='us-east-2');args=parser.parse_args();os.umask(0o077)
    with open('/run/lock/contacts-deploy.lock','a+') as lock:
        fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        install(args)
