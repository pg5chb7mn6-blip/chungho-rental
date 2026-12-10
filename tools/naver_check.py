#!/usr/bin/env python3
"""네이버 블로그(blog.naver.com/moe-s) 건강 점검 — 공개 RSS와 공개 글 페이지만 읽는다.

  python3 tools/naver_check.py            # 최근 14일 점검표 출력
  python3 tools/naver_check.py 30         # 최근 30일
  python3 tools/naver_check.py 14 --save  # ops/네이버점검/YYYY-MM-DD.md 로도 저장

로그인이 필요한 화면(블로그 통계, 서치어드바이저, 네이버 애널리틱스)은 읽지 않는다.
그 수치는 사용자가 캡처로 주는 것을 기준으로 한다.

점검 항목 (글마다)
  - 발행 시각, 본문 글자 수(공백 제외), 이미지 수, 태그 수
  - 견적 사이트 링크 수(1개 권장)·경로 실제 존재 여부, 카카오 링크, 기타 외부 링크 수
  - 금지 표현, 대괄호 자리표시자, 옛 주소(github.io)
점검 항목 (기간 전체)
  - 하루 2편 이상 발행한 날, 4일 이상 비운 구간
  - 제목에 나온 품목 분포(주제 쏠림·이탈)
"""
import html
import os
import re
import sys
from collections import Counter
from datetime import datetime, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import naver_source as ns  # noqa: E402

ROOT = ns.ROOT
SITE = "www.niceeng-rental.co.kr"
BANNED = ["최저가", "업계 1위", "업계1위", "100% 보장", "무조건", "완전 무료", "평생 무상", "평생 무료", "공짜"]
ITEMS = ["얼음정수기", "정수기", "공기청정기", "비데", "제습기", "연수기", "가습기", "로봇청소기", "매트리스"]
SITE_ITEMS = {"정수기", "얼음정수기", "공기청정기", "비데", "제습기", "연수기", "매트리스"}


def rss_items():
    xml = ns.fetch(f"https://rss.blog.naver.com/{ns.blog_id()}.xml")
    out = []
    for p, item in zip(ns.recent_posts(), re.findall(r"<item>(.*?)</item>", xml, re.S)):
        tag = re.search(r"<tag>(.*?)</tag>", item, re.S)
        cat = re.search(r"<category>(.*?)</category>", item, re.S)
        p["tags"] = [t for t in ns.strip_cdata(tag.group(1)).split(",") if t.strip()] if tag else []
        p["category"] = html.unescape(ns.strip_cdata(cat.group(1))) if cat else ""
        out.append(p)
    return out


def inspect(post):
    page = ns.fetch(f"https://m.blog.naver.com/PostView.naver?blogId={ns.blog_id()}&logNo={post['logNo']}")
    body = page.split('class="se-main-container"', 1)[-1]
    paras = re.findall(r'<p class="se-text-paragraph[^"]*"[^>]*>(.*?)</p>', body, re.S)
    text = "\n".join(html.unescape(re.sub(r"<[^>]+>", "", p)).replace("​", "").strip() for p in paras)
    links = [html.unescape(h) for h in re.findall(r'href="(https?://[^"]+)"', body)]
    links = [h for h in links if not any(d in h for d in ("pstatic.net", "naver.com", "naver.net"))]
    site = list(dict.fromkeys(h for h in links if SITE in h))
    kakao = list(dict.fromkeys(h for h in links if "open.kakao.com" in h))
    other = list(dict.fromkeys(h for h in links if h not in site and h not in kakao))
    bad_paths = []
    for h in site:
        path = h.split(SITE, 1)[1].split("?")[0].split("#")[0].strip("/")
        if path and not os.path.exists(os.path.join(ROOT, path, "index.html")):
            bad_paths.append("/" + path + "/")
    full = post["title"] + "\n" + text
    return {
        "chars": len(re.sub(r"\s", "", text)),
        "images": len(re.findall(r'class="se-component se-image', body)),
        "site": site, "kakao": kakao, "other": other, "bad_paths": bad_paths,
        "banned": [w for w in BANNED if w in full],
        "brackets": "[" in full or "]" in full,
        "oldurl": "github.io" in body,
    }


def check(days=14):
    now = datetime.now(ns.KST)
    since = (now - timedelta(days=days)).strftime("%Y-%m-%d")
    posts = [p for p in rss_items() if p["date"][:10] >= since]
    lines = [f"# 네이버 블로그 점검 ({now:%Y-%m-%d %H:%M} 기준, 최근 {days}일 · {len(posts)}편)", ""]
    if not posts:
        lines.append("최근 글이 RSS에 없습니다. 발행이 멈췄는지 확인하세요.")
        return "\n".join(lines)

    warn = []
    rows = ["| 날짜 | 제목 | 글자 | 이미지 | 태그 | 사이트링크 | 기타 외부링크 | 문제 |",
            "| --- | --- | ---: | ---: | ---: | --- | ---: | --- |"]
    for p in posts:
        r = inspect(p)
        prob = []
        if r["chars"] < 1200: prob.append("본문 짧음")
        if not r["site"]: prob.append("사이트 링크 없음")
        if len(r["site"]) > 1: prob.append(f"사이트 링크 {len(r['site'])}개")
        if r["bad_paths"]: prob.append("없는 경로 " + ",".join(r["bad_paths"]))
        if len(r["other"]) > 2: prob.append("외부링크 많음")
        if r["banned"]: prob.append("금지표현 " + ",".join(r["banned"]))
        if r["brackets"]: prob.append("대괄호")
        if r["oldurl"]: prob.append("옛 주소")
        if not 5 <= len(p["tags"]) <= 10: prob.append(f"태그 {len(p['tags'])}개")
        if len(p["title"]) > 45: prob.append("제목 김")
        site_path = ",".join(h.split(SITE, 1)[1] or "/" for h in r["site"]) or "-"
        title = p["title"] if len(p["title"]) <= 34 else p["title"][:33] + "…"
        rows.append(f"| {p['date'][5:]} | {title} | {r['chars']:,} | {r['images']} | {len(p['tags'])} | "
                    f"{site_path} | {len(r['other'])} | {', '.join(prob) or '정상'} |")
        if prob:
            warn.append(f"- {p['date'][:10]} 「{p['title'][:30]}」: {', '.join(prob)}")

    per_day = Counter(p["date"][:10] for p in posts)
    multi = [f"{d}({n}편)" for d, n in sorted(per_day.items()) if n >= 2]
    dates = sorted({datetime.strptime(d, "%Y-%m-%d") for d in per_day})
    gaps = [f"{a:%m/%d}→{b:%m/%d}" for a, b in zip(dates, dates[1:]) if (b - a).days >= 4]
    items = Counter()
    for p in posts:
        t = p["title"]
        hit = next((i for i in ITEMS if i in t), "기타")
        items[hit] += 1
    off = sum(v for k, v in items.items() if k not in SITE_ITEMS)

    lines += ["## 한눈에", "",
              f"- 발행 리듬: {len(per_day)}일에 {len(posts)}편 · 하루 2편 이상 {', '.join(multi) or '없음'}"
              f" · 4일 이상 공백 {', '.join(gaps) or '없음'}",
              "- 품목 분포: " + ", ".join(f"{k} {v}" for k, v in items.most_common())
              + f" (사이트 미취급·기타 {off}편)",
              f"- 문제 있는 글: {len(warn)}편", ""]
    if warn:
        lines += ["## 고칠 것", ""] + warn + [""]
    lines += ["## 글별", ""] + rows + ["",
              "※ 블로그 통계·검색 유입·서치어드바이저 수치는 로그인 화면이라 이 점검에 포함되지 않습니다."]
    return "\n".join(lines)


def main(argv):
    days = int(argv[0]) if argv and argv[0].isdigit() else 14
    report = check(days)
    print(report)
    if "--save" in argv:
        out = os.path.join(ROOT, "ops", "네이버점검", datetime.now(ns.KST).strftime("%Y-%m-%d") + ".md")
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, "w", encoding="utf-8") as f:
            f.write(report + "\n")
        print(f"\n[저장] {out}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
