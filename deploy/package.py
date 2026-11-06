#!/usr/bin/env python3
"""Package a committed native ARM64 API and its static frontend."""
import hashlib, json, os, shutil, subprocess, tarfile
from pathlib import Path

root=Path(__file__).resolve().parent.parent
os.chdir(root)
if subprocess.check_output(['git','status','--porcelain'],text=True).strip():
    raise SystemExit('Commit release source before packaging.')
revision=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
out=root/'artifacts/production';bundle=out/'bundle'
if bundle.exists():shutil.rmtree(bundle)
(bundle/'bin').mkdir(parents=True)
shutil.copy2(root/'target/aarch64-unknown-linux-gnu/release/contacts-api',bundle/'bin/contacts-api')
shutil.copytree(root/'web/dist',bundle/'web')
with tarfile.open(out/'caddy_2.11.7_linux_arm64.tar.gz') as archive:
    archive.extract('caddy',bundle/'bin',filter='data')
shutil.copy2(root/'deploy/install.py',bundle/'install.py')
(bundle/'build.json').write_text(json.dumps({'revision':revision,'architecture':'aarch64'})+'\n')
path=out/(revision+'.tar.gz')
with tarfile.open(path,'w:gz') as archive:
    for item in sorted(bundle.iterdir()):archive.add(item,arcname=item.name)
digest=hashlib.file_digest(path.open('rb'),'sha256').hexdigest()
(out/'release.json').write_text(json.dumps({'revision':revision,'sha256':digest,'archive':path.name})+'\n')
print(json.dumps({'revision':revision,'sha256':digest,'archive':path.name}))
