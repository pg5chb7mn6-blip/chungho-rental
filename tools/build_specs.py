#!/usr/bin/env python3
"""제품 상세 시트의 '주요 사양'(assets/specs.js)을 청호나이스몰 공개 상품 정보로 만든다.

  python3 tools/build_specs.py                 # 몰 상품 1~900번을 받아(캐시 재사용) 생성
  python3 tools/build_specs.py --cache DIR     # 받아 둔 상품 JSON(<id>.json) 폴더를 쓴다

- 몰 상품 정보의 specMap 은 data.js 와 같은 제품코드(Z·M 코드)로 묶여 있다. data.js 에 있는 코드만 싣는다.
- CLAUDE.md 규칙: 필터 교체 개월 수 같은 '주기'는 싣지 않는다(필터구성의 '(n개월)'을 지우고 '…주기' 항목은 뺀다).
- 화면에는 '청호나이스몰 표기 기준(확인일)'을 함께 보여 준다. 값은 몰 표기 그대로 두고 고쳐 쓰지 않는다.
- 월 요금표(data.js)를 바꿀 때 한 번씩 다시 실행한다.
"""
import json
import os
import re
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KST = timezone(timedelta(hours=9))
OUT = os.path.join(ROOT, "assets", "specs.js")
API = "https://www.chungho.com/api/goods/{}"

# 보여 줄 항목(순서대로)과 화면 이름
KEEP = [
    ("사이즈", "크기"), ("무게", "무게"), ("형태", "형태"), ("정수방식", "정수 방식"), ("추출방식", "추출 방식"),
    ("탱크용량", "탱크 용량"), ("평형", "적용 평형"), ("먼지센서", "먼지 센서"), ("소음", "소음"),
    ("제습량(제습전용)", "제습량"), ("가습량(가습전용)", "가습량"), ("물통용량(제습전용)", "물통 용량"),
    ("물통용량(가습전용)", "가습 물통"), ("연수용량", "연수 용량"), ("재생방식", "재생 방식"),
    ("경도", "경도"), ("스프링", "스프링"), ("내장재", "내장재"), ("원단", "원단"), ("소재", "소재"),
    ("마사지볼", "마사지볼"), ("도기사이즈", "변기 규격"), ("방수등급", "방수 등급"),
    ("소비전력", "소비전력"), ("정격전압", "정격전압"), ("에너지효율등급", "에너지 표시"),
    ("필터구성", "필터 구성"), ("설치방법", "설치 방법"), ("안전인증번호", "KC 안전인증번호"),
    ("출시년월", "출시"), ("제조사", "제조사"), ("제조국가", "제조국"),
]
MAX_ROWS = 14


def clean(name, value):
    v = re.sub(r"\s+", " ", str(value or "")).strip()
    if not v or v in ("-", "없음", "해당없음") or "주기" in name:
        return ""
    if name == "필터구성":
        v = re.sub(r"\s*\(\s*\d+\s*개월\s*\)", "", v)
        v = re.sub(r"\[[A-Z]{1,4}\]\s*", "", v)
    if name == "출시년월" and re.fullmatch(r"\d{8}", v):
        v = f"{v[:4]}.{v[4:6]}"
    if re.search(r"\d+\s*개월", v) and name != "출시년월":   # 남은 교체 개월 표기는 싣지 않음
        return ""
    return v[:90]


def codes_in_data():
    s = open(os.path.join(ROOT, "data.js"), encoding="utf-8").read()
    d, _ = json.JSONDecoder().raw_decode(s[s.index("{", s.index("RENTAL_DATA")):])
    return {p[0] for p in d["p"]}


def load_goods(cache):
    os.makedirs(cache, exist_ok=True)
    out = []
    for i in range(1, 901):
        p = os.path.join(cache, f"{i}.json")
        if os.path.exists(p):
            out.append(json.load(open(p, encoding="utf-8")))
            continue
        if "--no-fetch" in sys.argv:
            continue
        try:
            req = urllib.request.Request(API.format(i), headers={"User-Agent": "Mozilla/5.0"})
            d = json.load(urllib.request.urlopen(req, timeout=15)).get("data")
        except Exception:
            d = None
        if d:
            d = {k: d.get(k) for k in ("displayGoodsName", "modelNumber", "specMap", "specList")}
            json.dump(d, open(p, "w", encoding="utf-8"), ensure_ascii=False)
            out.append(d)
        time.sleep(0.12)
    return out


def main():
    cache = "/tmp/claude-0/chungho-goods/raw"
    if "--cache" in sys.argv:
        cache = sys.argv[sys.argv.index("--cache") + 1]
    want = codes_in_data()
    specs = {}
    for g in load_goods(cache):
        for code, rows in (g.get("specMap") or {}).items():
            if code not in want or code in specs:
                continue
            by = {r.get("name"): r.get("value") for r in rows or []}
            lst = []
            for src, label in KEEP:
                if src in by:
                    v = clean(src, by[src])
                    if v:
                        lst.append([label, v])
            if lst:
                specs[code] = lst[:MAX_ROWS]
    today = datetime.now(KST).strftime("%Y-%m-%d")
    data = {"v": today, "src": "청호나이스몰 표기", "d": dict(sorted(specs.items()))}
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as f:
        f.write("/* 자동 생성 — tools/build_specs.py (청호나이스몰 공개 상품 정보). 직접 고치지 마세요. */\n")
        f.write("window.PRODUCT_SPECS=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
    print(f"사양 {len(specs)}개 제품 / data.js 제품 {len(want)}개 → assets/specs.js ({os.path.getsize(OUT):,} bytes)")


if __name__ == "__main__":
    main()
