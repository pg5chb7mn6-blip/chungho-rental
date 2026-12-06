#!/usr/bin/env python3
"""운영 중인 네이버 블로그(blog.naver.com/moe-s)의 최근 글 목록과 본문을 가져온다.

  python3 tools/naver_source.py list             # 최근 글 (날짜 · 글번호 · 제목) 과 사이트판 작성 여부
  python3 tools/naver_source.py text <글번호> <저장경로>   # 본문 텍스트 저장 (유사문서 검사용)

사이트판 글은 네이버 원글과 '같은 주제, 다른 글'이어야 한다. 원글 본문을 받아
tools/similarity_check.py 로 문장 겹침을 재기 위해 쓴다. 원글을 복사해 오는 용도가 아니다.
"""
import html
import json
import os
import re
import sys
import urllib.request
from email.utils import parsedate_to_datetime
from datetime import timezone, timedelta

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(ROOT, "ops", "site.config.json")
LOG = os.path.join(ROOT, "ops", "발행기록.md")
KST = timezone(timedelta(hours=9))
UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148"


def blog_id():
    with open(CONFIG, encoding="utf-8") as f:
        url = (json.load(f).get("naver_blog_url") or "").rstrip("/")
    if not url:
        raise SystemExit("[오류] ops/site.config.json 의 naver_blog_url 이 비어 있습니다.")
    return url.rsplit("/", 1)[-1]


def fetch(url):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", errors="ignore")


def strip_cdata(s):
    return re.sub(r"<!\[CDATA\[|\]\]>", "", s).strip()


def recent_posts():
    xml = fetch(f"https://rss.blog.naver.com/{blog_id()}.xml")
    posts = []
    for item in re.findall(r"<item>(.*?)</item>", xml, re.S):
        title = html.unescape(strip_cdata(re.search(r"<title>(.*?)</title>", item, re.S).group(1)))
        link = strip_cdata(re.search(r"<link>(.*?)</link>", item, re.S).group(1))
        log_no = re.search(r"/(\d{6,})", link).group(1)
        pub = parsedate_to_datetime(re.search(r"<pubDate>(.*?)</pubDate>", item).group(1))
        posts.append({"logNo": log_no, "title": title,
                      "date": pub.astimezone(KST).strftime("%Y-%m-%d %H:%M")})
    return posts


def adapted_log_nos():
    if not os.path.exists(LOG):
        return set()
    with open(LOG, encoding="utf-8") as f:
        return set(re.findall(r"네이버원글:(\d{6,})", f.read()))


def post_text(log_no):
    page = fetch(f"https://m.blog.naver.com/PostView.naver?blogId={blog_id()}&logNo={log_no}")
    paras = re.findall(r'<p class="se-text-paragraph[^"]*"[^>]*>(.*?)</p>', page, re.S)
    lines = [html.unescape(re.sub(r"<[^>]+>", "", p)).replace("​", "").strip() for p in paras]
    return "\n".join(x for x in lines if x)


def main(argv):
    if not argv or argv[0] not in ("list", "text"):
        print(__doc__)
        return 2
    if argv[0] == "list":
        done = adapted_log_nos()
        for p in recent_posts()[:20]:
            mark = "사이트판 있음" if p["logNo"] in done else "-"
            print(f"{p['date']}  {p['logNo']}  [{mark}]  {p['title']}")
        return 0
    if len(argv) != 3:
        print(__doc__)
        return 2
    text = post_text(argv[1])
    if len(text) < 300:
        raise SystemExit(f"[오류] 본문을 거의 가져오지 못했습니다({len(text)}자).")
    with open(argv[2], "w", encoding="utf-8") as f:
        f.write(text + "\n")
    print(f"[저장] {argv[2]}  ({len(text)}자)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
