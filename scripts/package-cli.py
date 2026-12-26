#!/usr/bin/env python3
"""Build a native Silicon Apps CLI archive and verify discovery on the execution host."""
import argparse
import gzip
import hashlib
import io
import json
import os
from pathlib import Path
import platform
import subprocess
import tarfile
import tempfile
import tomllib

ROOT = Path(__file__).resolve().parents[1]
TARGETS = {
    "linux-x86_64": "x86_64-unknown-linux-gnu",
    "linux-aarch64": "aarch64-unknown-linux-gnu",
    "macos-aarch64": "aarch64-apple-darwin",
    "macos-x86_64": "x86_64-apple-darwin",
    "windows-x86_64": "x86_64-pc-windows-msvc",
    "windows-aarch64": "aarch64-pc-windows-msvc",
}


def native_target():
    system = {"Darwin": "macos", "Windows": "windows", "Linux": "linux"}.get(platform.system())
    machine = {"arm64": "aarch64", "aarch64": "aarch64", "AMD64": "x86_64", "x86_64": "x86_64"}.get(platform.machine())
    target = f"{system}-{machine}"
    if target not in TARGETS:
        raise RuntimeError("Unsupported build host. Pass a supported --target and cross compiler.")
    return target


def verify(binary, version):
    with tempfile.TemporaryDirectory(prefix="contacts-discovery-") as home:
        env = {k: v for k, v in os.environ.items() if not k.startswith(("CONTACTS_", "SILICON_"))}
        env.update({"SILICON_HOME": home, "SILICON_CONTACTS_BACKEND_URL": "http://127.0.0.1:1"})
        results = {}
        for command in [["--version"], ["--help"], ["accounts", "--json"], ["login", "status", "--json"], ["contacts", "--help"]]:
            result = subprocess.run([str(binary), *command], env=env, text=True, encoding="utf-8",
                capture_output=True, check=True, timeout=15)
            results[" ".join(command)] = result.stdout
        if version not in results["--version"]:
            raise RuntimeError("Executable version does not match package version.")
        if json.loads(results["accounts --json"]).get("app_id") != "silicon-contacts":
            raise RuntimeError("accounts --json did not identify silicon-contacts.")
        if json.loads(results["login status --json"]).get("authenticated") is not False:
            raise RuntimeError("Clean-home login status must report authenticated: false.")
        return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", choices=TARGETS)
    parser.add_argument("--binary", type=Path, help="Package an existing target binary")
    parser.add_argument("--output", type=Path, default=ROOT / "dist")
    args = parser.parse_args()
    target = args.target or native_target()
    version = tomllib.loads((ROOT / "Cargo.toml").read_text())["workspace"]["package"]["version"]
    executable = "silicon-contacts" + (".exe" if target.startswith("windows-") else "")
    binary = args.binary
    if binary is None:
        subprocess.run(["cargo", "build", "--locked", "--release", "--target", TARGETS[target],
                        "-p", "silicon-contacts-cli"], cwd=ROOT, check=True)
        binary = ROOT / "target" / TARGETS[target] / "release" / executable
    binary = binary.resolve(strict=True)
    results = verify(binary, version) if target == native_target() else None
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    archive = output / f"silicon-contacts-{version}-{target}.tar.gz"
    manifest = f"schema_version: 1\napp_id: silicon-contacts\nversion: {version}\ncommand: silicon-contacts\ntargets:\n  {target}:\n    binary: bin/{executable}\n"
    files = {"apps.yaml": (manifest.encode(), 0o644), f"bin/{executable}": (binary.read_bytes(), 0o755)}
    # Only what a user of the CLI needs: the records of past deployments name servers.
    docs = [ROOT / "docs" / name for name in ("API.md", "TING_SESSIONS.md", f"RELEASE_CLI_{version}.md")]
    for path in [ROOT / "README.md", *docs]:
        files[path.relative_to(ROOT).as_posix()] = (path.read_bytes(), 0o644)
    with archive.open("wb") as raw, gzip.GzipFile(fileobj=raw, mode="wb", filename="", mtime=0) as compressed:
        with tarfile.open(fileobj=compressed, mode="w", format=tarfile.USTAR_FORMAT) as bundle:
            for name, (body, mode) in sorted(files.items()):
                info = tarfile.TarInfo(name)
                info.size, info.mode, info.mtime = len(body), mode, 0
                info.uid, info.gid, info.uname, info.gname = 0, 0, "", ""
                bundle.addfile(info, io.BytesIO(body))
    digest = hashlib.sha256(archive.read_bytes()).hexdigest()
    archive.with_name(archive.name + ".sha256").write_text(f"{digest}  {archive.name}\n")
    revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=ROOT, text=True).strip()
    dirty = bool(subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True).strip())
    evidence = {"target": target, "version": version, "source_commit": revision, "source_dirty": dirty,
                "sha256": digest, "native_verified": results is not None, "commands": results}
    archive.with_name(archive.name + ".verification.json").write_text(json.dumps(evidence, indent=2) + "\n")
    print(f"{archive}\nSHA-256: {digest}\nNative discovery verified: {results is not None}")


if __name__ == "__main__":
    main()
