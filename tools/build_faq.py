#!/usr/bin/env python3
"""고객 질의응답 원본(ops/faq.json) 하나로 네 가지를 만든다.

  python3 tools/build_faq.py

  assets/qa-data.js         홈페이지 상담 도우미(assets/qa.js)가 읽는 데이터
  faq/index.html            자주 묻는 질문 페이지 (guide-onerum/index.html 틀을 빌림)
  ops/apps-script/Code.gs   상담 신청 자동 회신 메일의 config·faq 구간
  ops/카카오-답변세트.md      카카오톡 채널(카나나 상담매니저·채팅방 메뉴·챗봇)에 붙여 넣을 답변

답변 문구는 ops/faq.json 만 고친다. {phone}·{month}·{ob_list}·{bidet_list}·{air_list} 는
ops/site.config.json 과 data.js 에서 채운다. 월 요금표(data.js)가 바뀌면 다시 실행한다.
CLAUDE.md 규칙: 확정 렌탈료·위약금 액수·필터 교체 개월 수를 답변에 단정해 쓰지 않는다.
"""
import html
import json
import os
import re
from datetime import datetime, timedelta, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KST = timezone(timedelta(hours=9))
SRC = os.path.join(ROOT, "ops", "faq.json")
CONFIG = os.path.join(ROOT, "ops", "site.config.json")
DATA = os.path.join(ROOT, "data.js")
TEMPLATE = os.path.join(ROOT, "guide-onerum", "index.html")
GAS = os.path.join(ROOT, "ops", "apps-script", "Code.gs")
KAKAO_MD = os.path.join(ROOT, "ops", "카카오-답변세트.md")
PUBLISHED = "2026-12-13"

e = lambda s: html.escape(str(s), quote=True)


def load_data():
    s = open(DATA, encoding="utf-8").read()
    d, _ = json.JSONDecoder().raw_decode(s[s.index("{", s.index("RENTAL_DATA")):])
    return d


def tokens(cfg, d):
    g = d["g"]
    bidet, air = [], []
    for code, model, name, gi in d["p"]:
        if g[gi] == "비데군":
            for m in re.findall(r"B\d{3}(?: PLUS)?", name):
                lab = m + ("(트윈노즐)" if m == "B400" and "트윈" in name else "")
                if lab not in bidet:
                    bidet.append(lab)
            if "에어버블" in name and "에어버블" not in bidet:
                bidet.append("에어버블")
        elif g[gi] == "공기청정기":
            n = re.sub(r"\([^)]*\)", "", name)
            for w in ("청호", "공기청정기", "항균", "멀티순환"):
                n = n.replace(w, " ")
            n = re.sub(r"\s+", " ", n).strip()
            if n and n not in air:
                air.append(n)
    bidet.sort(key=lambda x: (not x.startswith("B"), x))
    obs = sorted({r[2] for r in d["t"]})
    return {
        "phone": cfg.get("대표전화", ""),
        "month": d.get("month", ""),
        "ob_list": "·".join(str(o) for o in obs) + "개월",
        "bidet_list": "·".join(bidet),
        "air_list": "·".join(air),
    }


def fill(text, tok):
    return re.sub(r"\{(\w+)\}", lambda m: tok.get(m.group(1), m.group(0)), text)


def abs_url(origin, u):
    if not u:
        return ""
    return u if u.startswith("http") else f"{origin}/{u}"


# ── ① 상담 도우미 데이터 ─────────────────────────
def write_qa_data(src, items, tok, cfg, origin):
    data = {
        "v": src.get("updated", ""), "month": tok["month"], "phone": tok["phone"],
        "kakao": cfg.get("kakao_channel", ""), "origin": origin, "cats": src["categories"],
        "items": [{"id": it["id"], "c": it["cat"], "q": it["q"], "a": it["a"],
                   "k": [k.lower() for k in it.get("kw", [])],
                   **({"l": {"t": it["link"]["t"], "u": abs_url(origin, it["link"]["u"])}} if it.get("link") else {})}
                  for it in items],
    }
    out = ("/* 자동 생성 — tools/build_faq.py (원본 ops/faq.json). 직접 고치지 마세요. */\n"
           "window.QA_DATA=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + ";\n")
    os.makedirs(os.path.join(ROOT, "assets"), exist_ok=True)
    open(os.path.join(ROOT, "assets", "qa-data.js"), "w", encoding="utf-8").write(out)


# ── ② 자주 묻는 질문 페이지 ─────────────────────
def render_page(tpl, org, origin, src, items, tok, kakao):
    url = f"{origin}/faq/"
    title = "청호 렌탈 자주 묻는 질문 — 요금·위약금·설치"
    desc = ("청호나이스 정수기·비데·공기청정기·매트리스 렌탈에서 많이 묻는 요금, 의무사용기간, 위약금, "
            "설치·이사, 관리 질문을 한곳에 모았습니다. 판매점(대리점) 상담 기준 안내입니다.")
    cats = src["categories"]
    by_cat = {c: [it for it in items if it["cat"] == c] for c in cats}
    nav = "".join(f'<a href="#c{i + 1}">{e(c)}</a>' for i, c in enumerate(cats) if by_cat[c])
    secs = []
    for i, c in enumerate(cats):
        if not by_cat[c]:
            continue
        qa = "".join(
            f'<details id="q-{e(it["id"])}"><summary>{e(it["q"])}</summary><p>{e(it["a"])}'
            + (f'<br><a href="{e(abs_url(origin, it["link"]["u"]))}">{e(it["link"]["t"])} →</a>' if it.get("link") else "")
            + "</p></details>" for it in by_cat[c])
        secs.append(f'<h2 id="c{i + 1}">{e(c)}</h2><div class="faq">{qa}</div>')
    quote = f"{origin}/#quote"
    article = (
        '<style>.fqnav{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 6px}'
        '.fqnav a{display:inline-flex;align-items:center;min-height:40px;padding:8px 14px;border-radius:999px;background:#fff;'
        'border:1px solid var(--line,#E3E3E8);font-size:14px;font-weight:600;color:var(--ink2,#424245);text-decoration:none}'
        '.fqnav a:hover{border-color:var(--blue,#0A63E8);color:var(--blue,#0A63E8)}'
        'article h2[id]{scroll-margin-top:72px}.faqask{margin:26px 0 6px;padding:18px 20px;border-radius:18px;background:#fff;'
        'display:flex;flex-wrap:wrap;gap:10px;align-items:center;justify-content:space-between}'
        '.faqask p{margin:0;font-size:15px}.faqask button{min-height:44px;padding:10px 18px;border-radius:999px;border:0;'
        'background:var(--blue,#0A63E8);color:#fff;font-weight:700;font-size:15px;cursor:pointer}</style>'
        f'<nav class="crumb"><a href="{origin}/">홈</a> › <span>자주 묻는 질문</span></nav>'
        '<h1>청호나이스 렌탈 자주 묻는 질문</h1>'
        f'<p class="lead">요금·의무사용기간·위약금·설치·관리처럼 상담에서 가장 많이 받는 질문을 모았습니다. '
        f'금액 안내는 {e(tok["month"])} 요금표 기준이며 제품과 조건에 따라 달라질 수 있습니다. '
        '저희는 청호나이스 제품을 취급하는 판매점(대리점)입니다.</p>'
        f'<div class="fqnav" aria-label="질문 분류">{nav}</div>'
        '<div class="faqask"><p>찾는 질문이 없으면 상담 도우미에게 물어보세요. 제품 이름으로 이번 달 렌탈료도 찾아 드립니다.</p>'
        '<button type="button" data-qa-open>상담 도우미 열기</button></div>'
        + "".join(secs)
        + f'<div class="cta">\n  <h2>내 조건으로 월 렌탈료 확인</h2>\n'
        '  <p>견적 계산기에서 제품과 조건을 고르면 월 렌탈료와 의무기간 총액이 부가세 포함 금액으로 바로 계산되고, '
        '결과를 그대로 상담 신청에 담아 보낼 수 있습니다.</p>\n'
        f'  <div class="row">\n    <a class="p" href="{e(quote)}">견적 계산기 열기</a>\n'
        f'    <a class="k" href="{e(kakao)}" target="_blank" rel="noopener nofollow">카카오톡으로 문의</a>\n  </div>\n</div>'
        '<div class="rel"><h2>함께 보면 좋은 안내</h2><ul>'
        + "".join(f'<li><a href="{origin}/{p}">{e(t)}</a></li>' for p, t in [
            ("guide-wiyakgeum/", "의무사용기간·위약금 안내"), ("guide-ijeon-seolchi/", "이사할 때 이전설치 안내"),
            ("guide-filter/", "필터 교체 주기와 관리 방식"), ("guide-rental-vs-purchase/", "렌탈과 구매 비교"),
            ("models/", "모델별 사양 비교"), ("blog/", "렌탈 블로그")])
        + "</ul></div>"
    )
    today = datetime.now(KST).strftime("%Y-%m-%d")
    org = {k: v for k, v in org.items() if k != "priceRange"}
    graph = [org,
             {"@type": "WebPage", "@id": url + "#page", "url": url, "name": title, "description": desc,
              "inLanguage": "ko-KR", "datePublished": PUBLISHED, "dateModified": today,
              "isPartOf": {"@id": origin + "/#website"}, "publisher": {"@id": origin + "/#org"},
              "breadcrumb": {"@type": "BreadcrumbList", "itemListElement": [
                  {"@type": "ListItem", "position": 1, "name": "홈", "item": origin + "/"},
                  {"@type": "ListItem", "position": 2, "name": "자주 묻는 질문", "item": url}]}},
             {"@type": "WebSite", "@id": origin + "/#website", "url": origin + "/",
              "name": "청호나이스 렌탈 견적", "inLanguage": "ko-KR", "publisher": {"@id": origin + "/#org"}},
             {"@type": "FAQPage", "@id": url + "#faq", "mainEntity": [
                 {"@type": "Question", "name": it["q"], "acceptedAnswer": {"@type": "Answer", "text": it["a"]}}
                 for it in items]}]
    ld = ('<script type="application/ld+json">'
          + json.dumps({"@context": "https://schema.org", "@graph": graph}, ensure_ascii=False, separators=(",", ":"))
          + "</script>")
    s = tpl
    s = re.sub(r"<title>[^<]*</title>", lambda _: f"<title>{e(title)}</title>", s, count=1)
    for prop in ("og:title", "twitter:title"):
        s = re.sub(rf'(<meta (?:property|name)="{prop}" content=")[^"]*(")', lambda m: m.group(1) + e(title) + m.group(2), s)
    for prop in ("description", "og:description", "twitter:description"):
        s = re.sub(rf'(<meta (?:property|name)="{prop}" content=")[^"]*(")', lambda m: m.group(1) + e(desc) + m.group(2), s)
    s = re.sub(r'(<meta name="keywords" content=")[^"]*(")',
               lambda m: m.group(1) + "청호나이스 렌탈 자주 묻는 질문,렌탈 위약금,의무사용기간,렌탈 이전설치,정수기 렌탈 질문,비데 렌탈,매트리스 렌탈" + m.group(2), s)
    s = re.sub(r'(<link rel="canonical" href=")[^"]*(")', lambda m: m.group(1) + url + m.group(2), s)
    s = re.sub(r'(<meta property="og:url" content=")[^"]*(")', lambda m: m.group(1) + url + m.group(2), s)
    s = re.sub(r'<script type="application/ld\+json">.*?</script>', lambda _: ld, s, count=1, flags=re.S)
    s = re.sub(r"<article>.*?</article>", lambda _: f'<article><div class="wrap">{article}</div></article>',
               s, count=1, flags=re.S)
    os.makedirs(os.path.join(ROOT, "faq"), exist_ok=True)
    open(os.path.join(ROOT, "faq", "index.html"), "w", encoding="utf-8").write(s)


# ── ③ 앱스 스크립트 구간 ────────────────────────
def write_gas(items, tok, cfg, origin):
    if not os.path.exists(GAS):
        return
    s = open(GAS, encoding="utf-8").read()
    biz = f'{cfg.get("상호", "")} · 청호나이스 제품 판매점(대리점) · 대표 {cfg.get("대표자명", "")} · 사업자등록번호 {cfg.get("사업자등록번호", "")}'
    conf = {
        "ADMIN_TO": cfg.get("사내 이메일", ""), "SENDER_NAME": "청호나이스 렌탈 상담",
        "REPLY_TO": cfg.get("사내 이메일", ""), "SITE": origin, "PHONE": tok["phone"],
        "KAKAO": cfg.get("kakao_channel", ""), "BIZ_LINE": biz,
    }
    conf_js = "var CONFIG = " + json.dumps(conf, ensure_ascii=False, indent=2) + ";"
    faq = [{"id": it["id"], "q": it["q"], "a": it["a"], "k": [k.lower() for k in it.get("kw", [])],
            **({"t": it["link"]["t"], "u": abs_url(origin, it["link"]["u"])} if it.get("link") else {})}
           for it in items]
    faq_js = "var FAQ = " + json.dumps(faq, ensure_ascii=False, indent=0) + ";"
    s = re.sub(r"/\* config:begin \*/.*?/\* config:end \*/", lambda _: "/* config:begin */\n" + conf_js + "\n/* config:end */", s, flags=re.S)
    s = re.sub(r"/\* faq:begin \*/.*?/\* faq:end \*/", lambda _: "/* faq:begin */\n" + faq_js + "\n/* faq:end */", s, flags=re.S)
    open(GAS, "w", encoding="utf-8").write(s)


# ── ④ 카카오톡 채널 답변 세트 ───────────────────
def write_kakao(items, tok, cfg, origin):
    phone, quote = tok["phone"], f"{origin}/#quote"
    welcome = (f"안녕하세요. 청호나이스 렌탈 상담입니다(판매점).\n"
               f"정수기·비데·공기청정기·매트리스 렌탈 견적을 도와드려요.\n\n"
               f"① 견적 계산기: {quote}\n② 제품 사진·설치 자리 사진을 보내 주시면 맞는 모델을 먼저 확인해 드려요.\n"
               f"③ 급하시면 전화 {phone}\n\n금액은 {tok['month']} 요금표 기준이며 조건에 따라 달라집니다.")
    by = {it["id"]: it for it in items}
    menus = [("견적·렌탈료", "fee"), ("진행 순서", "process"), ("설치·이사", "move"),
             ("해지·위약금", "penalty"), ("필터·관리", "filter"), ("상담원 연결", "contact")]
    lines = [
        "# 카카오톡 채널 답변 세트 (자동 생성)",
        "",
        "> `python3 tools/build_faq.py` 가 `ops/faq.json` 으로 만든다. 문구는 faq.json 에서 고친다.",
        "> 설정 순서는 `ops/자동응답-설정.md` 를 본다.",
        "",
        f"## 1. 웰컴메시지 (400자 이내 · 현재 {len(welcome)}자)",
        "",
        "메뉴: 카카오톡 채널 관리자센터 > 메시지 > 웰컴메시지",
        "",
        "```",
        welcome,
        "```",
        "",
        "## 2. 채팅방 메뉴(간편 채팅) — 버튼 6개",
        "",
        "메뉴: 카카오톡 채널 관리자센터 > 비즈니스 도구 > 채팅방 메뉴. 버튼을 누르면 아래 답변이 자동으로 나간다.",
        "",
    ]
    for label, iid in menus:
        it = by[iid]
        ans = it["a"] + (f"\n{it['link']['t']}: {abs_url(origin, it['link']['u'])}" if it.get("link") else "")
        lines += [f"### {label}", "", "```", ans, "```", ""]
    lines += [
        "## 3. 질문별 답변 — 카나나 상담매니저 답변 등록 / 챗봇 블록용",
        "",
        "카나나 상담매니저에는 '질문'과 '답변'을 짧게 등록하면 AI가 문장을 다듬어 답한다. "
        "챗봇(카카오 i 오픈빌더)을 쓰면 '키워드'를 패턴 발화로, '답변'을 텍스트 응답으로 넣는다.",
        "",
    ]
    for c in sorted({it["cat"] for it in items}, key=[it["cat"] for it in items].index):
        lines += [f"### {c}", ""]
        for it in [x for x in items if x["cat"] == c]:
            ans = it["a"] + (f" ({it['link']['t']}: {abs_url(origin, it['link']['u'])})" if it.get("link") else "")
            lines += [f"- **Q. {it['q']}**", f"  - 키워드: {', '.join(it.get('kw', []))}", f"  - 답변: {ans}", ""]
    open(KAKAO_MD, "w", encoding="utf-8").write("\n".join(lines))


def main():
    src = json.load(open(SRC, encoding="utf-8"))
    cfg = json.load(open(CONFIG, encoding="utf-8"))
    origin = cfg["origin"].rstrip("/")
    d = load_data()
    tok = tokens(cfg, d)
    items = []
    for it in src["items"]:
        it = dict(it)
        it["q"], it["a"] = fill(it["q"], tok), fill(it["a"], tok)
        if re.search(r"\{\w+\}", it["a"]):
            raise SystemExit(f"[오류] 채우지 못한 자리표시자: {it['id']}")
        items.append(it)
    ids = [it["id"] for it in items]
    if len(ids) != len(set(ids)):
        raise SystemExit("[오류] faq.json id 중복")
    tpl = open(TEMPLATE, encoding="utf-8").read()
    m = re.search(r'<script type="application/ld\+json">(.*?)</script>', tpl, re.S)
    org = json.loads(m.group(1))["@graph"][0]
    write_qa_data(src, items, tok, cfg, origin)
    render_page(tpl, org, origin, src, items, tok, cfg.get("kakao_channel") or f"{origin}/#contact")
    write_gas(items, tok, cfg, origin)
    write_kakao(items, tok, cfg, origin)
    print(f"질문 {len(items)}개 → assets/qa-data.js, faq/index.html, ops/apps-script/Code.gs, ops/카카오-답변세트.md")
    print("  비데:", tok["bidet_list"])
    print("  공기청정기:", tok["air_list"])
    print("  의무기간:", tok["ob_list"], "/", tok["month"])


if __name__ == "__main__":
    main()
