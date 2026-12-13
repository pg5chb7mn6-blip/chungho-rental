/* 청호렌탈 상담 도우미 — 브라우저 안에서만 답한다(입력한 질문은 저장하거나 외부로 보내지 않음).
   답변: assets/qa-data.js (tools/build_faq.py 가 ops/faq.json 으로 생성)
   요금: /data.js (제품 이름·가격 질문이 나왔을 때만 불러옴, 견적 계산기와 같은 데이터)
   규칙: 금액은 data.js 에서 계산해 조건(신규·의무기간·관리 방식)과 함께 보여 주고, 위약금 액수·필터 개월 수는 말하지 않는다. */
(function () {
  'use strict';
  if (window.__qaInit) return;
  window.__qaInit = true;

  var script = document.currentScript;
  var ORIGIN = location.origin;
  try { if (script && script.src) ORIGIN = new URL(script.src, location.href).origin; } catch (e) {}
  var Q = window.QA_DATA;
  if (!Q || !Q.items) return;

  // [질문 패턴, [[요금표 제품군, 제품명 필터, 표시 이름], ...]]
  var GROUP_KW = [
    [/비데/, [['비데군', null, '비데']]], [/청정기/, [['공기청정기', null, '공기청정기']]],
    [/매트리스/, [['(홈케어)매트리스', /매트리스/, '매트리스']]],
    [/프레임|침대/, [['(홈케어)매트리스', /프레임/, '침대 프레임']]],
    [/파운데이션/, [['(홈케어)매트리스', /파운데이션/, '파운데이션']]],
    [/얼음/, [['얼음정수기', null, '얼음정수기']]], [/연수기/, [['연수기군', null, '연수기']]],
    [/제습/, [['제습기', null, '제습기']]], [/커피|휘카페/, [['휘카페', null, '커피 정수기']]],
    [/정수기/, [['냉온정수기', null, '냉온정수기'], ['냉정수기', null, '냉정수기'], ['일반정수기', null, '정수기']]]
  ];
  var GENERIC = /청호나이스|청호|정수기|공기청정기|청정기|매트리스|비데|렌탈|시판전용|홈케어|스프링에어|항균|살균|가습|제습|\s/g;
  var PRICE_WORDS = /얼마|렌탈료|렌탈비|가격|요금|금액|월\s?\d|비용|견적/;

  /* ── 작은 DOM 도우미 (사용자 입력은 항상 textContent 로만 넣는다) ── */
  function h(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'cls') n.className = attrs[k];
      else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
      else n.setAttribute(k, attrs[k]);
    }
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function safeHref(u) { return /^(https:\/\/|tel:|#)/.test(u || '') ? u : ORIGIN + '/'; }
  function won(f) { return Math.round(f * 1000).toLocaleString('ko-KR') + '원'; }
  function track(r) { try { if (window.gtag) window.gtag('event', 'qa_ask', { qa_result: r }); } catch (e) {} }
  var norm = function (s) { return String(s || '').toLowerCase().normalize('NFKC').trim(); };

  /* ── 스타일 ── */
  var css = ''
    + '.qa-fab{position:fixed;right:16px;bottom:16px;z-index:190;display:flex;align-items:center;gap:8px;height:54px;padding:0 20px 0 16px;'
    + 'border:0;border-radius:999px;background:#1d1d1f;color:#fff;font-weight:700;font-size:15px;line-height:1;font-family:inherit;letter-spacing:-.02em;cursor:pointer;'
    + 'box-shadow:0 10px 30px -10px rgba(0,0,0,.45);transition:bottom .25s ease,opacity .2s ease,transform .2s ease}'
    + '.qa-fab:hover{transform:translateY(-1px)}.qa-fab:focus-visible{outline:3px solid #0a63e8;outline-offset:3px}'
    + '.qa-fab svg{width:22px;height:22px;flex:0 0 auto}.qa-fab.hide{opacity:0;pointer-events:none}'
    + '.qa-panel{position:fixed;right:16px;bottom:16px;z-index:230;width:380px;max-width:calc(100vw - 32px);height:min(620px,calc(100vh - 100px));'
    + 'display:none;flex-direction:column;background:#fff;color:#1d1d1f;border-radius:22px;overflow:hidden;'
    + 'box-shadow:0 24px 70px -20px rgba(0,0,0,.45),0 0 0 1px rgba(0,0,0,.06);font-family:inherit}'
    + '.qa-panel.open{display:flex}'
    + '.qa-hd{display:flex;align-items:center;gap:10px;padding:14px 12px 12px 18px;border-bottom:1px solid #ececf0}'
    + '.qa-hd b{display:block;font-size:16px;letter-spacing:-.03em}.qa-hd small{display:block;font-size:12px;color:#6e6e73;margin-top:2px}'
    + '.qa-x{margin-left:auto;width:44px;height:44px;border:0;border-radius:50%;background:#f2f2f5;font-size:22px;line-height:1;cursor:pointer;color:#1d1d1f}'
    + '.qa-log{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:14px 14px 6px;background:#f7f7f9}'
    + '.qa-msg{max-width:88%;margin:0 0 10px;padding:11px 14px;border-radius:16px;font-size:14.5px;line-height:1.65;word-break:keep-all;overflow-wrap:anywhere}'
    + '.qa-bot{background:#fff;border:1px solid #ececf0;border-top-left-radius:6px}'
    + '.qa-me{margin-left:auto;background:#0a63e8;color:#fff;border-top-right-radius:6px}'
    + '.qa-msg h4{margin:0 0 4px;font-size:14.5px;letter-spacing:-.02em}.qa-msg p{margin:0}'
    + '.qa-msg .qa-note{margin-top:8px;font-size:12px;color:#6e6e73}'
    + '.qa-msg ul{margin:6px 0 0;padding-left:18px}.qa-msg li{margin:2px 0}'
    + '.qa-act{display:inline-flex;align-items:center;min-height:40px;margin-top:9px;padding:8px 14px;border-radius:999px;'
    + 'background:#eef4fe;color:#0a63e8;font-weight:700;font-size:13.5px;text-decoration:none}'
    + '.qa-chips{display:flex;flex-wrap:wrap;gap:7px;margin:2px 0 12px}'
    + '.qa-chip{min-height:38px;padding:7px 13px;border-radius:999px;border:1px solid #d7d7de;background:#fff;color:#1d1d1f;'
    + 'font-weight:600;font-size:13.5px;line-height:1.2;font-family:inherit;cursor:pointer}.qa-chip:hover{border-color:#0a63e8;color:#0a63e8}'
    + '.qa-form{display:flex;gap:8px;padding:10px 12px;border-top:1px solid #ececf0;background:#fff;margin:0}'
    + '.qa-form input{flex:1;min-width:0;height:46px;padding:0 14px;border-radius:14px;border:1.5px solid #e1e1e7;font-size:16px;font-family:inherit;background:#fbfbfd;color:#1d1d1f}'
    + '.qa-form input:focus{outline:none;border-color:#0a63e8;background:#fff}'
    + '.qa-form button{height:46px;padding:0 16px;border:0;border-radius:14px;background:#0a63e8;color:#fff;font-weight:700;font-size:15px;font-family:inherit;cursor:pointer}'
    + '.qa-ft{display:flex;gap:6px;padding:0 12px 12px;background:#fff}'
    + '.qa-ft a{flex:1;display:flex;align-items:center;justify-content:center;min-height:42px;border-radius:12px;font-weight:700;font-size:13.5px;text-decoration:none}'
    + '.qa-ft .t{background:#f2f2f5;color:#1d1d1f}.qa-ft .k{background:#fee500;color:#191600}.qa-ft .c{background:#1d1d1f;color:#fff}'
    + '.qa-typing{display:inline-block;width:42px;text-align:center;letter-spacing:2px;color:#86868b}'
    + '@media(max-width:600px){.qa-fab{padding:0;width:56px;height:56px;justify-content:center}.qa-fab span{display:none}'
    + '.qa-panel{left:0;right:0;bottom:0;width:auto;max-width:none;height:min(82vh,680px);border-radius:22px 22px 0 0;padding-bottom:env(safe-area-inset-bottom)}}'
    + '@media print{.qa-fab,.qa-panel{display:none!important}}'
    + '@media(prefers-reduced-motion:reduce){.qa-fab{transition:none}}';
  document.head.appendChild(h('style', { text: css }));

  /* ── 화면 구성 ── */
  var icon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.8 7L4 20l1.1-4.4A8 8 0 1 1 21 12z"/><path d="M9 10h6M9 13.5h4"/></svg>';
  var fab = h('button', { cls: 'qa-fab', type: 'button', 'aria-label': '상담 도우미 열기', 'aria-expanded': 'false', 'aria-controls': 'qaPanel' });
  fab.innerHTML = icon;
  fab.appendChild(h('span', { text: '궁금한 점 묻기' }));
  var log = h('div', { cls: 'qa-log', 'aria-live': 'polite' });
  var input = h('input', { type: 'text', maxlength: '120', placeholder: '예: B400 비데 얼마예요? / 이사 가면?', 'aria-label': '질문 입력', enterkeyhint: 'send', autocomplete: 'off' });
  var form = h('form', { cls: 'qa-form', onsubmit: function (ev) { ev.preventDefault(); ask(input.value); input.value = ''; } },
    [input, h('button', { type: 'submit', text: '묻기' })]);
  var closeBtn = h('button', { cls: 'qa-x', type: 'button', 'aria-label': '상담 도우미 닫기', text: '×', onclick: function () { toggle(false); } });
  var ft = h('div', { cls: 'qa-ft' }, [
    Q.phone ? h('a', { cls: 't', href: 'tel:' + Q.phone, text: '전화 상담' }) : null,
    Q.kakao ? h('a', { cls: 'k', href: safeHref(Q.kakao), target: '_blank', rel: 'noopener nofollow', text: '카카오톡' }) : null,
    h('a', { cls: 'c', href: ORIGIN + '/#contact', text: '상담 신청' })
  ]);
  var panel = h('div', { cls: 'qa-panel', id: 'qaPanel', role: 'dialog', 'aria-label': '상담 도우미' }, [
    h('div', { cls: 'qa-hd' }, [h('div', null, [h('b', { text: '상담 도우미' }), h('small', { text: '청호나이스 판매점 · 자동 안내' })]), closeBtn]),
    log, form, ft
  ]);
  document.body.appendChild(fab);
  document.body.appendChild(panel);

  function msg(kind, kids) {
    var m = h('div', { cls: 'qa-msg ' + (kind === 'me' ? 'qa-me' : 'qa-bot') }, kids);
    log.appendChild(m);
    log.scrollTop = log.scrollHeight;
    return m;
  }
  function chips(list) {
    return h('div', { cls: 'qa-chips' }, list.map(function (t) {
      return h('button', { cls: 'qa-chip', type: 'button', text: t, onclick: function () { ask(t); } });
    }));
  }
  function welcome() {
    msg('bot', [
      h('p', { text: '안녕하세요. 청호나이스 렌탈 상담 도우미예요. 요금·위약금·설치·관리처럼 자주 묻는 질문에 바로 답해 드리고, 제품 이름(예: B400, 하이마운틴, 듀얼 드림)을 적으면 ' + Q.month + ' 렌탈료를 찾아 드려요.' }),
      h('p', { cls: 'qa-note', text: '자동 안내라 실제 계약 조건과 다를 수 있어요. 입력하신 내용은 저장되거나 전송되지 않습니다.' })
    ]);
    log.appendChild(chips(['렌탈료는 얼마인가요?', 'B400 비데 렌탈료', '위약금이 있나요?', '이사 가면 어떻게 하나요?', '침대 프레임도 렌탈되나요?', '설치는 언제 해 주나요?']));
  }

  var opened = false, lastFocus = null;
  function toggle(on, q) {
    if (on && !opened) { opened = true; welcome(); }
    panel.classList.toggle('open', !!on);
    fab.setAttribute('aria-expanded', on ? 'true' : 'false');
    fab.classList.toggle('hide', !!on);
    if (on) { lastFocus = document.activeElement; if (q) ask(q); setTimeout(function () { input.focus({ preventScroll: true }); }, 30); }
    else { if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true }); schedule(); }
  }
  fab.addEventListener('click', function () { toggle(true); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape' && panel.classList.contains('open')) toggle(false); });
  document.addEventListener('click', function (ev) {
    var t = ev.target && ev.target.closest ? ev.target.closest('[data-qa-open]') : null;
    if (t) { ev.preventDefault(); toggle(true, t.getAttribute('data-qa-q') || ''); }
  });

  /* ── 질문 → 안내 고르기 (메일 자동 회신과 같은 점수 규칙) ── */
  function matchFaq(t, n) {
    var flat = t.replace(/\s+/g, ''), out = [];
    Q.items.forEach(function (f) {
      var s = 0;
      f.k.forEach(function (kw) {
        if (!kw) return;
        var hit;
        if (/^[a-z0-9/]{1,3}$/.test(kw)) {   // as·ro·lg 같은 짧은 영문은 단어로만 (asdf 에 as 가 걸리지 않게)
          hit = new RegExp('(^|[^a-z0-9])' + kw.replace('/', '\\/') + '([^a-z0-9]|$)').test(t);
        } else {
          hit = t.indexOf(kw) >= 0 || flat.indexOf(kw.replace(/\s+/g, '')) >= 0;
        }
        if (hit) s += kw.length >= 3 ? 2 : 1;
      });
      if (s > 0) out.push({ f: f, s: s });
    });
    out.sort(function (a, b) { return b.s - a.s; });
    if (out.length > 1 && out[1].s < out[0].s / 2) out = out.slice(0, 1);
    return out.slice(0, n).map(function (x) { return x.f; });
  }
  function faqCard(f) {
    var kids = [h('h4', { text: f.q }), h('p', { text: f.a })];
    if (f.l) kids.push(h('a', { cls: 'qa-act', href: safeHref(f.l.u), text: f.l.t + ' →' }));
    return kids;
  }

  /* ── 제품·가격 찾기 (data.js) ── */
  function loadData() {
    if (window.RENTAL_DATA) return Promise.resolve(window.RENTAL_DATA);
    return new Promise(function (res) {
      var s = h('script', { src: ORIGIN + '/data.js' });
      s.onload = function () { res(window.RENTAL_DATA || null); };
      s.onerror = function () { res(null); };
      document.head.appendChild(s);
    });
  }
  var isSelf = function (r, D) { return r[4] >= 12 || /1$/.test(D.r[r[1]]); };
  function careLabel(r, D) { return isSelf(r, D) ? '자가관리' : (r[4] ? '방문관리(' + r[4] + '개월 점검)' : '방문관리'); }
  function newRows(D, pis) {   // 신규 고객(S·S1) 기준, 교육기관 전용 제외
    return D.t.filter(function (r) { return pis.indexOf(r[0]) >= 0 && /^S1?$/.test(D.r[r[1]]) && !r[8]; });
  }
  function core(name) {
    return norm(name).replace(/\([^)]*\)/g, '').replace(/\b(s|ss|q|k|lk|medium|hard)\b/g, '').replace(GENERIC, '');
  }
  function findProducts(D, t) {
    var flat = t.replace(/[\s-]+/g, ''), groups = {}, order = [];
    D.p.forEach(function (p, i) {
      var model = norm(p[1]).replace(/[\s-]+/g, ''), c = core(p[2]);
      var codes = (norm(p[2]).match(/[a-z]{1,3}\d{2,4}[a-z]?/g) || []);
      var hit = (model.length >= 5 && flat.indexOf(model) >= 0)
        || codes.some(function (x) { return flat.indexOf(x) >= 0; })
        || (c.length >= 3 && flat.indexOf(c) >= 0);
      if (hit) { if (!groups[c]) { groups[c] = []; order.push(c); } groups[c].push(i); }
    });
    return order.slice(0, 3).map(function (k) { return groups[k]; });
  }
  function quoteLink(D, gi, r) {
    var care = r && isSelf(r, D) ? '자가관리' : '방문관리';
    return ORIGIN + '/?c=' + encodeURIComponent('개인') + '&s=S&m=' + encodeURIComponent(care)
      + '&o=' + (r ? r[2] : 60) + '&g=' + encodeURIComponent(D.g[gi]) + '#quote';
  }
  function productCard(D, pis) {
    var rows = newRows(D, pis).sort(function (a, b) { return a[6][0] - b[6][0]; });
    var p = D.p[pis[0]];
    var title = pis.length > 1 ? p[2].replace(/\([^)]*\)\s*$/, '').replace(/\s(SS|S|Q|K|LK)$/, '').trim() : p[2];
    var kids = [h('h4', { text: title + (p[1] ? ' · ' + p[1] : '') })];
    if (!rows.length) {
      kids.push(h('p', { text: '이 제품은 신규 고객 요금이 요금표에 없어요. 조건에 맞는 금액은 담당자가 확인해 드립니다.' }));
      return kids;
    }
    var seen = {}, list = [];
    rows.forEach(function (r) {
      var key = r[2] + '|' + careLabel(r, D);
      if (seen[key] || list.length >= 3) return;
      seen[key] = 1;
      list.push(h('li', { text: '의무 ' + r[2] + '개월 · ' + careLabel(r, D) + ' — 월 ' + won(r[6][0]) }));
    });
    kids.push(h('p', { text: '신규 고객 기준 월 렌탈료(' + Q.month + ' 요금표, 부가세 포함), 낮은 순:' }));
    kids.push(h('ul', null, list));
    if (pis.length > 1) kids.push(h('p', { cls: 'qa-note', text: '사이즈·색상에 따라 ' + pis.length + '가지 구성이 있어 금액이 다를 수 있어요.' }));
    kids.push(h('p', { cls: 'qa-note', text: '패키지(2대 이상)·재렌탈·행사 조건이면 금액이 달라집니다. 최종 금액은 계약 때 확정돼요.' }));
    kids.push(h('a', { cls: 'qa-act', href: quoteLink(D, p[3], rows[0]), text: '견적 계산기에서 보기 →' }));
    return kids;
  }
  function groupCard(D, specs) {
    var kids = [h('h4', { text: '제품군별 시작 금액 (' + Q.month + ', 신규 고객)' })], ul = [], first = null;
    specs.forEach(function (sp) {
      var gi = D.g.indexOf(sp[0]);
      if (gi < 0) return;
      var pis = [];
      D.p.forEach(function (p, i) { if (p[3] === gi && (!sp[1] || sp[1].test(p[2]))) pis.push(i); });
      var rows = newRows(D, pis).sort(function (a, b) { return a[6][0] - b[6][0]; });
      if (!rows.length) return;
      var r = rows[0];
      if (!first) first = [gi, r];
      ul.push(h('li', { text: sp[2] + ': 월 ' + won(r[6][0]) + '부터 (' + D.p[r[0]][2] + ' · 의무 ' + r[2] + '개월 · ' + careLabel(r, D) + ')' }));
    });
    if (!ul.length) return null;
    kids.push(h('ul', null, ul));
    kids.push(h('p', { cls: 'qa-note', text: '부가세 포함 금액이며 모델·의무기간·관리 방식에 따라 달라져요. 모델 이름을 적어 주시면 그 제품 금액을 찾아 드려요.' }));
    kids.push(h('a', { cls: 'qa-act', href: quoteLink(D, first[0], first[1]), text: '견적 계산기에서 비교하기 →' }));
    return kids;
  }
  function fallback() {
    return [
      h('p', { text: '정확한 답을 찾지 못했어요. 아래처럼 물어보시거나, 담당자에게 바로 문의해 주세요.' }),
      chips(['렌탈료는 얼마인가요?', '위약금이 있나요?', '설치는 언제 해 주나요?']),
      h('a', { cls: 'qa-act', href: ORIGIN + '/#contact', text: '상담 신청 남기기 →' })
    ];
  }

  var busy = false;
  function ask(raw) {
    var text = String(raw || '').slice(0, 120).trim();
    if (!text || busy) return;
    msg('me', [text]);
    var t = norm(text), faq = matchFaq(t, 2);
    if (/^(안녕|하이|hello|hi)(하세요|요)?[!.?~\s]*$/.test(t)) { msg('bot', [h('p', { text: '안녕하세요! 궁금한 제품이나 조건을 편하게 적어 주세요.' })]); return; }
    busy = true;
    var typing = msg('bot', [h('span', { cls: 'qa-typing', text: '•••', 'aria-label': '답변 준비 중' })]);
    loadData().then(function (D) {
      typing.remove();
      var result = 'none', prods = D ? findProducts(D, t) : [];
      if (prods.length) { prods.forEach(function (pis) { msg('bot', productCard(D, pis)); }); result = 'product'; }
      else if (D && PRICE_WORDS.test(t)) {
        var names = [];
        GROUP_KW.forEach(function (g) { if (g[0].test(t)) names = names.concat(g[1]); });
        var card = names.length ? groupCard(D, names) : null;
        if (card) { msg('bot', card); result = 'group'; }
      }
      faq.forEach(function (f) {
        if (result !== 'none' && f.id === 'fee') return;   // 금액을 이미 보여 줬으면 일반 요금 안내는 생략
        msg('bot', faqCard(f));
        if (result === 'none') result = 'faq';
      });
      if (result === 'none') msg('bot', fallback());
      track(result);
    }).catch(function () { typing.remove(); msg('bot', fallback()); }).then(function () { busy = false; });
  }

  /* ── 하단 고정 바(견적 바·모바일 상담 바·비교 버튼)를 피해 버튼 위치 조정, 전체 화면 창이 열리면 숨김 ── */
  var raf = 0;
  function place() {
    raf = 0;
    if (panel.classList.contains('open')) return;
    var vw = window.innerWidth, vh = window.innerHeight, off = 16, hide = false;
    for (var i = 0; i < 6; i++) {
      var x = vw - 44, y = vh - off - 28, els = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [], bump = 0;
      for (var j = 0; j < els.length; j++) {
        var el = els[j];
        if (el === fab || fab.contains(el)) continue;
        var f = el;
        while (f && f !== document.body && f !== document.documentElement && getComputedStyle(f).position !== 'fixed') f = f.parentElement;
        if (!f || f === document.body || f === document.documentElement) continue;
        var rc = f.getBoundingClientRect();
        if (rc.height > vh * 0.5) { hide = true; break; }
        bump = Math.max(bump, vh - rc.top + 12);
      }
      if (hide || !bump || bump <= off) break;
      off = bump;
    }
    fab.style.bottom = 'calc(' + Math.min(off, vh * 0.6) + 'px + env(safe-area-inset-bottom,0px))';
    fab.classList.toggle('hide', hide);
  }
  function schedule() { if (!raf) raf = requestAnimationFrame(place); }
  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', schedule);
  setInterval(schedule, 800);
  schedule();
})();
