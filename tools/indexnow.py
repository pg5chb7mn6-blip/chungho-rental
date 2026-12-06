#!/usr/bin/env python3
"""새로 올리거나 고친 페이지 URL을 IndexNow 로 검색엔진에 바로 알린다.

  python3 tools/indexnow.py https://www.niceeng-rental.co.kr/blog/<slug>/ [URL ...]
  python3 tools/indexnow.py --check      # 키 파일이 사이트에 올라가 있는지만 확인

왜 필요한가
  네이버 서치어드바이저의 '웹페이지 수집 요청'은 사람이 손으로 눌러야 한다.
  IndexNow 는 네이버(서치어드바이저)가 공식 지원하는 자동 알림 방식이라, 배포 직후 스크립트로
  보낼 수 있다. 한 곳에 보내면 빙 등 다른 참여 검색엔진에도 공유된다. 구글은 참여하지 않는다
  (구글은 sitemap.xml 과 내부 링크로 발견한다).

규칙
  - 실제로 내용이 바뀐 URL만 보낸다. 같은 URL을 반복해서 보내지 않는다.
  - 배포가 끝나 URL이 200 으로 열린 다음에 보낸다.
"""
import json
import os
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(ROOT, "ops", "site.config.json")
ENDPOINT = "https://searchadvisor.naver.com/indexnow"


def load():
    with open(CONFIG, encoding="utf-8") as f:
        cfg = json.load(f)
    origin = cfg["origin"].rstrip("/")
    key = (cfg.get("indexnow_key") or "").strip()
    if not key:
        raise SystemExit("[오류] ops/site.config.json 에 indexnow_key 가 없습니다.")
    if not os.path.exists(os.path.join(ROOT, key + ".txt")):
        raise SystemExit(f"[오류] 사이트 루트에 {key}.txt 키 파일이 없습니다.")
    return origin, key


def key_is_live(origin, key):
    url = f"{origin}/{key}.txt"
    try:
        with urllib.request.urlopen(url, timeout=20) as r:
            return r.status == 200 and r.read().decode().strip() == key
    except Exception:
        return False


def main(argv):
    origin, key = load()
    if "--check" in argv:
        ok = key_is_live(origin, key)
        print(("[확인] 키 파일이 사이트에서 열립니다: " if ok else "[주의] 키 파일이 아직 안 열립니다: ")
              + f"{origin}/{key}.txt")
        return 0 if ok else 1

    urls = [u for u in argv if u.startswith("http")]
    if not urls:
        print(__doc__)
        return 2
    host = origin.split("://", 1)[1]
    bad = [u for u in urls if not u.startswith(origin + "/")]
    if bad:
        raise SystemExit(f"[오류] 이 사이트 주소가 아닌 URL이 있습니다: {bad}")
    if not key_is_live(origin, key):
        raise SystemExit("[보류] 키 파일이 사이트에서 아직 안 열립니다. 배포가 끝난 뒤 다시 실행하세요.")

    body = json.dumps({"host": host, "key": key, "keyLocation": f"{origin}/{key}.txt",
                       "urlList": urls}).encode()
    req = urllib.request.Request(ENDPOINT, data=body, method="POST",
                                 headers={"Content-Type": "application/json; charset=utf-8"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            code = r.status
    except urllib.error.HTTPError as e:
        code = e.code
    except Exception as e:
        print(f"[실패] 전송 오류: {e}")
        return 1
    # 200: 접수, 202: 접수(키 확인 대기). 400·403·422·429 는 실패.
    if code in (200, 202):
        print(f"[전송] IndexNow 접수 {code} — {len(urls)}개 URL")
        for u in urls:
            print("  " + u)
        return 0
    print(f"[실패] IndexNow 응답 {code}")
    return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
