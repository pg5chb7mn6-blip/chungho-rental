#!/usr/bin/env python3
"""모델별 안내 페이지(/models/) 생성기 — 정수기·비데·공기청정기 공용.

  python3 tools/build_models.py    # ops/models.json → models/index.html, models/<slug>/index.html
                                   # + bidet/·gonggi-cheongjeonggi/ 안의 모델 표 블록 갱신

- 내용 원본은 ops/models.json 하나다. 생성된 models/ HTML 을 직접 고치지 않는다.
- 화면 틀(머리말 스타일·상단 바·푸터·분석 태그)은 guide-onerum/index.html 을 그대로 빌려 쓴다.
  안내 페이지와 모양이 같아지고, 푸터의 사업자 정보도 같은 값이 들어간다.
- 템플릿은 하나다. 제품군(categories)마다 본문 순서(layout)·소제목·빵부스러기 경로만 따로 둔다.
- 사양은 청호나이스몰 상품 정보(specList)에 적힌 값만 적는다. 몰에 없는 항목은 비워 둔다(추측 금지).
- 렌탈료 숫자·위약금 액수·필터 교체 개월 수는 넣지 않는다(CLAUDE.md 규칙). 본문에 섞이면 빌드를 멈춘다.
- 제품군 안내 페이지(bidet/ 등)는 손으로 관리한다. 그 안의 <!-- models:lineup:begin/end --> 사이
  모델 표만 이 스크립트가 models.json 으로 다시 쓴다.
- <!-- blog:related:begin/end --> 사이(블로그 글 목록)는 tools/build_blog.py 가 채운다. 다시 생성해도 보존한다.
- 날짜는 빌드한 날이 아니라 models.json 의 published / modified 값을 쓴다. 내용을 고치면 modified 를 바꾼다.
- 새 페이지를 추가하면 tools/build_blog.py 의 STATIC_URLS 에도 경로를 넣는다.
"""
import html
import json
import os
import re
import urllib.parse

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "ops", "models.json")
CONFIG = os.path.join(ROOT, "ops", "site.config.json")
TEMPLATE = os.path.join(ROOT, "guide-onerum", "index.html")
DATA_JS = os.path.join(ROOT, "data.js")
IMAGES_JS = os.path.join(ROOT, "images.js")
NAVER_BLOG = "https://blog.naver.com/moe-s"
REL_BEGIN, REL_END = "<!-- blog:related:begin -->", "<!-- blog:related:end -->"
LINEUP_BEGIN, LINEUP_END = "<!-- models:lineup:begin -->", "<!-- models:lineup:end -->"
TITLE_MAX = 35

# 본문에 들어가면 안 되는 표현(CLAUDE.md 규칙). 하나라도 걸리면 파일을 쓰기 전에 멈춘다.
BANNED = [
    (re.compile(r"\d\s*개월"), "개월 수(필터 교체 주기·약정 기간)"),
    (re.compile(r"\d[\d,]*\s*(?:만\s*)?원(?![가-힣])"), "금액"),
    (re.compile(r"최저가|최고|업계\s*1위"), "과장 표현"),
    (re.compile(r"공식\s*몰|공식\s*판매처|본사\s*직영"), "본사 공식몰로 오인될 표현"),
]

e = html.escape
# 본문 문자열 안의 간단한 표기: **굵게**, [[경로|링크 글자]] (경로는 사이트 주소 뒤에 붙는다)
MARK = re.compile(r"\*\*(.+?)\*\*|\[\[([^|\]]+)\|([^\]]+)\]\]")


def inline(origin, text):
    out, pos = [], 0
    for m in MARK.finditer(text):
        out.append(e(text[pos:m.start()]))
        if m.group(1) is not None:
            out.append(f"<b>{e(m.group(1))}</b>")
        else:
            out.append(f'<a href="{origin}/{m.group(2)}">{e(m.group(3))}</a>')
        pos = m.end()
    out.append(e(text[pos:]))
    return "".join(out)


def quote_link(origin, group):
    qs = urllib.parse.urlencode({"c": "개인", "s": "S", "m": "방문관리", "o": "60", "g": group})
    return f"{origin}/?{qs}#quote"


def wide(ncols):
    """칸이 많은 표는 휴대폰에서 글자가 세로로 쪼개지지 않게 최소 폭을 준다(.tw 안에서 가로 스크롤)."""
    return None if ncols <= 3 else 130 * ncols


def table(head, rows, min_width=None):
    th = "".join(f"<th>{e(h)}</th>" for h in head)
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows)
    style = f' style="min-width:{min_width}px"' if min_width else ""
    return f'<div class="tw"><table{style}><thead><tr>{th}</tr></thead><tbody>{body}</tbody></table></div>'


def ul(items, raw=False):
    return '<ul class="b">' + "".join(f"<li>{x if raw else e(x)}</li>" for x in items) + "</ul>"


def faq_html(faq):
    return '<h2>자주 묻는 질문</h2><div class="faq">' + "".join(
        f"<details><summary>{e(q)}</summary><p>{e(a)}</p></details>" for q, a in faq) + "</div>"


def cta(origin, group, kakao, heading="이 모델, 내 조건으로 월 렌탈료 확인"):
    return (f'<div class="cta">\n  <h2>{e(heading)}</h2>\n'
            f'  <p>버튼을 누르면 견적 계산기가 이 제품군으로 열립니다. 의무사용기간과 관리 방식을 고르면 월 렌탈료와 총액이 '
            f'부가세 포함 금액으로 바로 계산되고, 결과를 그대로 상담 신청에 담아 보낼 수 있습니다.</p>\n'
            f'  <div class="row">\n    <a class="p" href="{e(quote_link(origin, group))}">견적 계산기 열기</a>\n'
            f'    <a class="k" href="{e(kakao)}" target="_blank" rel="noopener nofollow">카카오톡으로 문의</a>\n'
            f'  </div>\n</div>')


def rel(origin, links):
    return ('<div class="rel"><h2>함께 보면 좋은 안내</h2><ul>' + "".join(
        f'<li><a href="{origin}/{p}">{e(t)}</a></li>' for p, t in links) + "</ul></div>")


def jsonld(org, origin, url, name, desc, crumbs, faq, published, modified, extra=None):
    graph = [org,
             {"@type": "WebPage", "@id": url + "#page", "url": url, "name": name, "description": desc,
              "inLanguage": "ko-KR", "datePublished": published, "dateModified": modified,
              "isPartOf": {"@id": origin + "/#website"}, "publisher": {"@id": origin + "/#org"},
              "breadcrumb": {"@type": "BreadcrumbList", "itemListElement": [
                  {"@type": "ListItem", "position": i + 1, "name": n, "item": u}
                  for i, (n, u) in enumerate(crumbs)]}},
             {"@type": "WebSite", "@id": origin + "/#website", "url": origin + "/",
              "name": "청호나이스 렌탈 견적", "inLanguage": "ko-KR", "publisher": {"@id": origin + "/#org"}},
             {"@type": "FAQPage", "@id": url + "#faq", "mainEntity": [
                 {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}}
                 for q, a in faq]}]
    graph.extend(extra or [])
    data = {"@context": "https://schema.org", "@graph": graph}
    return ('<script type="application/ld+json">'
            + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "</script>")


def render(tpl, org, origin, path, page, crumbs, article, faq, extra=None):
    """page: title·description·keywords·image·published·modified 를 가진 dict."""
    url = f"{origin}/{path}"
    title, desc = page["title"], page["description"]
    s = tpl
    s = re.sub(r"<title>[^<]*</title>", lambda _: f"<title>{e(title)}</title>", s, count=1)
    for prop in ("og:title", "twitter:title"):
        s = re.sub(rf'(<meta (?:property|name)="{prop}" content=")[^"]*(")',
                   lambda m: m.group(1) + e(title) + m.group(2), s)
    for prop in ("description", "og:description", "twitter:description"):
        s = re.sub(rf'(<meta (?:property|name)="{prop}" content=")[^"]*(")',
                   lambda m: m.group(1) + e(desc) + m.group(2), s)
    if page.get("keywords"):
        s = re.sub(r'(<meta name="keywords" content=")[^"]*(")',
                   lambda m: m.group(1) + e(page["keywords"]) + m.group(2), s, count=1)
    s = re.sub(r'(<link rel="canonical" href=")[^"]*(")', lambda m: m.group(1) + url + m.group(2), s)
    s = re.sub(r'(<meta property="og:url" content=")[^"]*(")', lambda m: m.group(1) + url + m.group(2), s)
    if page.get("image"):
        s = re.sub(r'(<meta (?:property|name)="(?:og:image|twitter:image)" content=")[^"]*(")',
                   lambda m: m.group(1) + f"{origin}/{page['image']}" + m.group(2), s)
    s = re.sub(r'<script type="application/ld\+json">.*?</script>',
               lambda _: jsonld(org, origin, url, title, desc, crumbs, faq,
                                page["published"], page["modified"], extra), s, count=1, flags=re.S)
    s = re.sub(r"<article>.*?</article>", lambda _: f"<article><div class=\"wrap\">{article}</div></article>",
               s, count=1, flags=re.S)
    return s


def crumb_html(crumbs):
    parts = [f'<a href="{u}">{e(n)}</a>' for n, u in crumbs[:-1]] + [f"<span>{e(crumbs[-1][0])}</span>"]
    return '<nav class="crumb">' + " › ".join(parts) + "</nav>"


def figure(origin, image, alt):
    return (f'<p style="text-align:center;margin:8px 0 4px"><img src="{origin}/{image}" alt="{e(alt)}" '
            f'width="260" height="260" style="max-width:60%;height:auto;mix-blend-mode:multiply" loading="eager"></p>'
            f'<p style="text-align:center;font-size:13px;color:#6b7280;margin:0 0 8px">제품 이미지: 청호나이스</p>')


# ─────────────────────────── 본문 구역(제품군 layout 에 이름을 적은 순서대로 붙는다) ───────────────────────────

def sec_crumb(c):
    return crumb_html(c["crumbs"])


def sec_h1(c):
    return f"<h1>{e(c['mo']['h1'])}</h1>"


def sec_lead(c):
    return f'<p class="lead">{e(c["mo"]["lead"])}</p>'


def sec_figure(c):
    img = c["mo"].get("image")
    return figure(c["origin"], img, f"청호나이스 {c['mo']['name']}") if img else ""


def _list(c, key):
    return (f"<h2>{e(c['titles'][key])}</h2>"
            + ul([inline(c["origin"], x) for x in c["mo"][key]], raw=True))


def sec_fit(c):
    return _list(c, "fit")


def sec_check(c):
    return _list(c, "check")


def sec_install(c):
    return _list(c, "install")


def sec_specs(c):
    mo = c["mo"]
    head = ["항목"] + (mo.get("spec_cols") or ["내용"])
    rows = [[e(x) for x in r] for r in mo["specs"]]
    note = c["cat"]["spec_note"] + (" " + mo["spec_note_extra"] if mo.get("spec_note_extra") else "")
    return (f"<h2>{e(c['titles']['specs'])}</h2>" + table(head, rows, wide(len(head)))
            + f"<p>{inline(c['origin'], note)}</p>")


def sec_variants(c):
    rows = [[e(x) for x in v[:3]] for v in c["mo"]["variants"]]
    return f"<h2>{e(c['titles']['variants'])}</h2>" + table(["상품 코드", "모델번호", "구성"], rows)


def sec_compare_list(c):
    o, by = c["origin"], c["by_slug"]
    items = [f'<a href="{o}/models/{s}/">{e(by[s]["name"])}</a> — {e(t)}' for s, t in c["mo"]["compare"]]
    return f"<h2>{e(c['titles']['compare_list'])}</h2>" + ul(items, raw=True)


def sec_compare_table(c):
    ct = c["mo"]["compare_table"]
    head = ["항목"] + ct["cols"]
    rows = [[e(x) for x in r] for r in ct["rows"]]
    return (f"<h2>{e(ct['title'])}</h2>" + table(head, rows, wide(len(head)))
            + f"<p>{inline(c['origin'], ct['note'])}</p>")


def sec_cta(c):
    return cta(c["origin"], c["mo"].get("group") or c["cat"]["group"], c["kakao"])


def sec_penalty(c):
    return f"<p>{inline(c['origin'], c['cat']['penalty'])}</p>"


def sec_faq(c):
    return faq_html(c["mo"]["faq"])


def sec_related(c):
    links = [tuple(x) for x in c["mo"]["related"]] + [tuple(x) for x in c["cat"].get("related_tail", [])]
    return rel(c["origin"], links) + REL_BEGIN + c["kept"] + REL_END


SECTIONS = {
    "crumb": sec_crumb, "h1": sec_h1, "lead": sec_lead, "figure": sec_figure, "fit": sec_fit,
    "specs": sec_specs, "variants": sec_variants, "compare_list": sec_compare_list,
    "compare_table": sec_compare_table, "cta": sec_cta, "check": sec_check, "install": sec_install,
    "penalty": sec_penalty, "faq": sec_faq, "related": sec_related,
}


# ─────────────────────────── 보조 ───────────────────────────

def read_block(path, begin, end):
    """이미 생성된 파일에서 표시 사이 내용을 꺼낸다(없으면 빈 문자열)."""
    try:
        with open(path, encoding="utf-8") as f:
            text = f.read()
    except OSError:
        return ""
    i = text.find(begin)
    j = text.find(end, i + len(begin)) if i >= 0 else -1
    return text[i + len(begin):j] if i >= 0 and j >= 0 else ""


def load_js_object(path, var):
    try:
        with open(path, encoding="utf-8") as f:
            s = f.read()
        m = re.search(rf"window\.{var}\s*=\s*", s)
        return json.JSONDecoder().raw_decode(s[m.end():])[0]
    except Exception:
        return None


def product_image(code, images):
    """제품 코드 → 저장소 안 이미지 경로. images.js → assets/products/ 순서(CLAUDE.md). 없으면 None."""
    p = (images or {}).get(code)
    if p and os.path.exists(os.path.join(ROOT, p)):
        return p
    for ext in ("webp", "png", "jpg"):
        q = f"assets/products/{code}.{ext}"
        if os.path.exists(os.path.join(ROOT, q)):
            return q
    return None


def products_ld(origin, mo, images):
    """Product 구조화 데이터 — 이름·브랜드·모델·이미지만(가격·평점·후기는 넣지 않는다). 모델번호마다 하나."""
    distinct, seen = [], set()
    for v in mo["variants"]:
        if v[1] not in seen:
            seen.add(v[1])
            distinct.append(v)
    out = []
    for v in distinct:
        item = {"@type": "Product",
                "name": f"청호나이스 {mo['name']}" if len(distinct) == 1 else f"청호나이스 {v[2]}",
                "brand": {"@type": "Brand", "name": "청호나이스"}, "model": v[1]}
        img = product_image(v[0], images) or mo.get("image")
        if img:
            item["image"] = f"{origin}/{img}"
        out.append(item)
    return out


def check_text(where, text):
    for rx, why in BANNED:
        m = rx.search(text)
        if m:
            raise SystemExit(f"[중단] {where}: {why} — '{m.group(0)}' 가 들어 있습니다. ops/models.json 을 고치세요.")


def default_keywords(mo):
    nos = []
    for v in mo.get("variants", []):
        if v[1] not in nos:
            nos.append(v[1])
    return ", ".join([mo["name"], f"청호 {mo['short']}", f"{mo['short']} 렌탈"] + nos)


def lineup_table(origin, cat, cols, link_col):
    rows = []
    for r in cat["lineup"]["rows"]:
        href = f"{origin}/models/{r['slug']}/" if r.get("slug") else None
        cells = []
        for _, key in cols:
            v = e(r.get(key, ""))
            cells.append(f'<a href="{href}">{v}</a>' if key == "model" and href and not link_col else v)
        if link_col:
            cells.append(f'<a href="{href}">{e(r["link"])}</a>' if href else "상담 안내")
        rows.append(cells)
    head = [h for h, _ in cols] + (["사양 안내"] if link_col else [])
    return table(head, rows, wide(len(head)))


def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


# ─────────────────────────── 생성 ───────────────────────────

def main():
    with open(SRC, encoding="utf-8") as f:
        src = json.load(f)
    with open(CONFIG, encoding="utf-8") as f:
        cfg = json.load(f)
    origin = cfg["origin"].rstrip("/")
    kakao = cfg.get("kakao_channel", "")
    with open(TEMPLATE, encoding="utf-8") as f:
        tpl = f.read()
    m = re.search(r'<script type="application/ld\+json">(.*?)</script>', tpl, re.S)
    org = json.loads(m.group(1))["@graph"][0]
    if org.get("@type") != "LocalBusiness":
        raise SystemExit("[오류] 템플릿 구조화 데이터 첫 항목이 LocalBusiness 가 아닙니다.")
    org.pop("priceRange", None)          # 가격대 표기는 넣지 않는다(렌탈료는 조건마다 다르다)
    same = org.get("sameAs", [])
    if NAVER_BLOG not in same:
        org["sameAs"] = [NAVER_BLOG] + same

    images = load_js_object(IMAGES_JS, "PRODUCT_IMAGES") or {}
    rental = load_js_object(DATA_JS, "RENTAL_DATA")
    products = {p[0]: (p[1], rental["g"][p[3]]) for p in rental["p"]} if rental else {}

    cats = src["categories"]
    by_slug = {mo["slug"]: mo for c in cats for mo in c["models"]}
    if len(by_slug) != sum(len(c["models"]) for c in cats):
        raise SystemExit("[오류] models.json 에 같은 slug 가 두 번 있습니다.")
    home = ("홈", f"{origin}/")
    written, warnings = [], []

    # 모델별 페이지
    for cat in cats:
        hub_label, hub_path = cat["crumb"]
        for mo in cat["models"]:
            path = f"models/{mo['slug']}/"
            out = os.path.join(ROOT, path, "index.html")
            crumbs = [home, (hub_label, f"{origin}/{hub_path}"), (mo["short"], f"{origin}/{path}")]
            group = mo.get("group") or cat.get("group")
            for v in mo["variants"]:
                known = products.get(v[0])
                if products and not known:
                    warnings.append(f"{path}: 상품 코드 {v[0]} 가 data.js 에 없습니다")
                elif known and known[0] != v[1]:
                    warnings.append(f"{path}: {v[0]} 모델번호가 data.js({known[0]})와 다릅니다({v[1]})")
                elif known and cat.get("group") and known[1] != group:
                    warnings.append(f"{path}: {v[0]} 제품군이 data.js({known[1]})와 견적 버튼({group})이 다릅니다")
            if mo.get("image") and not os.path.exists(os.path.join(ROOT, mo["image"])):
                warnings.append(f"{path}: 이미지 {mo['image']} 가 저장소에 없어 빼고 만듭니다")
                mo = dict(mo, image=None)
            if len(mo["title"]) > TITLE_MAX:
                warnings.append(f"{path}: 제목이 {len(mo['title'])}자입니다(권장 {TITLE_MAX}자 이하)")
            ctx = {"origin": origin, "kakao": kakao, "cat": cat, "mo": mo, "by_slug": by_slug,
                   "crumbs": crumbs, "titles": cat["titles"], "kept": read_block(out, REL_BEGIN, REL_END)}
            article = "".join(SECTIONS[name](ctx) for name in cat["layout"])
            check_text(path, article + mo["title"] + mo["description"])
            page = {"title": mo["title"], "description": mo["description"], "image": mo.get("image"),
                    "keywords": mo.get("keywords") or default_keywords(mo),
                    "published": mo.get("published") or cat["published"],
                    "modified": mo.get("modified") or cat.get("modified") or cat["published"]}
            extra = products_ld(origin, mo, images) if cat.get("product_ld") else None
            write(out, render(tpl, org, origin, path, page, crumbs, article, mo["faq"], extra))
            written.append(path)

    # 모델 비교 허브(/models/)
    hub = src["hub"]
    path = "models/"
    out = os.path.join(ROOT, path, "index.html")
    crumbs = [home, (hub["crumb"], f"{origin}/{path}")]
    parts = [crumb_html(crumbs), f"<h1>{e(hub['h1'])}</h1>", f'<p class="lead">{e(hub["lead"])}</p>',
             ul([f'<a href="#{c["anchor"]}">{e(c["hub"]["jump"])}</a> — {e(c["hub"]["jump_note"])}'
                 for c in cats], raw=True)]
    for c in cats:
        h = c["hub"]
        parts.append(f'<h2 id="{c["anchor"]}" style="scroll-margin-top:72px">{e(h["title"])}</h2>')
        if h.get("intro"):
            parts.append(f"<p>{inline(origin, h['intro'])}</p>")
        if h.get("table") == "water":
            rows = [[f'<a href="{origin}/models/{mo["slug"]}/">{e(mo["name"])}</a>', e(mo["type"]),
                     e(mo["features"]), e(mo["tank"]), e(mo["width"])] for mo in c["models"]]
            parts.append(table(["모델", "정수 방식", "기능", "탱크", "가로 폭"], rows))
        else:
            parts.append(lineup_table(origin, c, c["lineup"]["models_cols"], link_col=False))
        parts.append(f"<p>{inline(origin, h['note'])}</p>")
        if h.get("choose"):
            parts.append(f"<h3>{e(h['choose_title'])}</h3>"
                         + ul([inline(origin, x) for x in h["choose"]], raw=True))
    parts.append(cta(origin, "전체", kakao, "내 조건으로 월 렌탈료 확인"))
    parts.append(f"<h2>{e(hub['before_title'])}</h2>" + "".join(f"<p>{inline(origin, p)}</p>" for p in hub["before"]))
    parts.append(faq_html(hub["faq"]))
    parts.append(rel(origin, [tuple(x) for x in hub["related"]])
                 + REL_BEGIN + read_block(out, REL_BEGIN, REL_END) + REL_END)
    article = "".join(parts)
    check_text(path, article + hub["title"] + hub["description"])
    all_models = [mo for c in cats for mo in c["models"]]
    item_list = {"@type": "ItemList", "@id": f"{origin}/models/#list", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": mo["name"], "url": f"{origin}/models/{mo['slug']}/"}
        for i, mo in enumerate(all_models)]}
    page = {"title": hub["title"], "description": hub["description"], "keywords": hub.get("keywords"),
            "image": None, "published": hub["published"], "modified": hub["modified"]}
    write(out, render(tpl, org, origin, path, page, crumbs, article, hub["faq"], [item_list]))
    written.append(path)

    # 제품군 안내 페이지 안의 모델 표
    synced = []
    for c in cats:
        lp = c.get("lineup") or {}
        if not lp.get("page"):
            continue
        target = os.path.join(ROOT, lp["page"])
        with open(target, encoding="utf-8") as f:
            text = f.read()
        if LINEUP_BEGIN not in text or LINEUP_END not in text:
            warnings.append(f"{lp['page']}: {LINEUP_BEGIN} 표시가 없어 모델 표를 갱신하지 않았습니다")
            continue
        inner = (lineup_table(origin, c, lp["hub_cols"], link_col=True)
                 + "".join(f"<p>{inline(origin, n)}</p>" for n in lp.get("hub_notes", [])))
        check_text(lp["page"], inner)
        block = LINEUP_BEGIN + inner + LINEUP_END
        new = re.sub(re.escape(LINEUP_BEGIN) + r".*?" + re.escape(LINEUP_END), lambda _: block, text,
                     count=1, flags=re.S)
        if new != text:
            write(target, new)
        synced.append(lp["page"])

    for p in written:
        print(f"  {origin}/{p}")
    print(f"모델 페이지 {len(written)}개 생성 → models/")
    if synced:
        print("모델 표 갱신: " + ", ".join(synced))
    for w in warnings:
        print(f"[확인] {w}")


if __name__ == "__main__":
    main()
