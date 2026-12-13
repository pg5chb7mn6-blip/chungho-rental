#!/usr/bin/env python3
"""임직원·제휴 요금 잠금(data.js 의 RENTAL_SECURE)을 새 인증 코드로 다시 잠근다.

  # 새 코드 만들기(화면에 한 번만 표시. 저장소·메모에 적지 말 것)
  python3 tools/secure_rekey.py --generate

  # 이전 코드로 풀어서 새 코드로 다시 잠그기
  RENTAL_OLD_KEY=<이전 코드> RENTAL_NEW_KEY=<새 코드> python3 tools/secure_rekey.py

  # 새 코드로 열리는지만 확인
  RENTAL_NEW_KEY=<새 코드> python3 tools/secure_rekey.py --check

규칙
- 코드는 환경변수로만 넘긴다. 저장소·커밋 메시지·운영 문서·메모리에 남기지 않는다.
- 사번·전화번호·생년월일처럼 공개되었거나 추측할 수 있는 값은 코드로 쓰지 않는다.
  (2026-12-13 점검: 사이트 하단에 공개된 메일 앞자리 숫자로 잠금이 열리는 문제가 있어 교체함)
- 입력값은 영문·숫자만 남기고 소문자로 바꿔 키를 만든다. index.html 의 unlock() 과 같은 규칙이다.
- data.js 를 새로 만들 때(월 요금 갱신)마다 이 스크립트로 다시 잠근다.
"""
import base64
import hashlib
import json
import os
import re
import secrets
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data.js")
ITER = 250000
ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"  # 헷갈리는 0·o·1·l·i 제외


def norm(code: str) -> str:
    return re.sub(r"[^0-9a-z]", "", code.strip().lower())


def derive(code: str, salt: bytes, it: int) -> bytes:
    return hashlib.pbkdf2_hmac("sha256", norm(code).encode(), salt, it, 32)


def load():
    s = open(DATA, encoding="utf-8").read()
    i = s.index("window.RENTAL_SECURE")
    a = s.index("{", i)
    sec, end = json.JSONDecoder().raw_decode(s[a:])
    return s, a, a + end, sec


def main():
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM

    if "--generate" in sys.argv:
        raw = "".join(secrets.choice(ALPHABET) for _ in range(16))
        print("-".join(raw[i:i + 4] for i in range(0, 16, 4)))
        return

    s, a, b, sec = load()
    new = os.environ.get("RENTAL_NEW_KEY", "")
    if len(norm(new)) < 12:
        sys.exit("RENTAL_NEW_KEY 가 없거나 너무 짧습니다(영문·숫자 12자 이상).")

    if "--check" in sys.argv:
        k = derive(new, base64.b64decode(sec["s"]), sec["it"])
        try:
            AESGCM(k).decrypt(base64.b64decode(sec["n"]), base64.b64decode(sec["c"]), None)
            print("확인: 새 코드로 열립니다.")
        except Exception:
            sys.exit("새 코드로 열리지 않습니다.")
        return

    old = os.environ.get("RENTAL_OLD_KEY", "")
    k_old = derive(old, base64.b64decode(sec["s"]), sec["it"])
    try:
        plain = AESGCM(k_old).decrypt(base64.b64decode(sec["n"]), base64.b64decode(sec["c"]), None)
    except Exception:
        sys.exit("이전 코드로 열리지 않습니다. RENTAL_OLD_KEY 를 확인하세요.")
    json.loads(plain.decode("utf-8"))  # 내용이 올바른 JSON 인지만 확인(출력하지 않음)

    salt, nonce = secrets.token_bytes(16), secrets.token_bytes(12)
    ct = AESGCM(derive(new, salt, ITER)).encrypt(nonce, plain, None)
    blob = json.dumps({
        "s": base64.b64encode(salt).decode(),
        "n": base64.b64encode(nonce).decode(),
        "c": base64.b64encode(ct).decode(),
        "it": ITER,
    })
    open(DATA, "w", encoding="utf-8").write(s[:a] + blob + s[b:])
    print(f"다시 잠금 완료: {len(plain):,} bytes, PBKDF2 {ITER:,}회")


if __name__ == "__main__":
    main()
