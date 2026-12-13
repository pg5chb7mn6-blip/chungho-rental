#!/usr/bin/env python3
"""ops/site.config.json 값으로 사이트 전체의 {{플레이스홀더}}를 치환하고 추적 스크립트를 심는다.

  python3 tools/apply_config.py          # 실제 치환
  python3 tools/apply_config.py --check  # 파일은 건드리지 않고 남은 항목만 보고

여러 번 실행해도 안전하다(멱등). 값이 비어 있는 항목은 건드리지 않고 마지막에 목록으로 보고한다.
"""
import json, os, re, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(ROOT, "ops", "site.config.json")

PLACEHOLDER_KEYS = [
    "상호", "개인정보보호책임자", "대표자명", "사업자등록번호", "통신판매업신고번호", "사업장 주소",
    "대표전화", "사내 이메일",
    "네이버_서치어드바이저_인증코드", "구글_서치콘솔_인증코드",
]

BEGIN = "<!-- analytics:begin -->"
END = "<!-- analytics:end -->"

# 모든 공개 페이지 <head> 맨 앞: 리퍼러 정책·최소 CSP (2026-12-13 보안 점검).
# GitHub Pages 는 응답 헤더를 못 바꾸므로 meta 로 넣는다. 인라인 스크립트·외부 분석 스크립트를 막지 않는 범위만 둔다.
HEAD_BEGIN = "<!-- site:head:begin -->"
HEAD_END = "<!-- site:head:end -->"
HEAD_META = ('<meta name="referrer" content="strict-origin-when-cross-origin">\n'
             '<meta http-equiv="Content-Security-Policy" content="object-src \'none\'; base-uri \'self\'; upgrade-insecure-requests">\n')


def head_block():
    """보안 meta + 공통 보정 스타일(assets/site.css, 내용이 바뀌면 ?v= 가 바뀐다)."""
    import hashlib
    css = os.path.join(ROOT, "assets", "site.css")
    link = ""
    if os.path.exists(css):
        with open(css, "rb") as f:
            link = f'<link rel="stylesheet" href="/assets/site.css?v={hashlib.sha1(f.read()).hexdigest()[:8]}">\n'
    return HEAD_BEGIN + "\n" + HEAD_META + link + HEAD_END + "\n"

# 모든 공개 페이지 </body> 직전: 상담 도우미(assets/qa.js, 데이터는 tools/build_faq.py 가 생성)
QA_BEGIN = "<!-- assistant:begin -->"
QA_END = "<!-- assistant:end -->"


def qa_block():
    import hashlib

    def ver(rel):
        p = os.path.join(ROOT, rel)
        if not os.path.exists(p):
            return ""
        with open(p, "rb") as f:
            return hashlib.sha1(f.read()).hexdigest()[:8]
    if not ver("assets/qa.js") or not ver("assets/qa-data.js"):
        return ""
    return (f'{QA_BEGIN}\n<script src="/assets/qa-data.js?v={ver("assets/qa-data.js")}" defer></script>\n'
            f'<script src="/assets/qa.js?v={ver("assets/qa.js")}" defer></script>\n{QA_END}\n')


def apply_block(text, begin, end, block, anchor, before=True):
    """표시 구간이 있으면 교체, 없으면 anchor(정규식) 앞/뒤에 한 번 삽입."""
    if begin in text:
        return re.sub(re.escape(begin) + r".*?" + re.escape(end) + r"\n?", lambda _: block, text, count=1, flags=re.S)
    if not block:
        return text
    m = re.search(anchor, text, flags=re.I)
    if not m:
        return text
    pos = m.start() if before else m.end()
    return text[:pos] + ("" if before else "\n") + block + text[pos:]


# 이 저장소에 함께 올라가 있는 내부 전용 페이지(다른 업무용 대시보드·조회 도구·디자인 시안).
# 추적 스크립트를 넣으면 통계가 섞이고, 일부는 자바스크립트 문자열 안의 </head> 가 깨져 화면이 망가진다.
INTERNAL_DIRS = {"dash-r6w2m", "yusang-x4k9p", "jandi-q7m2x", "design"}
INTERNAL_FILES = {"admin.html"}


def is_internal(path, text=None):
    """내부 전용 페이지인가. 목록에 없어도 noindex 페이지는 내부용으로 본다(404 제외)."""
    rel = os.path.relpath(path, ROOT)
    top = rel.split(os.sep)[0]
    if top in INTERNAL_DIRS or rel in INTERNAL_FILES:
        return True
    if rel == "404.html":
        return False
    if text is None:
        with open(path, encoding="utf-8") as f:
            text = f.read()
    return bool(re.search(r'<meta[^>]+name="robots"[^>]+noindex', text[:6000], re.I))


def html_files():
    skip = {".git", "node_modules", "ops", "tools", ".claude"}
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in skip]
        for fn in filenames:
            if fn.endswith(".html"):
                path = os.path.join(dirpath, fn)
                if not is_internal(path):
                    yield path


def analytics_block(cfg):
    ga = (cfg.get("ga4_measurement_id") or "").strip()
    na = (cfg.get("naver_analytics_id") or "").strip()
    if not ga and not na:
        return ""
    parts = [BEGIN]
    if ga:
        parts.append(
            f'<script async src="https://www.googletagmanager.com/gtag/js?id={ga}"></script>\n'
            f'<script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}'
            f'gtag("js",new Date());gtag("config","{ga}");</script>'
        )
    if na:
        parts.append(
            '<script type="text/javascript" src="//wcs.pstatic.net/wcslog.js"></script>\n'
            '<script type="text/javascript">if(!wcs_add)var wcs_add={};'
            f'wcs_add["wa"]="{na}";if(window.wcs){{wcs_do();}}</script>'
        )
    parts.append(END)
    return "\n".join(parts) + "\n"


def apply_analytics(text, block):
    """<head> 끝 직전에 삽입. 이미 있으면 교체."""
    if BEGIN in text:
        return re.sub(re.escape(BEGIN) + r".*?" + re.escape(END) + r"\n?", block, text, flags=re.S)
    if not block:
        return text
    return text.replace("</head>", block + "</head>", 1)


def main():
    check_only = "--check" in sys.argv
    with open(CONFIG, encoding="utf-8") as f:
        cfg = json.load(f)

    values = {k: (cfg.get(k) or "").strip() for k in PLACEHOLDER_KEYS}
    filled = {k: v for k, v in values.items() if v}
    empty = [k for k, v in values.items() if not v]
    block = analytics_block(cfg)
    qa = qa_block()
    head = head_block()
    phone = values.get("대표전화", "")

    changed = 0
    for path in html_files():
        with open(path, encoding="utf-8") as f:
            original = f.read()
        text = original
        for key, val in filled.items():
            text = text.replace("{{" + key + "}}", val)
        text = apply_analytics(text, block)
        text = apply_block(text, HEAD_BEGIN, HEAD_END, head, r"<meta charset=[^>]*>", before=False)
        text = apply_block(text, QA_BEGIN, QA_END, qa, r"</body>", before=True)
        if phone and path.endswith("index.html") and os.path.dirname(path) == ROOT:
            text = re.sub(r'const PHONE\s*=\s*"[^"]*"', f'const PHONE = "{phone}"', text)
        if text != original:
            changed += 1
            if not check_only:
                with open(path, "w", encoding="utf-8") as f:
                    f.write(text)

    # 남은 플레이스홀더 집계
    remaining = {}
    for path in html_files():
        with open(path, encoding="utf-8") as f:
            for m in re.findall(r"\{\{([^}]+)\}\}", f.read()):
                remaining.setdefault(m, set()).add(os.path.relpath(path, ROOT))

    verb = "치환 예정" if check_only else "치환 완료"
    print(f"[{verb}] 파일 {changed}개")
    if filled:
        print("  채운 항목: " + ", ".join(filled))
    if block:
        print("  추적 스크립트 삽입: " + ", ".join(
            x for x in [
                "GA4" if (cfg.get("ga4_measurement_id") or "").strip() else "",
                "네이버 애널리틱스" if (cfg.get("naver_analytics_id") or "").strip() else "",
            ] if x))
    if remaining:
        print("\n[아직 비어 있는 항목] — 검색엔진 소유확인과 사업자 정보 표시 의무에 직결됩니다")
        for key in sorted(remaining):
            print(f"  {{{{{key}}}}}  ({len(remaining[key])}개 파일)")
        print("\n  ops/site.config.json 에 값을 채우고 다시 실행하세요.")
        if "통신판매업신고번호" in remaining:
            print("  ※ 통신판매업 미신고 상태라면 값을 넣지 말고, 각 파일 푸터에서 해당 줄을 삭제하세요(허위 표시 금지).")
    else:
        print("\n남은 플레이스홀더 없음. 서치어드바이저/서치콘솔 소유확인을 진행하세요.")
    if empty:
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
