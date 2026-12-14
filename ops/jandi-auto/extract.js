/**
 * 잔디(evocas.jandi.com) 채팅방 추출·집계 — 브라우저(잔디 로그인 상태)의 콘솔/javascript 도구에서 실행
 * 사용: 이 파일을 통째로 실행 → JD.today=[월,일] 설정 → await JD.collect('서부') ... → JD.report([시작키,끝키])
 * 데이터는 localStorage ext2_<방> 에 누적(고객정보는 대화 밖으로 내보내지 않음).
 * 지표 정의: 인입=유베이스 담당자(POSTERS)가 올린 '접수번호 :' 글 / 응답=POSTERS·EXCL 외 댓글 또는 ✅ /
 * 첫 응답=근무시간(월~금 09~18) 분, 중앙값 / 재인입=이전 글에 나온 숫자 접수번호 / 점수=조치25+일정25+상태15+원인15+고객10+분량10
 */
(function () {
  const JD = window.JD = window.JD || {};
  JD.year = 2026; JD.today = JD.today || [12, 14];
  JD.POSTERS = new Set(['이동열', '김유진', '김영인', '신광식']); JD.EXCL = new Set(['최재호']);
  JD.rooms = ['서부', '동부', '영남', '호남', '본사'];
  JD.sleep = ms => new Promise(r => setTimeout(r, ms));
  /** 주 구분: 11월 1~5주(5주=11/30), 12월 6주=12/1~12/4, 7주=12/7~12/11, 8주=12/14~12/18 */
  JD.week = k => k >= 1102 && k <= 1106 ? 1 : k >= 1109 && k <= 1113 ? 2 : k >= 1116 && k <= 1120 ? 3 : k >= 1123 && k <= 1127 ? 4 : k == 1130 ? 5 : k >= 1201 && k <= 1204 ? 6 : k >= 1207 && k <= 1211 ? 7 : k >= 1214 && k <= 1218 ? 8 : k >= 1221 && k <= 1225 ? 9 : k >= 1228 && k <= 1231 ? 10 : 0;
  JD.norm = function (tip) {
    if (!tip) return null; let m, mo, d; const t0 = new Date(JD.year, JD.today[0] - 1, JD.today[1]);
    if (tip.startsWith('오늘')) { mo = t0.getMonth() + 1; d = t0.getDate(); }
    else if (tip.startsWith('어제')) { const y = new Date(t0.getTime() - 86400000); mo = y.getMonth() + 1; d = y.getDate(); }
    else { m = tip.match(/(\d+)월 (\d+)일/); if (!m) return null; mo = +m[1]; d = +m[2]; }
    const t = tip.match(/(AM|PM) (\d+):(\d+)/); if (!t) return null; const h = +t[2] % 12 + (t[1] === 'PM' ? 12 : 0);
    return { mo, d, h, mi: +t[3], ts: new Date(JD.year, mo - 1, d, h, +t[3]).getTime(), key: mo * 100 + d };
  };
  JD.parse = function (a) {
    const rows = [...a.querySelectorAll('.message')], out = []; let author = '', cur = null;
    for (const r of rows) {
      const mi = r.querySelector('.msg-item'), att = r.querySelector('.msg-attach'), nm = r.querySelector('.member-names'); if (nm) author = nm.innerText.trim();
      if (att && !mi) { const t = att.innerText.split('\n').map(s => s.trim()).filter(Boolean); cur = { a: t[0] || '', dt: t[1] || '', case: ((att.innerText.match(/접수번호\s*:\s*([^\s]*?)(?=관할|\s|$)/) || [])[1] || '') }; continue; }
      if (!mi) continue; const type = mi.getAttribute('chat-type'), id = mi.getAttribute('message-id'), tm = r.querySelector('time.fn-time-stamp'), tip = tm ? tm.getAttribute('tooltip') : '';
      const cl = mi.cloneNode(true); cl.querySelectorAll('.jnd-reaction,.link-to-comment,.msg-header,time,.msg-extra,.blank_block,.msg-hover').forEach(x => x.remove());
      const txt = cl.innerText.replace(/\n{3,}/g, '\n\n').trim();
      const rx = [...mi.querySelectorAll('.reaction-block')].map(b => ({ e: (b.querySelector('.reaction-icon') || {}).innerText, n: +(b.querySelector('.reaction-count') || { innerText: '1' }).innerText, m: b.classList.contains('mine') }));
      if (type !== 'comment') cur = { pid: id };
      out.push({ id, type, author: nm ? author : '?' + author, tip, txt, rx, origin: type === 'comment' ? cur : null });
    } return out;
  };
  /** 현재 열린 방을 맨 아래로 이동 후 위로 스크롤하며 수집, 기존 저장분과 id 기준으로 합침. cutoff=[월,일] 이전 날짜가 보이면 중단 */
  JD.collect = async function (room, cutoff) {
    cutoff = cutoff || [11, 26]; const a = document.querySelector('article.msgs-stage'); const sb = document.querySelector('.scroll-to-bottom-container');
    if (sb) { sb.click(); await JD.sleep(2500); } a.scrollTop = a.scrollHeight; await JD.sleep(1500);
    const seen = new Map(); try { JSON.parse(localStorage['ext2_' + room] || '[]').forEach(x => seen.set(x.id, x)); } catch (e) {}
    const take = () => { for (const x of JD.parse(a)) { const o = seen.get(x.id); if (!o) seen.set(x.id, x); else { if (o.author.startsWith('?') && !x.author.startsWith('?')) o.author = x.author; if (!o.origin && x.origin) o.origin = x.origin; if (x.rx.length >= o.rx.length) o.rx = x.rx; if (x.tip && /^(오늘|어제)/.test(o.tip) === false) { } else if (x.tip) o.tip = x.tip; } } };
    take(); let prev = -1, still = 0;
    for (let i = 0; i < 120; i++) {
      a.scrollTop = 0; await JD.sleep(900); take();
      const ds = [...a.querySelectorAll('.date-divider')].map(x => x.innerText.match(/(\d+)월 (\d+)일/)).filter(Boolean).map(m => [+m[1], +m[2]]);
      if (ds.length && (ds[0][0] < cutoff[0] || (ds[0][0] == cutoff[0] && ds[0][1] <= cutoff[1]))) break;
      if (a.scrollHeight === prev) { still++; if (still >= 4) break; } else still = 0; prev = a.scrollHeight;
    }
    const arr = [...seen.values()]; localStorage['ext2_' + room] = JSON.stringify(arr); return { room, n: arr.length };
  };
  /** 사이드바에서 방 이동 */
  JD.go = async function (name) { const el = [...document.querySelectorAll('[class*="lnb"] *')].find(e => e.children.length === 0 && e.innerText && e.innerText.trim() === name); if (!el) return 'nf'; el.click(); await JD.sleep(3000); return document.title; };
  JD.dt = n => { const h12 = n.h % 12 === 0 ? 12 : n.h % 12, p = v => String(v).padStart(2, '0'); return '2026/' + p(n.mo) + '/' + p(n.d) + ' ' + (n.h >= 12 ? 'PM' : 'AM') + ' ' + p(h12) + ':' + p(n.mi); };
  JD.case = t => ((t.match(/접수번호\s*:\s*([^\s\n]*?)(?=관할|\s|$)/) || [])[1] || '');
  JD.load = function (room) {
    const a = JSON.parse(localStorage['ext2_' + room]).map(x => ({ ...x, author: x.author.replace(/^\?/, '') })); a.sort((p, q) => (+p.id) - (+q.id)); a.forEach(x => x.n = JD.norm(x.tip));
    for (let i = 0; i < a.length; i++) { if (a[i].n) continue; let p = i - 1; while (p >= 0 && !a[p].n) p--; let q = i + 1; while (q < a.length && !a[q].n) q++; const base = p >= 0 ? a[p].n : (q < a.length ? a[q].n : null); if (!base) continue; let ts = base.ts; if (p >= 0 && q < a.length) { const f = (+a[i].id - +a[p].id) / (+a[q].id - +a[p].id); ts = a[p].n.ts + f * (a[q].n.ts - a[p].n.ts); } const dd = new Date(ts); a[i].n = { mo: dd.getMonth() + 1, d: dd.getDate(), h: dd.getHours(), mi: dd.getMinutes(), ts, key: (dd.getMonth() + 1) * 100 + dd.getDate(), est: true }; }
    return a;
  };
  JD.posts = function (room) {
    const a = JD.load(room); const posts = a.filter(x => x.type === 'text' && JD.POSTERS.has(x.author) && /접수번호\s*:/.test(x.txt) && x.n);
    posts.forEach(p => { p.dts = JD.dt(p.n); p.case = JD.case(p.txt); p.kind = ((p.txt.match(/인입유형\s*:\s*(.*?)(?=내용·증상|$)/s) || [])[1] || '').replace(/\s+/g, ' ').trim(); p.cm = []; });
    const pById = new Map(posts.map(p => [p.id, p]));
    a.filter(c => c.type === 'comment' && c.origin && c.n).forEach(c => { let p = null; if (c.origin.pid) p = pById.get(c.origin.pid); else p = posts.find(q => q.author === c.origin.a && q.dts === c.origin.dt && (!c.origin.case || !q.case || c.origin.case === q.case)); if (p && c.n.ts >= p.n.ts - 60000) p.cm.push(c); });
    return { a, posts };
  };
  JD.wmin = function (t0, t1) { if (t1 <= t0) return 0; let tot = 0; const d = new Date(t0); d.setHours(0, 0, 0, 0); for (; d.getTime() < t1; d.setDate(d.getDate() + 1)) { const dow = d.getDay(); if (dow === 0 || dow === 6) continue; const s = new Date(d); s.setHours(9, 0, 0, 0); const e = new Date(d); e.setHours(18, 0, 0, 0); const lo = Math.max(t0, s.getTime()), hi = Math.min(t1, e.getTime()); if (hi > lo) tot += (hi - lo) / 60000; } return Math.round(tot); };
  JD.isResp = c => !JD.POSTERS.has(c.author) && !JD.EXCL.has(c.author);
  JD.stats = function (room) {
    const { posts } = JD.posts(room); const seen = new Set();
    posts.forEach(p => { p.re = !!(p.case && /^\d{6,}$/.test(p.case) && seen.has(p.case)); if (p.case) seen.add(p.case); p.rr = p.cm.filter(JD.isResp); p.chk = p.rx.some(r => /✅/.test(r.e)); p.ok = p.rr.length > 0 || p.chk; p.fr = p.rr.length ? JD.wmin(p.n.ts, Math.min(...p.rr.map(c => c.n.ts))) : null; p.w = JD.week(p.n.key); });
    return posts;
  };
  JD.agg = function (ps) { const n = ps.length, re = ps.filter(p => p.re).length, ok = ps.filter(p => p.ok).length; const m = ps.map(p => p.fr).filter(v => v != null).sort((x, y) => x - y); return { n, re, ok, md: m.length ? m[Math.floor((m.length - 1) / 2)] : null }; };
  JD.score = function (t) {
    t = (t || '').replace(/\s+/g, ' ').trim(); if (!t) return null; const core = t.replace(/[!~.,?^;ㅎㅋ\s]/g, ''); if (core.length <= 14 && /^(네|넵|넹|예|감사|확인|알겠|죄송|수고|좋은|옙|아|오|굿|ㅇㅇ)/.test(core)) return null;
    const cnt = re => (t.match(re) || []).length; let act = 0; if (/조치\s*:/.test(t)) act += 13; const av = cnt(/확인|진행|안내|접수|연락|방문|발송|전달|요청|수리|처리|교체|이관|취소|설치|배송|수거|통화|컨택|문의|재접수|입고/g); act += av >= 3 ? 12 : av >= 1 ? 6 : 0; act = Math.min(25, act);
    let sch = 0; const sv = cnt(/\d+\s*일|\d+\s*월|오늘|금일|익일|내일|이번\s*주|다음\s*주|금주|차주|[월화수목금]요일|오전|오후|\d+\s*시|입고\s*예정|도착|즉시|바로|당일/g); sch = sv >= 3 ? 25 : sv === 2 ? 20 : sv === 1 ? 12 : 0; if (/다음\s*안내\s*:/.test(t)) sch = Math.min(25, sch + 8);
    const st = /처리완료|처리중|추가확인필요|수리\s*완료|완료|입고|출고|진행\s*중|진행중|대기|확인\s*중|부재|예정|접수/.test(t) ? 15 : 0;
    const wv = cnt(/때문|으로\s*인해|원인|사유|지연|부품|재고|누락|부재|없음|불가|결번|미도착|오기입|증상|고장|불량|소통|착오|테스트/g), why = wv >= 2 ? 15 : wv === 1 ? 8 : 0;
    const cu = /고객|통화|컨택|연락|안내|문자/.test(t) ? 10 : 0, vol = t.length >= 120 ? 10 : t.length >= 60 ? 7 : t.length >= 30 ? 4 : t.length >= 15 ? 2 : 0;
    return Math.min(100, act + sch + st + why + cu + vol);
  };
  /** 구간(주 번호 배열)별 센터 4곳·본사 집계 + 답변 점수(댓글 시점 기준). 고객정보 없이 숫자만 반환 */
  JD.report = function (weeks) {
    const out = {}, C = ['서부', '동부', '영남', '호남'];
    JD.rooms.forEach(r => {
      const ps = JD.stats(r), a = JD.load(r), o = {};
      weeks.forEach(w => {
        const g = JD.agg(ps.filter(p => p.w === w)); const sc = a.filter(x => x.type === 'comment' && !JD.POSTERS.has(x.author) && x.n && JD.week(x.n.key) === w).map(x => JD.score(x.txt)).filter(v => v != null);
        g.an = sc.length; g.sum = sc.reduce((p, q) => p + q, 0); g.full = sc.filter(v => v >= 60).length; g.sm = sc.filter(v => v < 35).length; g.unans = ps.filter(p => p.w === w && !p.ok).length;
        g.days = {}; ps.filter(p => p.w === w).forEach(p => { g.days[p.n.key] = (g.days[p.n.key] || 0) + 1; }); o[w] = g;
      }); out[r] = o;
    }); return out;
  };
  return 'JD ready';
})();
