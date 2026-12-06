#!/usr/bin/env python3
"""정수기 모델별 안내 페이지(/models/) 생성기.

  python3 tools/build_models.py        # ops/models.json → models/index.html, models/<slug>/index.html

- 내용 원본은 ops/models.json 하나다. 생성된 models/ HTML 을 직접 고치지 않는다.
- 화면 틀(머리말 스타일·상단 바·푸터·분석 태그)은 guide-onerum/index.html 을 그대로 빌려 쓴다.
  안내 페이지와 모양이 같아지고, 푸터의 사업자 정보도 같은 값이 들어간다.
- 렌탈료 숫자는 넣지 않는다. 견적 계산기로 연결하는 버튼만 둔다(CLAUDE.md 규칙).
- 새 모델을 추가하면 tools/build_blog.py 의 STATIC_URLS 에도 경로를 넣는다.
"""
import html
import json
import os
import re
import urllib.parse
from datetime import datetime, timezone, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "ops", "models.json")
CONFIG = os.path.join(ROOT, "ops", "site.config.json")
TEMPLATE = os.path.join(ROOT, "guide-onerum", "index.html")
KST = timezone(timedelta(hours=9))
PUBLISHED = "2026-12-06"
NAVER_BLOG = "https://blog.naver.com/moe-s"

e = html.escape


def quote_link(origin, group):
    qs = urllib.parse.urlencode({"c": "개인", "s": "S", "m": "방문관리", "o": "60", "g": group})
    return f"{origin}/?{qs}#quote"


def table(head, rows):
    th = "".join(f"<th>{e(h)}</th>" for h in head)
    body = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows)
    return f'<div class="tw"><table><thead><tr>{th}</tr></thead><tbody>{body}</tbody></table></div>'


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


def jsonld(org, origin, url, name, desc, crumbs, faq, extra=None):
    today = datetime.now(KST).strftime("%Y-%m-%d")
    graph = [org,
             {"@type": "WebPage", "@id": url + "#page", "url": url, "name": name, "description": desc,
              "inLanguage": "ko-KR", "datePublished": PUBLISHED, "dateModified": today,
              "isPartOf": {"@id": origin + "/#website"}, "publisher": {"@id": origin + "/#org"},
              "breadcrumb": {"@type": "BreadcrumbList", "itemListElement": [
                  {"@type": "ListItem", "position": i + 1, "name": n, "item": u}
                  for i, (n, u) in enumerate(crumbs)]}},
             {"@type": "WebSite", "@id": origin + "/#website", "url": origin + "/",
              "name": "청호나이스 렌탈 견적", "inLanguage": "ko-KR", "publisher": {"@id": origin + "/#org"}},
             {"@type": "FAQPage", "@id": url + "#faq", "mainEntity": [
                 {"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}}
                 for q, a in faq]}]
    if extra:
        graph.append(extra)
    data = {"@context": "https://schema.org", "@graph": graph}
    return ('<script type="application/ld+json">'
            + json.dumps(data, ensure_ascii=False, separators=(",", ":")) + "</script>")


def render(tpl, org, origin, path, title, desc, image, crumbs, article, faq, extra=None):
    url = f"{origin}/{path}"
    s = tpl
    s = re.sub(r"<title>[^<]*</title>", lambda _: f"<title>{e(title)}</title>", s, count=1)
    for prop in ("og:title", "twitter:title"):
        s = re.sub(rf'(<meta (?:property|name)="{prop}" content=")[^"]*(")',
                   lambda m: m.group(1) + e(title) + m.group(2), s)
    for prop in ("description", "og:description", "twitter:description"):
        s = re.sub(rf'(<meta (?:property|name)="{prop}" content=")[^"]*(")',
                   lambda m: m.group(1) + e(desc) + m.group(2), s)
    s = re.sub(r'(<link rel="canonical" href=")[^"]*(")', lambda m: m.group(1) + url + m.group(2), s)
    s = re.sub(r'(<meta property="og:url" content=")[^"]*(")', lambda m: m.group(1) + url + m.group(2), s)
    if image:
        s = re.sub(r'(<meta (?:property|name)="(?:og:image|twitter:image)" content=")[^"]*(")',
                   lambda m: m.group(1) + f"{origin}/{image}" + m.group(2), s)
    s = re.sub(r'<script type="application/ld\+json">.*?</script>',
               lambda _: jsonld(org, origin, url, title, desc, crumbs, faq, extra), s, count=1, flags=re.S)
    s = re.sub(r"<article>.*?</article>", lambda _: f"<article><div class=\"wrap\">{article}</div></article>",
               s, count=1, flags=re.S)
    return s


def crumb_html(crumbs):
    parts = [f'<a href="{u}">{e(n)}</a>' for n, u in crumbs[:-1]] + [f"<span>{e(crumbs[-1][0])}</span>"]
    return '<nav class="crumb">' + " › ".join(parts) + "</nav>"


def figure(origin, image, alt):
    return (f'<p style="text-align:center;margin:8px 0 4px"><img src="{origin}/{image}" alt="{e(alt)}" '
            f'width="260" height="260" style="max-width:60%;height:auto" loading="eager"></p>'
            f'<p style="text-align:center;font-size:13px;color:#6b7280;margin:0 0 8px">제품 이미지: 청호나이스</p>')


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
    same = org.get("sameAs", [])
    if NAVER_BLOG not in same:
        org["sameAs"] = [NAVER_BLOG] + same

    checked = src["spec_checked"]
    models = src["models"]
    by_slug = {mo["slug"]: mo for mo in models}
    home = ("홈", f"{origin}/")
    hub_crumb = ("정수기 모델 비교", f"{origin}/models/")
    written = []

    # 모델별 페이지
    for mo in models:
        path = f"models/{mo['slug']}/"
        crumbs = [home, hub_crumb, (mo["short"], f"{origin}/{path}")]
        spec_rows = [[e(k), e(v)] for k, v in mo["specs"]]
        var_rows = [[e(c), e(n), e(d)] for c, n, d in mo["variants"]]
        compare = [f'<a href="{origin}/models/{s}/">{e(by_slug[s]["name"])}</a> — {e(t)}'
                   for s, t in mo["compare"]]
        article = (
            crumb_html(crumbs) + f"<h1>{e(mo['h1'])}</h1>" + f'<p class="lead">{e(mo["lead"])}</p>'
            + figure(origin, mo["image"], f"청호나이스 {mo['name']}")
            + "<h2>한눈에 보는 사양</h2>" + table(["항목", "내용"], spec_rows)
            + f"<p>청호나이스몰에 표기된 사양 기준입니다({e(checked)} 확인). 사양은 바뀔 수 있으니 계약 전 상담에서 한 번 더 확인하세요.</p>"
            + "<h2>판매 구성</h2>" + table(["상품 코드", "모델번호", "구성"], var_rows)
            + "<h2>이런 집에 잘 맞습니다</h2>" + ul(mo["fit"])
            + "<h2>이런 경우엔 함께 비교해 보세요</h2>" + ul(compare, raw=True)
            + cta(origin, mo["group"], kakao)
            + "<h2>렌탈 전에 확인할 것</h2>" + ul(mo["check"])
            + (f'<p>렌탈 계약에는 의무사용기간이 있고, 기간 안에 해지하면 계약 조건에 따라 위약금이 생길 수 있습니다. '
               f'자세한 구조는 <a href="{origin}/guide-wiyakgeum/">의무사용기간과 위약금 안내</a>에서 확인하세요.</p>')
            + faq_html(mo["faq"])
            + rel(origin, [("models/", "정수기 모델 한눈에 비교"),
                           ("blog/direct-vs-tank-water-purifier/", "직수형·저수조형 차이 읽어 보기"),
                           ("eoreum-jeongsugi/" if mo["group"] == "얼음정수기" else "jeongsugi-rental/",
                            "얼음정수기 렌탈 안내" if mo["group"] == "얼음정수기" else "정수기 렌탈 안내"),
                           ("guide-filter/", "필터 교체·관리 안내")])
        )
        page = render(tpl, org, origin, path, mo["title"], mo["description"], mo["image"], crumbs,
                      article, mo["faq"])
        out = os.path.join(ROOT, path, "index.html")
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, "w", encoding="utf-8") as f:
            f.write(page)
        written.append(path)

    # 비교 허브
    hub = src["hub"]
    path = "models/"
    crumbs = [home, ("정수기 모델 비교", f"{origin}/{path}")]
    rows = [[f'<a href="{origin}/models/{mo["slug"]}/">{e(mo["name"])}</a>', e(mo["type"]),
             e(mo["features"]), e(mo["tank"]), e(mo["width"])] for mo in models]
    choose = list(hub["choose"])
    choose[-1] = choose[-1].replace(
        "차이를 먼저 읽어 보세요.",
        f'<a href="{origin}/blog/direct-vs-tank-water-purifier/">차이</a>를 먼저 읽어 보세요.')
    article = (
        crumb_html(crumbs) + f"<h1>{e(hub['h1'])}</h1>" + f'<p class="lead">{e(hub["lead"])}</p>'
        + "<h2>5개 모델 한눈에 비교</h2>"
        + table(["모델", "정수 방식", "기능", "탱크", "가로 폭"], rows)
        + f"<p>청호나이스몰에 표기된 사양 기준입니다({e(checked)} 확인). 모델 이름을 누르면 상세 안내로 이동합니다.</p>"
        + "<h2>이 순서로 고르면 빠릅니다</h2>" + ul(choose, raw=True)
        + cta(origin, "전체", kakao, "내 조건으로 월 렌탈료 확인")
        + "<h2>모델보다 먼저 정할 것</h2>"
        + ("<p>같은 모델이라도 의무사용기간, 방문관리·자가관리, 고객 유형에 따라 월 렌탈료가 달라집니다. "
           "설치 자리 치수와 싱크대 하부 사진을 준비해 두면 어떤 모델이 들어가는지 상담에서 바로 확인할 수 있습니다.</p>")
        + faq_html(hub["faq"])
        + rel(origin, [("jeongsugi-rental/", "정수기 렌탈 안내"), ("eoreum-jeongsugi/", "얼음정수기 렌탈 안내"),
                       ("guide-onerum/", "원룸·1인가구 정수기 안내"), ("guide-wiyakgeum/", "의무사용기간·위약금 안내")])
    )
    item_list = {"@type": "ItemList", "@id": f"{origin}/models/#list", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": mo["name"], "url": f"{origin}/models/{mo['slug']}/"}
        for i, mo in enumerate(models)]}
    page = render(tpl, org, origin, path, hub["title"], hub["description"], None, crumbs, article,
                  hub["faq"], item_list)
    out = os.path.join(ROOT, path, "index.html")
    os.makedirs(os.path.dirname(out), exist_ok=True)
    with open(out, "w", encoding="utf-8") as f:
        f.write(page)
    written.append(path)

    for p in written:
        print(f"  {origin}/{p}")
    print(f"모델 페이지 {len(written)}개 생성 → models/")


if __name__ == "__main__":
    main()
