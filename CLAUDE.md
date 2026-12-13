# 청호렌탈 — 프로젝트 안내

청호나이스 판매점(대리점)(나이스엔지니어링)의 렌탈 견적·상담 사이트이자, 검색 유입을 만들기 위한 블로그 운영 저장소입니다.
GitHub Pages로 서비스됩니다: `https://www.niceeng-rental.co.kr/`

## 이 저장소에서 일할 때 먼저 읽을 것

- `ops/README.md` — 운영 체계 전체
- `ops/진단-유입부진-원인.md` — 왜 유입이 없는지 (2026-09-04 기준 진단)
- `ops/체크리스트-초기세팅.md` — 검색엔진 등록 등 선행 조건

## 매일 발행

`/daily-blog` 스킬을 사용합니다. `keyword-scout` → `blog-writer` → `lead-closer` → `seo-auditor` 순서로 진행합니다.

## 구조

```
index.html              견적 계산기 (data.js 기반, 자바스크립트로 렌더링)
data.js                 제품·요금 데이터 (매월 프로모션 반영 필요)
<제품군>/index.html      정적 랜딩 13종: 정수기·얼음정수기·공기청정기·비데·매트리스·연수기·제습기·사무실 + 가이드 5종
                        (네이버 로봇은 JS를 실행하지 않아 별도 필요)
assets/products/        제품 사진 <제품코드>.webp|png|jpg — 메인 타일이 자동으로 찾아 일러스트를 대체
design/                 메인 화면 시안(noindex). 채택안 B 는 index.html 에 적용됨
blog/                   ⚠ 생성물. 직접 고치지 말 것 — ops/posts/*.md 를 고치고 빌드
sitemap.xml, rss.xml    ⚠ 생성물. tools/build_blog.py 가 갱신
faq/, assets/qa-data.js ⚠ 생성물. ops/faq.json 을 고치고 tools/build_faq.py
assets/qa.js            상담 도우미(모든 공개 페이지 오른쪽 아래). apply_config.py 가 </body> 앞에 넣는다
assets/specs.js         ⚠ 생성물. 상세 시트·비교표 '주요 사양' — tools/build_specs.py (청호나이스몰 공개 정보)
frame/                  침대 프레임 랜딩 (mattress/ 와 짝)
ops/faq.json            고객 질의응답 원본 — 도우미·FAQ 페이지·자동 회신 메일·카카오 답변이 모두 여기서 나온다
ops/apps-script/Code.gs 상담 접수 웹앱 v2(시트 기록·담당자 알림·고객 자동 회신). 사용자가 앱스 스크립트에 붙여 넣고 '기존 배포 수정'으로 반영
ops/자동응답-설정.md      메일·카카오 자동 응답 적용 순서
ops/                    운영 문서·원고·설정
tools/                  빌드·검수 스크립트
```

## 규칙

- 메인(`index.html`)은 애플 스타일 히어로 + 기존 견적 계산기 구조입니다. 계산기가 쓰는 id(`heroStart`, `hsPromo`, `hsOff`, `heroMonth`, `flow`, `quote`)와 `data-qp` 빠른 견적 링크를 지우지 마십시오. 스킨은 `<style>` 맨 끝의 "리뉴얼 스킨" 블록입니다.
- 제품 탐색(마인드맵)·상세 시트·비교는 `index.html` 스크립트의 `XP_MAP`, `xpOpen`, `xpSheet`, `cmpDraw` 입니다. 금액은 전부 `data.js` 에서 계산하며 화면에 숫자를 하드코딩하지 않습니다. 대표 타일의 모델을 바꾸려면 타일의 `data-code`(사무실 타일은 `data-codes`)만 바꾸면 됩니다.
- 화면을 바꾼 뒤에는 `design-director`, 견적 동선을 바꾼 뒤에는 `sales-auditor` 에이전트로 검수합니다.
- 제품 이미지는 제품 코드(`data.js` 의 `p[0]`)로 연결됩니다. `images.js` → `assets/products/` → 일러스트 순서입니다.

- `blog/`, `sitemap.xml`, `rss.xml` 은 **생성물**입니다. 직접 수정하지 말고 `ops/posts/*.md` 를 고친 뒤 `python3 tools/build_blog.py` 를 실행합니다.
- 사업자 정보·인증코드는 `ops/site.config.json` 한 곳에서만 관리하고 `python3 tools/apply_config.py` 로 반영합니다. HTML의 `{{...}}` 를 손으로 고치지 마십시오.
- 페이지를 새로 만들면 `tools/build_blog.py` 의 `STATIC_URLS` 와 `FNAV` 에 추가합니다.
- 사이트 주소를 바꿀 때는 손으로 치환하지 말고 `python3 tools/set_origin.py https://새주소` 를 씁니다. 네이버 서치어드바이저는 **호스트 단위로만** 사이트를 등록받으므로, 하위 경로(`/chungho-rental/`)에 있는 한 네이버 등록이 되지 않습니다.
- 원고에 **확정 렌탈료·위약금 액수·필터 교체 주기를 단정해 쓰지 않습니다.** "제품과 조건에 따라 다릅니다"로 처리합니다. ops/faq.json 답변과 assets/specs.js(필터 '(n개월)'·'…주기' 항목 제거)에도 같은 규칙을 씁니다.
- 고객 질의응답 문구는 `ops/faq.json` 만 고칩니다 → `python3 tools/build_faq.py` → `python3 tools/apply_config.py`. 앱스 스크립트(Code.gs)의 config·faq 구간도 이때 갱신되므로, 바뀌면 사용자에게 다시 붙여 넣고 새 버전 배포하라고 알립니다.
- 상담 폼의 `fEmail`·`fTime`·`fWeb`(봇용 숨은 칸)·`FORM_T0` 와 전송 필드 이름(이름·연락처·이메일·연락희망·메모·견적·요금표·개인정보동의·동의버전·website·경과ms)은 Code.gs 가 그대로 읽습니다. 바꾸면 Code.gs 도 같이 바꿉니다. 견적 문구 형식(`quoteText()`)을 바꾸면 Code.gs `quoteLines_()` 정규식도 확인합니다.
- **임직원 요금 잠금(data.js `RENTAL_SECURE`)은 사번이 아닌 별도 인증 코드로 잠급니다.** 사번·전화번호처럼 공개되었거나 추측 가능한 값은 쓰지 않습니다(2026-12-13 공개된 메일 앞자리로 열리는 문제를 발견해 교체). 코드는 저장소·커밋 메시지·운영 문서·메모리에 남기지 않고 사용자에게 받습니다. data.js 를 새로 만들면 `RENTAL_OLD_KEY=… RENTAL_NEW_KEY=… python3 tools/secure_rekey.py` 로 다시 잠그고 `--check` 로 확인합니다.
- 월 요금표를 바꾼 뒤: `build_faq.py`(의무기간·모델 목록·월 표기) → `build_specs.py`(사양) → `apply_config.py`. index.html 의 description 에 들어 있는 'YYYY년 M월' 도 함께 바꿉니다.
- 본사 공식몰이 아니라 **판매점(대리점)** 입니다. 오인될 표현을 쓰지 않습니다.

## 작업 브랜치

`claude/cheonho-rental-seo-blog-3faixj`
