"""화면 묶음 실시간 업데이트(OTA) 서버 쪽 도구. desk 의 venv-api 파이썬(cryptography 설치됨)으로 돌린다.

  keygen   --secrets DIR                       서명 키 한 쌍을 만든다(이미 있으면 그대로). 개인키는 DIR/ota-private.pem 에만 두고, 공개키(SPKI base64)만 출력한다.
  publish  --dir D --secrets S --zip Z --version V --min-native N [--keep 3]
                                               묶음을 D/bundles/V.zip 으로 넣고 sha256·크기를 재서 latest.json 을 서명해 갱신. 최근 3개만 보관.
  rollback --dir D --secrets S [--to V]        latest.json 을 이전(또는 지정) 묶음으로 다시 서명. 앱은 다음 확인 때 그 묶음으로 바뀐다.
  status   --dir D                             지금 가리키는 묶음과 보관 중인 묶음.

latest.json = {"payload": base64(JSON), "sig": base64(r||s, ECDSA P-256 SHA-256)}. 앱(web/native/ota.js)이 공개키로 검사한다.
개인키는 어디에도 출력하지 않는다. https 주소는 --base 로 정한다(기본 https://liplab.app/app-update).
"""
from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import shutil
import sys
import time
from pathlib import Path

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature

PRIV = "ota-private.pem"
VERSION_RE = re.compile(r"^(?!\.)[0-9A-Za-z._-]{1,64}$")  # 점으로 시작하는 이름(.., .hidden)은 거부


def b64(b: bytes) -> str:
    return base64.b64encode(b).decode("ascii")


def load_key(secrets: Path) -> ec.EllipticCurvePrivateKey:
    key = serialization.load_pem_private_key((secrets / PRIV).read_bytes(), password=None)
    if not isinstance(key, ec.EllipticCurvePrivateKey):
        raise SystemExit("ota-private.pem 이 P-256 키가 아니에요")
    return key


def public_b64(key: ec.EllipticCurvePrivateKey) -> str:
    return b64(key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo))


def sign_payload(key: ec.EllipticCurvePrivateKey, payload: dict) -> dict:
    data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    r, s = decode_dss_signature(key.sign(data, ec.ECDSA(hashes.SHA256())))
    return {"payload": b64(data), "sig": b64(r.to_bytes(32, "big") + s.to_bytes(32, "big"))}


def write_atomic(path: Path, text: str) -> None:
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text, encoding="utf-8")
    os.replace(tmp, path)


def history(d: Path) -> dict:
    """{'items': [{version, minNative, at}...(게시 순서)], 'current': 지금 내려주는 version}"""
    try:
        h = json.loads((d / "history.json").read_text(encoding="utf-8"))
        return {"items": list(h.get("items", [])), "current": h.get("current", "")}
    except (OSError, ValueError, AttributeError):
        return {"items": [], "current": ""}


def save_history(d: Path, h: dict) -> None:
    write_atomic(d / "history.json", json.dumps(h, ensure_ascii=False, indent=1))


def sha256_of(p: Path) -> str:
    h = hashlib.sha256()
    with p.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def point(d: Path, secrets: Path, base: str, entry: dict) -> None:
    """latest.json 이 entry 의 묶음을 가리키게 서명해서 쓴다."""
    zip_path = d / "bundles" / f"{entry['version']}.zip"
    if not zip_path.is_file():
        raise SystemExit(f"묶음 파일이 없어요: {zip_path.name}")
    payload = {
        "v": 1, "version": entry["version"], "url": f"{base.rstrip('/')}/bundles/{entry['version']}.zip",
        "sha256": sha256_of(zip_path), "size": zip_path.stat().st_size, "minNative": int(entry["minNative"]),
        "at": int(time.time()),
    }
    write_atomic(d / "latest.json", json.dumps(sign_payload(load_key(secrets), payload), separators=(",", ":")))


def cmd_keygen(a) -> None:
    s = Path(a.secrets)
    s.mkdir(parents=True, exist_ok=True)
    f = s / PRIV
    if not f.exists():
        key = ec.generate_private_key(ec.SECP256R1())
        f.write_bytes(key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()))
        try:
            os.chmod(f, 0o600)
        except OSError:
            pass
        print("새 서명 키를 만들었어요", file=sys.stderr)
    else:
        print("서명 키가 이미 있어요(그대로 둠)", file=sys.stderr)
    print(public_b64(load_key(s)))  # 공개키만 출력


def cmd_publish(a) -> None:
    d = Path(a.dir)
    if not VERSION_RE.match(a.version):
        raise SystemExit("묶음 이름은 영문·숫자·점·밑줄·하이픈만")
    (d / "bundles").mkdir(parents=True, exist_ok=True)
    dest = d / "bundles" / f"{a.version}.zip"
    shutil.copyfile(a.zip, dest)
    h = history(d)
    entry = {"version": a.version, "minNative": int(a.min_native), "at": int(time.time())}
    h["items"] = [x for x in h["items"] if x["version"] != a.version] + [entry]
    point(d, Path(a.secrets), a.base, entry)
    h["current"] = a.version
    dropped = h["items"][:-a.keep]
    h["items"] = h["items"][-a.keep:]
    for x in dropped:
        (d / "bundles" / f"{x['version']}.zip").unlink(missing_ok=True)
    save_history(d, h)
    print(f"게시: {a.version} ({dest.stat().st_size} bytes), 보관 {len(h['items'])}개")


def cmd_rollback(a) -> None:
    d = Path(a.dir)
    h = history(d)
    names = [x["version"] for x in h["items"]]
    if a.to:
        if a.to not in names:
            raise SystemExit("그 묶음은 보관 중이 아니에요")
        target = h["items"][names.index(a.to)]
    else:
        at = names.index(h["current"]) if h["current"] in names else len(names) - 1
        if at < 1:
            raise SystemExit("되돌릴 이전 묶음이 없어요")
        target = h["items"][at - 1]
    point(d, Path(a.secrets), a.base, target)
    h["current"] = target["version"]
    save_history(d, h)
    print(f"되돌림: 이제 {target['version']} 를 내려줘요")


def cmd_status(a) -> None:
    d = Path(a.dir)
    try:
        latest = json.loads((d / "latest.json").read_text(encoding="utf-8"))
        p = json.loads(base64.b64decode(latest["payload"]))
        print(f"지금: {p['version']}  크기 {p['size']}  최소 네이티브 {p['minNative']}")
    except (OSError, ValueError, KeyError):
        print("지금: 없음")
    h = history(d)
    print("보관:", ", ".join(x["version"] for x in h["items"]) or "-")


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name, fn in (("keygen", cmd_keygen), ("publish", cmd_publish), ("rollback", cmd_rollback), ("status", cmd_status)):
        p = sub.add_parser(name)
        p.set_defaults(fn=fn)
        p.add_argument("--dir", default="")
        p.add_argument("--secrets", default="")
        p.add_argument("--base", default="https://liplab.app/app-update")
        if name == "publish":
            p.add_argument("--zip", required=True)
            p.add_argument("--version", required=True)
            p.add_argument("--min-native", type=int, default=1)
            p.add_argument("--keep", type=int, default=3)
        if name == "rollback":
            p.add_argument("--to", default="")
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
