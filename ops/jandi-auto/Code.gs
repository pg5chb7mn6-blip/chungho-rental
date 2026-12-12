/**
 * 잔디 접수·답변 자동 집계 (Google Apps Script)
 * - 양식 페이지에서 [복사하기]를 누르면 접수·답변 기록이 구글시트 'log' 탭에 쌓입니다(고객명·연락처·자유 입력 본문은 저장하지 않음).
 * - 매주 금요일 18시대에 주간 리포트 메일을 보내고 'weekly' 탭에 집계를 남깁니다.
 * - 대시보드는 이 웹앱 주소(?mode=json)에서 주간 집계를 읽습니다.
 * - 평일 업무시간에 2시간 넘게 답변이 없는 접수는 (설정 시) 잔디 Incoming Webhook으로 해당 방에 알립니다.
 * 설정 방법은 같은 폴더의 README.md 를 보세요.
 */

// ===== 순수 로직(시트·메일과 무관, 로컬 테스트 가능) =====
var CENTERS = ['서부센터', '동부센터', '영남센터', '호남센터', '본사'];
var KST = 9 * 3600000;

/** KST 기준 달력 정보(요일 0=일, 시, 분, 날짜 시작) */
function kst_(ms) { var d = new Date(ms + KST); return { dow: d.getUTCDay(), h: d.getUTCHours(), m: d.getUTCMinutes(), day0: Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - KST }; }

/** 근무시간(월~금 09~18시, KST)만 센 경과 분 */
function workMinutes(a, b) {
  if (b <= a) return 0;
  var total = 0, t = a, guard = 0;
  while (t < b && guard++ < 400) {
    var k = kst_(t), s = k.day0 + 9 * 3600000, e = k.day0 + 18 * 3600000, nextDay = k.day0 + 86400000;
    if (k.dow >= 1 && k.dow <= 5) {
      var from = Math.max(t, s), to = Math.min(b, e);
      if (to > from) total += (to - from) / 60000;
    }
    t = nextDay;
  }
  return Math.round(total);
}

/** ms가 속한 주의 월요일 00:00(KST) */
function weekStart(ms) { var k = kst_(ms); var back = (k.dow + 6) % 7; return k.day0 - back * 86400000; }

function median_(a) { a = a.filter(function (v) { return v != null; }).sort(function (x, y) { return x - y; }); return a.length ? a[Math.floor((a.length - 1) / 2)] : null; }
function pct_(n, d) { return d ? Math.round(n / d * 100) : null; }

/**
 * rows: [{ts, kind, no, center, urgent, firm, repeat, stage, who, resLen, score}] (ts=ms)
 * [start, end) 구간의 접수를 기준으로 집계. 답변은 구간 이후에 달린 것도 인정(시점은 접수 이후).
 */
function aggregate(rows, start, end) {
  var recv = rows.filter(function (r) { return r.kind === '접수'; }).sort(function (a, b) { return a.ts - b.ts; });
  var ans = rows.filter(function (r) { return r.kind === '답변'; }).sort(function (a, b) { return a.ts - b.ts; });
  var seen = {}, out = { centers: {}, total: null, unanswered: [] };
  CENTERS.forEach(function (c) { out.centers[c] = { n: 0, urgent: 0, firm: 0, rep: 0, ok: 0, fr: [], ansN: 0, scoreSum: 0, shortN: 0 }; });
  recv.forEach(function (r) {
    var numeric = /^\d{6,}$/.test(r.no), isRe = !!r.repeat || (numeric && seen[r.no]);
    if (numeric) seen[r.no] = true;
    if (r.ts < start || r.ts >= end) return;
    var c = out.centers[r.center] || (out.centers[r.center] = { n: 0, urgent: 0, firm: 0, rep: 0, ok: 0, fr: [], ansN: 0, scoreSum: 0, shortN: 0 });
    c.n++; if (r.urgent) c.urgent++; if (r.firm) c.firm++; if (isRe) c.rep++;
    var first = null;
    if (r.no && r.no !== '없음') for (var i = 0; i < ans.length; i++) if (ans[i].no === r.no && ans[i].ts >= r.ts) { first = ans[i]; break; }
    if (first) { c.ok++; c.fr.push(workMinutes(r.ts, first.ts)); }
    else out.unanswered.push({ no: r.no, center: r.center, ts: r.ts, urgent: !!(r.urgent || r.firm) });
  });
  ans.forEach(function (r) {
    if (r.ts < start || r.ts >= end) return;
    var c = out.centers[r.center] || (out.centers[r.center] = { n: 0, urgent: 0, firm: 0, rep: 0, ok: 0, fr: [], ansN: 0, scoreSum: 0, shortN: 0 });
    c.ansN++; c.scoreSum += Number(r.score) || 0; if (Number(r.resLen) <= 20) c.shortN++;
  });
  var T = { n: 0, urgent: 0, firm: 0, rep: 0, ok: 0, fr: [], ansN: 0, scoreSum: 0, shortN: 0 };
  Object.keys(out.centers).forEach(function (k) {
    var c = out.centers[k];
    ['n', 'urgent', 'firm', 'rep', 'ok', 'ansN', 'scoreSum', 'shortN'].forEach(function (f) { T[f] += c[f]; });
    T.fr = T.fr.concat(c.fr);
  });
  Object.keys(out.centers).concat(['__total']).forEach(function (k) {
    var c = k === '__total' ? T : out.centers[k];
    c.okRate = pct_(c.ok, c.n); c.repRate = pct_(c.rep, c.n); c.median = median_(c.fr);
    c.avgScore = c.ansN ? Math.round(c.scoreSum / c.ansN * 25) : null; // 충실도 0~4 → 100점 환산
    c.shortRate = pct_(c.shortN, c.ansN); delete c.fr; delete c.scoreSum;
  });
  out.total = T; return out;
}

function arrow_(cur, prev, unit, lowerBetter) {
  if (cur == null) return '–';
  var s = cur + (unit || '');
  if (prev == null) return s;
  var d = cur - prev; if (!d) return s + ' (전주 동일)';
  return s + ' (전주 ' + (d > 0 ? '▲' : '▼') + Math.abs(d) + (unit || '') + ')';
}

function reportText(label, cur, prev, dashUrl, tz) {
  var T = cur.total, P = prev ? prev.total : {};
  var L = [];
  L.push('[잔디 접수·응대] ' + label + ' 주간 리포트');
  L.push('');
  L.push('■ 대시보드'); L.push(dashUrl); L.push('');
  L.push('■ 한눈에 보기 (양식으로 기록된 접수·답변 기준)');
  L.push('- 접수: ' + arrow_(T.n, P.n, '건'));
  L.push('- 응답확인율: ' + arrow_(T.okRate, P.okRate, '%'));
  L.push('- 첫 응답 중앙값(근무시간): ' + arrow_(T.median, P.median, '분', true));
  L.push('- 재문의·재인입: ' + T.rep + '건 (' + (T.repRate == null ? '–' : T.repRate + '%') + ')');
  L.push('- 긴급 ' + T.urgent + '건 · 강성 ' + T.firm + '건');
  L.push('- 답변 충실도(양식 기준 100점): ' + arrow_(T.avgScore, P.avgScore, '점') + ' · 20자 이하 단답 ' + (T.shortRate == null ? '–' : T.shortRate + '%'));
  L.push('');
  L.push('■ 센터별');
  CENTERS.forEach(function (k) {
    var c = cur.centers[k]; if (!c || !(c.n || c.ansN)) return;
    L.push('- ' + k + ': 접수 ' + c.n + '건 / 응답 ' + (c.okRate == null ? '–' : c.okRate + '%') + ' / 중앙값 ' + (c.median == null ? '–' : c.median + '분') + ' / 재문의 ' + c.rep + '건 / 충실도 ' + (c.avgScore == null ? '–' : c.avgScore + '점') + ' (답변 ' + c.ansN + '건)');
  });
  L.push('');
  L.push('■ 확인 필요');
  if (cur.unanswered.length) {
    L.push('- 답변 기록이 없는 접수 ' + cur.unanswered.length + '건 (양식을 쓰지 않고 잔디에서 바로 답했거나 ✅로 처리한 건은 여기에 잡힐 수 있습니다)');
    cur.unanswered.slice(0, 15).forEach(function (u) { L.push('  · ' + u.center + ' ' + u.no + (u.urgent ? ' [긴급·강성]' : '')); });
    if (cur.unanswered.length > 15) L.push('  · 외 ' + (cur.unanswered.length - 15) + '건');
  } else L.push('- 답변 기록이 없는 접수 없음');
  if (T.n === 0) L.push('- 이번 주 양식 접수 기록이 0건입니다. 양식 링크가 쓰이고 있는지 확인해 주세요.');
  L.push('');
  L.push('※ 이 리포트는 양식에서 [복사하기]로 기록된 건만 집계합니다. 댓글·✅ 반응까지 보는 채팅방 전수 리뷰와는 범위가 다릅니다.');
  return L.join('\n');
}

// ===== Google Apps Script 영역 =====
var HEAD = ['시각', '구분', '접수번호', '센터', '긴급', '강성', '재문의', '유형', '단계', '조치', '담당', '이관', '답변길이', '충실도', '알림'];

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function sheet_(name, head) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(head); sh.setFrozenRows(1); }
  return sh;
}

/** 최초 1회 실행: 시트·트리거를 만듭니다. (메일 수신자는 REPORT_TO 속성에 쉼표로) */
function setup() {
  sheet_('log', HEAD);
  sheet_('weekly', ['주 시작', '라벨', '센터', '접수', '응답확인율', '중앙값(분)', '재문의', '긴급', '강성', '답변', '충실도', '단답%']);
  ScriptApp.getProjectTriggers().forEach(function (t) { ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('weeklyReport').timeBased().onWeekDay(ScriptApp.WeekDay.FRIDAY).atHour(18).inTimezone('Asia/Seoul').create();
  ScriptApp.newTrigger('remindUnanswered').timeBased().everyHours(1).inTimezone('Asia/Seoul').create();
  Logger.log('설정 완료. 스크립트 속성에 REPORT_TO(수신자, 쉼표 구분)와 DASH_URL을 넣어 주세요.');
}

function doPost(e) {
  try {
    var o = JSON.parse(e.postData.contents), kind = o.kind === '답변' ? '답변' : o.kind === '접수' ? '접수' : null;
    if (!kind) return ContentService.createTextOutput('bad');
    var cut = function (v, n) { return String(v == null ? '' : v).slice(0, n); };
    var no = cut(o.no, 30).replace(/[^\w가-힣\- ]/g, '');
    var center = CENTERS.indexOf(o.center) >= 0 ? o.center : cut(o.center, 10);
    sheet_('log', HEAD).appendRow([new Date(), kind, no, center, +!!o.urgent, +!!o.firm, +!!o.repeat, cut(o.types, 80), cut(o.stage, 10), cut(o.acts, 80), cut(o.who, 20), +!!o.xfer, Math.min(+o.resLen || 0, 9999), Math.min(+o.score || 0, 4), '']);
    return ContentService.createTextOutput('ok');
  } catch (err) { return ContentService.createTextOutput('err'); }
}

function rows_() {
  var v = sheet_('log', HEAD).getDataRange().getValues(); v.shift();
  return v.filter(function (r) { return r[0] instanceof Date; }).map(function (r, i) {
    return { ts: r[0].getTime(), kind: r[1], no: String(r[2]), center: r[3], urgent: +r[4], firm: +r[5], repeat: +r[6], stage: r[8], who: r[10], resLen: +r[12], score: +r[13], row: i + 2, reminded: r[14] };
  });
}

function label_(start) { var a = Utilities.formatDate(new Date(start), 'Asia/Seoul', 'M/d'), b = Utilities.formatDate(new Date(start + 4 * 86400000), 'Asia/Seoul', 'M/d'); return a + '~' + b; }

function weekAgg_(rows, start) { return aggregate(rows, start, start + 7 * 86400000); }

function weeklyReport() {
  var rows = rows_(), now = Date.now(), start = weekStart(now), prevStart = start - 7 * 86400000;
  var cur = weekAgg_(rows, start), prev = weekAgg_(rows, prevStart), label = label_(start);
  var wk = sheet_('weekly', ['주 시작', '라벨', '센터', '접수', '응답확인율', '중앙값(분)', '재문의', '긴급', '강성', '답변', '충실도', '단답%']);
  var day = Utilities.formatDate(new Date(start), 'Asia/Seoul', 'yyyy-MM-dd');
  CENTERS.concat(['__total']).forEach(function (k) { var c = k === '__total' ? cur.total : cur.centers[k]; wk.appendRow([day, label, k === '__total' ? '합계' : k, c.n, c.okRate, c.median, c.rep, c.urgent, c.firm, c.ansN, c.avgScore, c.shortRate]); });
  var to = prop_('REPORT_TO');
  if (to) MailApp.sendEmail(to, '[잔디 접수·응대] ' + label + ' 주간 리포트', reportText(label, cur, prev, prop_('DASH_URL') || '', 'Asia/Seoul'));
}

/** 평일 09~18시, 접수 후 근무시간 120분 넘게 답변 기록이 없는 건을 해당 방에 1회 알림(속성 JANDI_서부센터 등에 Incoming Webhook 주소 저장 시) */
function remindUnanswered() {
  var now = Date.now(), k = kst_(now);
  if (k.dow < 1 || k.dow > 5 || k.h < 9 || k.h >= 18) return;
  var rows = rows_(), sh = sheet_('log', HEAD);
  var ans = {}; rows.forEach(function (r) { if (r.kind === '답변' && r.no) ans[r.no] = true; });
  rows.forEach(function (r) {
    if (r.kind !== '접수' || r.reminded || !r.no || r.no === '없음' || ans[r.no] || now - r.ts > 3 * 86400000) return;
    if (workMinutes(r.ts, now) < 120) return;
    var url = prop_('JANDI_' + r.center); if (!url) return;
    UrlFetchApp.fetch(url, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ body: '접수번호 ' + r.no + ' 건에 답변이 아직 없습니다. 확인 부탁드립니다.' + (r.urgent || r.firm ? ' (긴급·강성)' : ''), connectColor: '#e0354b' }), muteHttpExceptions: true });
    sh.getRange(r.row, 15).setValue('알림 ' + Utilities.formatDate(new Date(), 'Asia/Seoul', 'M/d HH:mm'));
  });
}

/** 대시보드용 JSON: 최근 8주 */
function doGet(e) {
  var rows = rows_(), s0 = weekStart(Date.now()), weeks = [];
  for (var i = 7; i >= 0; i--) { var st = s0 - i * 7 * 86400000, a = weekAgg_(rows, st); weeks.push({ start: Utilities.formatDate(new Date(st), 'Asia/Seoul', 'yyyy-MM-dd'), label: label_(st), total: a.total, centers: a.centers }); }
  return ContentService.createTextOutput(JSON.stringify({ updated: new Date().toISOString(), weeks: weeks })).setMimeType(ContentService.MimeType.JSON);
}
