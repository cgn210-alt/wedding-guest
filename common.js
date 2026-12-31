// 결혼식 하객 접수 앱 — index.html, admin.html 공용 코드
var ROOT = 'wedding';
var DEFAULT_GROUPS = ['교회', '직장', '친척', '친구', '지인', '기타'];
var DEFAULT_SETTINGS = { title: '', quickAmounts: [30000, 50000, 100000, 200000, 300000, 500000, 1000000], defaultTickets: 1 };

var _db, _me, _isMaster = false;
var _refs = [];
var groups = {}, guests = {}, settings = {}, rsvps = {};

function $(id) { return document.getElementById(id); }
function show(id) {
  ['setupScreen', 'loginScreen', 'deniedScreen', 'appScreen'].forEach(function (s) { if ($(s)) $(s).classList.toggle('hidden', s !== id); });
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function lc(s) { return String(s || '').toLowerCase(); }
function emailKey(e) { return lc(e).split('.').join(','); }
function won(n) { return (Number(n) || 0).toLocaleString('ko-KR') + '원'; }
function manwon(n) {
  n = Number(n) || 0;
  if (n === 0) return '0';
  if (n % 10000 === 0) return (n / 10000).toLocaleString('ko-KR') + '만원';
  return won(n);
}
function hm(ts) {
  if (!ts) return '';
  var d = new Date(ts);
  return d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
}
function toast(msg) {
  var t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 1800);
}
function groupName(gid) { return groups[gid] ? groups[gid].name : '미분류'; }
function sortedGroups() {
  return Object.keys(groups).map(function (k) { return { id: k, name: groups[k].name, order: groups[k].order || 0 }; })
    .sort(function (a, b) { return a.order - b.order || a.name.localeCompare(b.name, 'ko'); });
}
function guestArr() {
  return Object.keys(guests).map(function (k) { var g = guests[k]; g.id = k; return g; });
}
// 청첩장 종류 (guest.invType): paper 종이 / mobile 모바일 / both 둘 다, 값이 없으면 미지정
var INV_TYPES = { paper: '종이', mobile: '모바일', both: '종이+모바일' };
function invTypeLabel(v) { return INV_TYPES[v] || ''; }

// 축의금 입금 계좌 (guest.bankAcct 에 계좌 id, guest.bankGift 에 입금액). 식장에 오지 않고 계좌로만 보낸 분도 기록
// 공개 저장소이므로 계좌번호는 알아보기용 끝 4자리만 둠
var ACCOUNTS = [
  { id: 'shinhan', bank: '신한', holder: '주찬혁', tail: '1431' },
  { id: 'hana', bank: '하나', holder: '주웅현', tail: '0007' },
  { id: 'woori', bank: '우리', holder: '서정숙', tail: '5287' }
];
function acctById(id) { for (var i = 0; i < ACCOUNTS.length; i++) if (ACCOUNTS[i].id === id) return ACCOUNTS[i]; return null; }
function acctLabel(id) { var a = acctById(id); return a ? a.bank + ' ' + a.holder : (id ? '기타 계좌' : ''); }
function acctFull(id) { var a = acctById(id); return a ? a.bank + ' ' + a.holder + ' (…' + a.tail + ')' : acctLabel(id); }
function cashGift(g) { return g.visited ? (Number(g.gift) || 0) : 0; }          // 식장에서 받은 축의금
function bankGift(g) { return g.bankAcct ? (Number(g.bankGift) || 0) : 0; }      // 계좌로 받은 축의금
// 현금만 전달: 식장에 오지 않고(식사도 안 함) 봉투만 전해 주신 분 (sentGift, 전해 준 사람 sentVia)
function sentGift(g) { return g.visited ? 0 : (Number(g.sentGift) || 0); }
function totalGift(g) { return cashGift(g) + sentGift(g) + bankGift(g); }
// 초대 확인 카드: guest.cardToken 과 공개 경로 wedding/cards/{토큰} = { name } (링크를 가진 사람만 그 한 분 이름을 볼 수 있음)
function newCardToken() {
  var a = new Uint8Array(12), s = '';
  crypto.getRandomValues(a);
  for (var i = 0; i < a.length; i++) s += (a[i] % 36).toString(36);
  return s + Date.now().toString(36).slice(-4);
}
function cardUrl(token) { return location.origin + location.pathname.replace(/[^\/]*$/, '') + 'card.html?t=' + token; }
// QR 내용(카드 주소 또는 토큰)에서 토큰만 꺼냄
function tokenFromQr(text) {
  text = String(text || '').trim();
  var m = text.match(/[?&]t=([a-z0-9]{12,40})/);
  if (m) return m[1];
  return /^[a-z0-9]{12,40}$/.test(text) ? text : '';
}
// 참석 회신: 하객이 카드에서 직접 누른 것(wedding/rsvp/{토큰}) 또는 접수 담당자가 대신 입력한 것(guest.rsvp) 중 나중 것
// 반환: null 또는 { answer: 'yes'|'no', count: 오실 인원(본인 포함, 불참은 0), at, by, self: 카드에서 직접 회신했는지 }
function rsvpOf(g) {
  var a = g.cardToken ? rsvps[g.cardToken] : null, b = g.rsvp;
  var ok = function (x) { return x && (x.answer === 'yes' || x.answer === 'no'); };
  if (!ok(a)) a = null;
  if (!ok(b)) b = null;
  var r = a && b ? ((Number(a.at) || 0) >= (Number(b.at) || 0) ? a : b) : (a || b);
  if (!r) return null;
  return { answer: r.answer, count: r.answer === 'yes' ? Math.min(10, Math.max(1, Number(r.count) || 1)) : 0, at: r.at, by: r === a ? '' : (r.by || ''), self: r === a };
}
function rsvpText(r) { return !r ? '' : (r.answer === 'yes' ? '참석 ' + r.count + '명' : '불참'); }
// 종이 청첩장을 받은 분에게 초대 카드(모바일)까지 '보냄'이면 청첩장 종류를 '둘 다'로 정리
// 원래 값('paper')은 invTypeBeforeCard 에 남겨 두고, '보냄' 취소·링크 해제 때 되돌림 (revertPaperBoth)
// 명단을 받을 때마다 부름. 바꿀 분이 없으면 아무것도 쓰지 않음
function syncPaperCardBoth() {
  var up = {};
  guestArr().forEach(function (g) {
    if (g.invType === 'paper' && g.cardToken && g.cardSentAt) {
      up[g.id + '/invType'] = 'both';
      up[g.id + '/invTypeBeforeCard'] = 'paper';
    }
  });
  if (Object.keys(up).length) _db.ref(ROOT + '/data/guests').update(up).catch(function (e) { console.warn('paper→both', e); });
}
// '보냄'을 취소하거나 링크를 해제할 때 넣을 값: 위에서 바꾼 분이면 원래 종류로 되돌림
function revertPaperBoth(g, up, prefix) {
  if (g && g.invTypeBeforeCard) {
    up[prefix + 'invType'] = g.invTypeBeforeCard;
    up[prefix + 'invTypeBeforeCard'] = null;
  }
  return up;
}
// 답례 분류 (예식 후 답례용). 축의금·방문 기록으로 자동으로 나눔
//  cash 현장 축의(방문 + 현장 축의금, 계좌 없음) / bank 계좌로만(방문 없음) / both 방문 + 계좌 입금 / meal 식사만(방문, 축의 없음)
var THANK_CATS = [
  { id: 'cash', label: '현장 축의', desc: '식장에서 축의금을 내신 분' },
  { id: 'bank', label: '계좌로만', desc: '식장에 오지 않고 계좌로 보내신 분' },
  { id: 'both', label: '방문 + 계좌', desc: '식장에 오시고 계좌로도 보내신 분' },
  { id: 'meal', label: '식사만', desc: '식장에 오셨으나 축의금 기록이 없는 분' },
  { id: 'sent', label: '현금만 전달', desc: '식장에 오지 않고(식사 안 함) 봉투만 전해 주신 분' }
];
var THANK_METHODS = ['문자', '전화', '선물', '직접 인사', '기타'];
// 답례 단계: 보낼 때마다 체크(날짜·보낸 사람 기록), 다 끝나면 '답례 완료'를 따로 누름
// 기록: thanks/{단계} = {at, by}, thankLog/{key} = {step, on, at, by} (step: 단계 id 또는 done)
var THANK_STEPS = [
  { id: 'sms', label: '문자' }, { id: 'kakao', label: '카톡' }, { id: 'call', label: '전화' },
  { id: 'meet', label: '직접 인사' }, { id: 'gift', label: '답례품·선물' }, { id: 'meal', label: '식사 대접' }
];
var THANK_LEGACY = { '문자': 'sms', '전화': 'call', '선물': 'gift', '직접 인사': 'meet' };
function thStepLabel(id) { if (id === 'done') return '답례 완료'; for (var i = 0; i < THANK_STEPS.length; i++) if (THANK_STEPS[i].id === id) return THANK_STEPS[i].label; return id; }
// 체크된 단계 {id: {at, by}} (예전 방식 기록 thankMethod 도 단계로 읽음)
function thSteps(g) {
  var s = {}, t = g.thanks || {};
  THANK_STEPS.forEach(function (x) { if (t[x.id] && t[x.id].at) s[x.id] = t[x.id]; });
  if (!g.thanks && g.thankMethod) String(g.thankMethod).split(/\s*·\s*/).forEach(function (m) {
    var id = THANK_LEGACY[m]; if (id && !s[id]) s[id] = { at: g.thankedAt || 0, by: g.thankBy || '' };
  });
  return s;
}
// 답례 상태: todo 남음 / doing 진행 중(체크는 했고 완료 전) / done 완료
function thStatus(g) { return g.thankedAt ? 'done' : (Object.keys(thSteps(g)).length ? 'doing' : 'todo'); }
function whoShort(email) { return String(email || '').split('@')[0]; }
function mdDate(ts) { if (!ts) return ''; var d = new Date(ts); return (d.getMonth() + 1) + '/' + d.getDate(); }
function thankCat(g) {
  var c = cashGift(g), b = bankGift(g);
  if (g.visited && b > 0) return 'both';
  if (g.visited && c > 0) return 'cash';
  if (g.visited) return 'meal';
  if (sentGift(g) > 0) return 'sent';
  if (b > 0) return 'bank';
  return '';
}
function thankCatLabel(id) { for (var i = 0; i < THANK_CATS.length; i++) if (THANK_CATS[i].id === id) return THANK_CATS[i].label; return ''; }
// 휴대폰 번호: 숫자만 남겨 010-1234-5678 꼴로
function phoneFmt(s) {
  var n = String(s || '').replace(/\D/g, '');
  if (n.length === 11) return n.replace(/(\d{3})(\d{4})(\d{4})/, '$1-$2-$3');
  if (n.length === 10) return n.replace(/(\d{3})(\d{3})(\d{4})/, '$1-$2-$3');
  return n;
}
/* ---------- 답례 공용 (접수 화면 답례 탭, 관리자 페이지에서 함께 씀) ---------- */
function thTargets() { return guestArr().filter(function (g) { return thankCat(g); }); }
function thSortKey(g) {
  var order = sortedGroups().map(function (x) { return x.id; }), i = order.indexOf(g.groupId);
  return [i < 0 ? 999 : i, String(g.name)];
}
function thSort(a, b) {
  var ka = thSortKey(a), kb = thSortKey(b);
  return ka[0] - kb[0] || ka[1].localeCompare(kb[1], 'ko');
}
function giftBreak(g) {
  var p = [];
  if (cashGift(g)) p.push('현장 ' + manwon(cashGift(g)));
  if (sentGift(g)) p.push('현금 전달 ' + manwon(sentGift(g)));
  if (bankGift(g)) p.push(acctLabel(g.bankAcct) + ' ' + manwon(bankGift(g)));
  return p.join(' · ');
}
// 답례용 엑셀(CSV): 분류 → 그룹 → 이름 순
function exportThanksCsv() {
  if (/KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent)) {
    notice('이 화면에서는 저장할 수 없습니다', '앱 안의 브라우저는 파일 저장을 지원하지 않습니다.\n크롬이나 사파리에서 다시 눌러 주세요.');
    return;
  }
  var catOrder = THANK_CATS.map(function (c) { return c.id; });
  var arr = thTargets().sort(function (a, b) { return catOrder.indexOf(thankCat(a)) - catOrder.indexOf(thankCat(b)) || thSort(a, b); });
  function cell(v) { v = String(v == null ? '' : v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  var lines = [['분류', '이름', '그룹', '휴대폰', '메모', '식장 방문', '현장 축의금', '현금 전달', '계좌 입금액', '받은 계좌', '축의금 합계', '식권', '참석 회신', '답례 상태'].concat(THANK_STEPS.map(function (x) { return x.label; })).concat(['답례 완료 날짜', '답례 메모']).join(',')];
  arr.forEach(function (g) {
    var r = rsvpOf(g);
    lines.push([
      thankCatLabel(thankCat(g)), g.name, groupName(g.groupId), g.phone || '', g.memo || '', g.visited ? 'O' : '',
      cashGift(g) || '', sentGift(g) || '', bankGift(g) || '', bankGift(g) ? acctFull(g.bankAcct) : '', totalGift(g) || '',
      g.visited ? (Number(g.tickets) || 0) : '', r ? (r.answer === 'yes' ? '참석 ' + r.count + '명' : '불참') : '',
      { todo: '남음', doing: '진행 중', done: '완료' }[thStatus(g)]
    ].concat(THANK_STEPS.map(function (x) { var s = thSteps(g)[x.id]; return s ? (s.at ? new Date(s.at).toLocaleDateString('ko-KR') : 'O') : ''; }))
     .concat([g.thankedAt ? new Date(g.thankedAt).toLocaleDateString('ko-KR') : '', g.thankMemo || '']).map(cell).join(','));
  });
  var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
  var a = document.createElement('a'), d = new Date();
  a.href = URL.createObjectURL(blob);
  a.download = '답례명단_' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
}


function byName(a, b) { return String(a.name).localeCompare(String(b.name), 'ko'); }

// 설정값 (DB 값이 없으면 기본값)
function appTitle() { return settings.title || (typeof APP_TITLE !== 'undefined' && APP_TITLE) || '결혼식 하객 접수'; }
function quickAmounts() {
  var q = settings.quickAmounts;
  if (q && typeof q === 'object') q = Object.keys(q).map(function (k) { return q[k]; });
  return (q && q.length) ? q.map(Number).filter(function (n) { return n > 0; }) : DEFAULT_SETTINGS.quickAmounts;
}
function defaultTickets() { return settings.defaultTickets != null ? Number(settings.defaultTickets) : DEFAULT_SETTINGS.defaultTickets; }
function applyTitle() {
  document.querySelectorAll('.app-title').forEach(function (el) { el.textContent = appTitle() + (el.getAttribute('data-suffix') || ''); });
  document.title = appTitle() + (document.body.getAttribute('data-title-suffix') || '');
}

/* ---------- 배경 꽃 장식 (썸네일과 같은 느낌) ---------- */
// 색은 CSS 변수(--f1~--f4, --pt1, --pt2, --hrt)로 정해 접수(분홍)·관리자(보라) 화면이 같은 그림을 다른 색으로 씀
function addDecoBackground() {
  if (document.querySelector('.deco-bg')) return;
  var flower = function (x, y, s, c) {
    var p = '';
    for (var i = 0; i < 5; i++) p += '<ellipse cx="0" cy="-22" rx="15" ry="22" transform="rotate(' + (i * 72) + ')"/>';
    return '<g transform="translate(' + x + ' ' + y + ') scale(' + s + ')"><g style="fill:var(' + c + ')">' + p + '</g>' +
      '<circle r="10" fill="#ffd36b"/><circle r="5" fill="#f6b13c"/></g>';
  };
  var leaf = function (x, y, r) {
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + r + ')"><path d="M0 0 C 14 -18, 40 -18, 54 0 C 40 18, 14 18, 0 0 Z" fill="#a9d4a5"/>' +
      '<path d="M4 0 L 50 0" stroke="#86bb82" stroke-width="2"/></g>';
  };
  // 왼쪽 위 꽃다발 (오른쪽 아래는 같은 그림을 180도 돌려 사용)
  var cluster = leaf(150, 120, -30) + leaf(80, 170, 200) + leaf(200, 40, 20) +
    flower(90, 80, 1.5, '--f1') + flower(185, 110, 1.05, '--f2') + flower(60, 205, 0.9, '--f3') + flower(250, 50, 0.75, '--f4');
  var el = document.createElement('div');
  el.className = 'deco-bg';
  el.innerHTML =
    '<svg class="tl" width="300" height="250" viewBox="0 0 300 250">' + cluster + '</svg>' +
    '<svg class="br" width="300" height="250" viewBox="0 0 300 250">' + cluster + '</svg>' +
    // 흩날리는 꽃잎과 금빛 점 (화면 비율에 따라 찌그러지지 않도록 % 위치의 작은 요소로)
    [[22, 18, '--pt1', 25], [6, 52, '--pt2', -40], [90, 30, '--pt1', 60], [70, 9, '--pt2', -15], [95, 62, '--pt1', 30], [28, 88, '--pt2', 80], [62, 94, '--pt1', -60], [3, 80, '--pt1', 10]]
      .map(function (p) { return '<i class="pt" style="left:' + p[0] + '%;top:' + p[1] + '%;background:var(' + p[2] + ');transform:rotate(' + p[3] + 'deg)"></i>'; }).join('') +
    [[80, 18], [15, 66], [50, 5], [96, 86], [40, 40]]
      .map(function (p) { return '<i class="dot" style="left:' + p[0] + '%;top:' + p[1] + '%"></i>'; }).join('');
  document.body.insertBefore(el, document.body.firstChild);
}
addDecoBackground();

/* ---------- 오른쪽 아래 둥근 버튼 (1:1 문자 · 맨 위로) ---------- */
// 번호가 비어 있으면 1:1 버튼은 보이지 않음 (맨 위로 버튼은 항상 보임)
// 공개 저장소이므로 여기 넣은 번호는 누구나 볼 수 있음
var CONTACT = {
  smsNumber: '010-8212-7455'   // 1:1 버튼을 누르면 문자를 보낼 번호
};
function addFloatButtons() {
  if (document.querySelector('.fab')) return;
  var h = '';
  var num = String(CONTACT.smsNumber || '').replace(/[^\d+]/g, '');
  if (num) h += '<a class="fab-b fab-11" href="sms:' + num + '" aria-label="1:1 문자 보내기">1:1</a>';
  h += '<button type="button" class="fab-b fab-top" aria-label="맨 위로">' +
    '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20V4M5 11l7-7 7 7"/></svg></button>';
  var el = document.createElement('div');
  el.className = 'fab';
  el.innerHTML = h;
  document.body.appendChild(el);
  // 아래쪽 탭 메뉴가 있는 화면(접수 화면)에서는 메뉴 위로 올려 둠
  if (document.querySelector('.tabs')) document.body.classList.add('has-tabs');
  el.querySelector('.fab-top').onclick = function () { window.scrollTo({ top: 0, behavior: 'smooth' }); };

  // 아래로 스크롤하면 오른쪽에서 밀려 나오고, 위로 스크롤하면 오른쪽으로 들어감
  // 스크롤할 내용이 없는 짧은 화면에서는 항상 보임
  var lastY = window.scrollY;
  function scrollable() { return document.documentElement.scrollHeight - window.innerHeight > 40; }
  function setShown(on) { el.classList.toggle('fab-hide', !on); }
  function update() {
    var y = window.scrollY;
    if (!scrollable()) setShown(true);
    else if (y <= 10) setShown(false);
    else if (y > lastY + 4) setShown(true);
    else if (y < lastY - 4) setShown(false);
    else return;
    lastY = y;
  }
  setShown(!scrollable());
  window.addEventListener('scroll', update, { passive: true });
  // 관리자 화면(data-fab-idle): 스크롤을 멈추면 2초 뒤 버튼이 들어가서 목록의 버튼을 가리지 않음
  if (document.body.hasAttribute('data-fab-idle')) {
    var idleT = null;
    window.addEventListener('scroll', function () {
      clearTimeout(idleT);
      idleT = setTimeout(function () { if (scrollable()) setShown(false); }, 2000);
    }, { passive: true });
  }
  window.addEventListener('resize', update);
  if (window.ResizeObserver) new ResizeObserver(update).observe(document.body);
}
addFloatButtons();

/* ---------- 뒤로 가기 (휴대폰 뒤로 버튼 = 바로 전 단계) ---------- */
// 창(입력 창·선택 창·확인 창)을 열 때마다 방문 기록을 하나 쌓아, 뒤로 가기를 누르면 그 창만 닫힘
// 창이 없을 때는 history.state.tab 으로 이전 탭에 돌아감 (페이지가 window.onPopTab 을 정의)
var _layers = [], _skipPops = 0, _pendingBack = 0;
function openLayer(name, hide) {
  _layers.push({ name: name, hide: hide });
  history.pushState({ layer: name, tab: window._tab }, '');
}
function closeLayer(name) {
  for (var i = _layers.length - 1; i >= 0; i--) {
    if (_layers[i].name !== name) continue;
    var l = _layers.splice(i, 1)[0];
    l.hide();
    // 같은 순간에 여러 창이 닫혀도 한 번에 되돌림
    if (++_pendingBack === 1) setTimeout(function () { var n = _pendingBack; _pendingBack = 0; _skipPops++; history.go(-n); }, 0);
    return true;
  }
  return false;
}
window.addEventListener('popstate', function (e) {
  if (_skipPops > 0) { _skipPops--; return; }
  if (_layers.length) { _layers.pop().hide(); return; }
  if (e.state && e.state.tab && window.onPopTab) window.onPopTab(e.state.tab);
});

/* ---------- 확인 창 (브라우저 기본 알림창 대신) ---------- */
// okLabel 이 null 이면 확인 버튼만 있는 안내 창
function ask(title, msg, okLabel, danger) {
  if (!$('dlgBg')) {
    var el = document.createElement('div');
    el.id = 'dlgBg'; el.className = 'dlg-bg hidden';
    el.innerHTML = '<div class="dlg"><h3 id="dlgTitle"></h3><p id="dlgMsg"></p><div class="btns">' +
      '<button class="b" id="dlgCancel">취소</button><button class="b pri" id="dlgOk">확인</button></div></div>';
    document.body.appendChild(el);
  }
  return new Promise(function (resolve) {
    $('dlgTitle').textContent = title;
    $('dlgMsg').textContent = msg || '';
    $('dlgOk').textContent = okLabel || '확인';
    $('dlgOk').className = 'b ' + (danger ? 'red' : 'pri');
    $('dlgCancel').classList.toggle('hidden', okLabel === null);
    $('dlgBg').classList.remove('hidden');
    var result = false;   // 뒤로 가기로 닫히면 취소
    openLayer('dlg', function () { $('dlgBg').classList.add('hidden'); resolve(result); });
    function done(v) { result = v; closeLayer('dlg'); }
    $('dlgOk').onclick = function () { done(true); };
    $('dlgCancel').onclick = function () { done(false); };
    $('dlgBg').onclick = function (e) { if (e.target === $('dlgBg')) done(false); };
  });
}
function notice(title, msg) { return ask(title, msg, null); }

/* ---------- 선택 칸 (휴대폰 기본 선택 창 대신 앱 디자인의 선택 창) ---------- */
// 원래 <select>는 숨겨 두고 값 저장용으로 그대로 사용 — 기존 코드의 .value / onchange 가 그대로 동작
var _selValue = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
function prettySelect(sel) {
  var btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'input pick' + (sel.classList.contains('grow') ? ' grow' : '');
  btn.style.cssText = sel.style.cssText;
  sel.parentNode.insertBefore(btn, sel);
  sel.classList.add('hidden');
  function sync() { var o = sel.options[sel.selectedIndex]; btn.textContent = o ? o.text : ''; }
  Object.defineProperty(sel, 'value', {
    get: function () { return _selValue.get.call(sel); },
    set: function (v) { _selValue.set.call(sel, v); sync(); }
  });
  new MutationObserver(sync).observe(sel, { childList: true });
  btn.onclick = function () { openPicker(sel, sync); };
  sync();
}
function openPicker(sel, sync) {
  if (!$('pickBg')) {
    var el = document.createElement('div');
    el.id = 'pickBg'; el.className = 'pick-bg hidden';
    el.innerHTML = '<div class="pick-sheet"><h3 id="pickTitle"></h3><ul id="pickList"></ul></div>';
    el.onclick = function (e) { if (e.target === el) closeLayer('pick'); };
    document.body.appendChild(el);
  }
  $('pickTitle').textContent = sel.getAttribute('data-title') || '선택';
  var cur = _selValue.get.call(sel);
  $('pickList').innerHTML = Array.prototype.map.call(sel.options, function (o, i) {
    return '<li data-i="' + i + '" class="' + (o.value === cur ? 'on' : '') + '"><span>' + esc(o.text) + '</span>' +
      '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></li>';
  }).join('');
  Array.prototype.forEach.call($('pickList').children, function (li) {
    li.onclick = function () {
      _selValue.set.call(sel, sel.options[+li.getAttribute('data-i')].value);
      sync();
      closeLayer('pick');
      sel.dispatchEvent(new Event('change'));
    };
  });
  $('pickBg').classList.remove('hidden');
  openLayer('pick', function () { $('pickBg').classList.add('hidden'); });
  var on = $('pickList').querySelector('.on');
  if (on) on.scrollIntoView({ block: 'center' });
}

/* ---------- 로그인 ---------- */
// opts.masterOnly: 마스터만 들어올 수 있는 페이지
// opts.onStart(): 접근이 확인된 뒤 호출
function initApp(opts) {
  applyTitle();
  if (/KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent) && $('inappNotice')) $('inappNotice').classList.remove('hidden');
  if (typeof FIREBASE_CONFIG === 'undefined' || !FIREBASE_CONFIG.apiKey) { show('setupScreen'); return; }
  firebase.initializeApp(FIREBASE_CONFIG);
  _db = firebase.database();
  firebase.auth().onAuthStateChanged(function (u) {
    detachAll();
    if (!u) { show('loginScreen'); return; }
    _me = u;
    _isMaster = lc(u.email) === lc(MASTER_EMAIL);
    function deny() { $('deniedEmail').textContent = u.email; show('deniedScreen'); }
    if (opts.masterOnly && !_isMaster) { deny(); return; }
    _db.ref(ROOT + '/data/groups').once('value').then(function () {
      show('appScreen');
      opts.onStart();
    }).catch(deny);
  });
}

function signIn() {
  var p = new firebase.auth.GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  firebase.auth().signInWithPopup(p).catch(function (e) {
    if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') {
      firebase.auth().signInWithRedirect(p);
    } else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
      notice('로그인에 실패했습니다', e.message);
    }
  });
}

function listen(path, cb) {
  var r = _db.ref(path);
  r.on('value', cb, function (e) { console.error(path, e); });
  _refs.push(r);
}
function detachAll() {
  _refs.forEach(function (r) { r.off(); });
  _refs = []; groups = {}; guests = {}; settings = {}; rsvps = {};
}

// 그룹 순서를 정해진 순서로 한 번만 맞춤 (마스터 접속 시). 완료 표시는 data/meta 에 남겨 다시 실행되지 않음
var GROUP_ORDER_V1 = ['CGN', '온누리교회', '숭덕교회', '직장', '친척', '친구', '지인'];
function applyGroupOrderOnce() {
  if (!_isMaster) return;
  var base = ROOT + '/data';
  _db.ref(base + '/meta/groupOrderV1').once('value').then(function (done) {
    if (done.val()) return;
    return _db.ref(base + '/groups').once('value').then(function (s) {
      var gs = s.val() || {};
      var ids = Object.keys(gs);
      if (!ids.length) return;
      function rank(id) {
        var n = String(gs[id].name || '').trim();
        var i = GROUP_ORDER_V1.indexOf(n);
        if (i >= 0) return i;
        return n === '기타' ? 2000 : 1000 + (gs[id].order || 0);
      }
      ids.sort(function (a, b) { return rank(a) - rank(b); });
      var up = { 'meta/groupOrderV1': true };
      ids.forEach(function (id, i) { up['groups/' + id + '/order'] = i + 1; });
      return _db.ref(base).update(up);
    });
  }).catch(function (e) { console.error('group order', e); });
}

function seedGroups() {
  var up = {};
  DEFAULT_GROUPS.forEach(function (n, i) { up[_db.ref().push().key] = { name: n, order: i + 1 }; });
  return _db.ref(ROOT + '/data/groups').update(up);
}

/* ---------- 답례 방법별 샘플 기본값 (thank-guide.html · 답례 탭 바로 보내기 공용) ---------- */
var G_SECS = [
  { id: 'sms', label: '문자' }, { id: 'kakao', label: '카톡' }, { id: 'call', label: '전화' },
  { id: 'gift', label: '답례품·선물' }, { id: 'meal', label: '식사 대접' }
];
var SIGN = '주웅현 · 서정숙 드림';
var G_DEFAULT = {
  sms: {
    intro: '예식 뒤 일주일 안에 보내는 것을 기준으로 합니다.\n- ○○○ 자리에 이름을 넣고, 방문하신 분과 계좌로 마음 전해 주신 분은 문장을 나눠 씁니다.\n- 단체 문자보다 한 분씩 보내는 것을 권합니다.\n- 보낸 뒤 답례 탭에서 그분의 [문자]를 눌러 기록합니다.',
    note: '',
    samples: [
      { title: '방문해 주신 분께 (혼주 명의)', text: '○○○ 님, 바쁘신 가운데 저희 아들 찬혁이와 규리의 결혼식에 귀한 걸음 해 주시고 따뜻한 마음까지 전해 주셔서 진심으로 감사드립니다.\n보내 주신 축복을 기억하며 두 사람이 믿음 안에서 서로 아끼는 가정을 이루어 가도록 곁에서 기도하겠습니다.\n늘 건강하시고 평안하시기를 바랍니다.\n' + SIGN },
      { title: '계좌·인편으로 마음 전해 주신 분께', text: '○○○ 님, 직접 오시기 어려우신 중에도 찬혁이와 규리의 결혼을 축하하며 마음을 보내 주셔서 깊이 감사드립니다.\n보내 주신 사랑에 힘입어 두 사람이 행복한 가정을 꾸려 가도록 잘 돕겠습니다.\n가정에 늘 평안이 함께하시기를 바랍니다.\n' + SIGN },
      { title: '짧은 감사 (가까운 분께)', text: '○○○ 님, 찬혁이·규리 결혼식에 함께해 주셔서 정말 고맙습니다. 보내 주신 마음 오래 기억하겠습니다. 곧 따로 인사드리겠습니다.\n' + SIGN }
    ]
  },
  kakao: {
    intro: '카톡은 문자와 같은 문장에 웨딩 사진 한 장을 함께 보내는 것을 기준으로 합니다.\n- 아래 "사진"에 보낼 사진을 올려 두고, 휴대폰에서 길게 눌러 저장한 뒤 함께 보냅니다.\n- 보낸 뒤 답례 탭에서 [카톡]을 눌러 기록합니다.',
    note: '',
    samples: [
      { title: '사진과 함께 보내는 감사 인사', text: '○○○ 님, 안녕하세요.\n찬혁이와 규리 결혼식에 함께해 주시고 축하해 주셔서 진심으로 감사드립니다.\n덕분에 두 사람이 기쁘고 감사한 마음으로 새 출발을 했습니다. 예식 사진 한 장 함께 보내 드립니다.\n받은 사랑 잊지 않고 잘 살아가도록 늘 기도하겠습니다.\n' + SIGN },
      { title: '신랑·신부 명의', text: '○○○ 님, 저희 결혼식에 와 주셔서(마음 전해 주셔서) 정말 감사합니다.\n보내 주신 축하와 사랑을 기억하며 서로 아끼고 섬기는 가정을 이루겠습니다.\n찬혁 · 규리 드림' }
    ]
  },
  call: {
    intro: '전화는 가까운 어른·친척, 특별히 마음 써 주신 분께 드립니다.\n순서: ① 인사와 감사 → ② 예식 소식(두 사람 근황, 신혼여행 등) → ③ 다시 감사와 안부 → ④ 따로 찾아뵙거나 식사 약속(필요하면)\n- 통화가 안 되면 문자를 남기고, 통화한 뒤 답례 탭에서 [전화]를 눌러 기록합니다.',
    note: '',
    samples: [
      { title: '통화 인사말 예', text: '안녕하세요, 찬혁이 아빠(엄마)입니다. 이번에 찬혁이 결혼식에 와 주시고 마음까지 보내 주셔서 꼭 직접 인사드리고 싶어서 전화드렸습니다.\n덕분에 예식 잘 마쳤고, 두 사람도 감사한 마음으로 지내고 있습니다.\n늘 건강하시고, 조만간 한번 찾아뵙겠습니다. 정말 감사합니다.' }
    ]
  },
  gift: {
    intro: '답례품은 모든 분께 같은 품목·같은 카드로 드리는 것을 기준으로 합니다.\n- 아래 "사진"에 답례품과 포장, 동봉 카드 사진을 올려 둡니다.\n- "준비 내용"에 품목·가격·업체·발송 방법을 적어 두면 누가 보내도 같게 보낼 수 있습니다.\n- 보내거나 전해 드린 뒤 답례 탭에서 [답례품·선물]을 눌러 기록합니다.',
    note: '품목:\n1개 가격:\n주문처(업체·연락처):\n포장·동봉 카드:\n전달 방법: 직접 전달 / 택배(주소 확인 후) / 모바일 선물\n주문 수량·주문일:',
    samples: [
      { title: '동봉 카드 문구', text: '저희 두 사람의 새 출발을 축복해 주셔서 감사합니다.\n받은 사랑을 기억하며 서로 아끼고 섬기는 가정을 이루겠습니다.\n작은 정성이지만 감사의 마음을 담아 드립니다.\n찬혁 · 규리 드림' },
      { title: '모바일 선물 보낼 때 메시지', text: '○○○ 님, 결혼식에 보내 주신 마음에 감사드리며 작은 선물 보내 드립니다. 맛있게 드시고 늘 건강하세요.\n' + SIGN }
    ]
  },
  meal: {
    intro: '식사 대접은 함께 섬겨 주신 분(예식 도우미, 축가·반주, 공동체 등)이나 가까운 분들께 따로 자리를 마련할 때 씁니다.\n- 아래 "준비 내용"에 대상·날짜·장소·인원을 적어 두고, 초대 문장으로 연락합니다.\n- 식사를 대접한 뒤 답례 탭에서 그분들의 [식사 대접]을 눌러 기록합니다.',
    note: '대상:\n날짜·시간:\n장소(예약자·연락처):\n인원:\n1인 예산:\n준비물(감사 카드·선물 등):',
    samples: [
      { title: '식사 초대 문자', text: '○○○ 님, 찬혁이 결혼식에 함께해 주셔서 감사드립니다. 감사한 마음을 담아 식사 한번 대접하고 싶습니다.\n○월 ○일(○) ○시, ○○○(장소)에서 뵈면 좋겠는데 시간 괜찮으신지 알려 주세요.\n' + SIGN },
      { title: '식사 자리 인사 말씀 예', text: '바쁘신 중에 와 주셔서 감사합니다. 결혼식 날 여러분이 함께 섬겨 주시고 축하해 주셔서 두 사람이 기쁘게 새 출발을 할 수 있었습니다. 오늘은 감사한 마음으로 편하게 드시고 가시면 좋겠습니다.' }
    ]
  }
};
// 저장된 샘플(data/thankGuide/sec/{방법})이 있으면 그것, 없으면 기본 샘플 → [{id,title,text}]
function guideSamples(sec, saved) {
  var d = saved && saved[sec];
  if (d && d.samples) return Object.keys(d.samples).map(function (k) { var x = d.samples[k]; return { id: k, title: x.title || '', text: x.text || '', order: x.order || 0 }; })
    .sort(function (a, b) { return a.order - b.order; });
  if (d) return [];
  return ((G_DEFAULT[sec] || {}).samples || []).map(function (x, i) { return { id: 'd' + i, title: x.title, text: x.text, order: i }; });
}
// 샘플의 ○○○ 자리에 이름 넣기
function fillName(text, name) { return String(text || '').replace(/○○○/g, name || '○○○'); }

/* ---------- 긴 목록 접기·펴기 (접수 화면·관리자 페이지 공용) ---------- */
// defs = { 목록 id: [이름, 세는 말, min, 세는 요소(선택)] } : min 보다 많으면 접어 두고 목록 위에 단추를 붙임
// 목록이 다시 그려지면 수도 저절로 맞춤. 표는 제목·합계 줄을 빼고 셈
// openers = { 찾기 칸·고르기·단추 묶음 id: 목록 id } : 찾거나 고르면 그 목록을 저절로 펼침
var FOLDS = {}, _foldOpen = {};
function foldTop() { var h = document.querySelector('.ad-top, .top'); return h ? h.offsetHeight : 0; }
function foldCount(id) {
  var el = $(id), sel = FOLDS[id][3];
  if (sel) return el.querySelectorAll(sel).length;
  if (el.tagName !== 'TABLE') return el.children.length;
  return Array.prototype.filter.call(el.rows, function (r) { return r.querySelector('td') && !/\b(sum|sec-row)\b/.test(r.className); }).length;
}
function openFold(id) { _foldOpen[id] = true; renderFold(id); }
function toggleFold(id) {
  _foldOpen[id] = !_foldOpen[id];
  renderFold(id);
  // 긴 목록 중간에서 접으면 접기 단추가 있던 자리로 화면을 맞춤
  var btn = $(id + 'Fold'), top = foldTop();
  if (!_foldOpen[id] && btn.getBoundingClientRect().top < top + 1) window.scrollBy(0, btn.parentNode.getBoundingClientRect().bottom - top - 160);
}
function renderFold(id) {
  var f = FOLDS[id], n = foldCount(id), btn = $(id + 'Fold'), on = !!_foldOpen[id], long = n > f[2];
  btn.classList.toggle('hidden', !long);
  btn.nextSibling.classList.toggle('hidden', long && !on);
  btn.setAttribute('aria-expanded', on);
  btn.style.top = foldTop() + 'px';
  btn.firstChild.textContent = f[0] + ' ' + n + f[1] + ' ' + (on ? '접기' : '펼치기');
}
function setupFolds(defs, openers) {
  FOLDS = defs;
  Object.keys(defs).forEach(function (id) {
    var list = $(id), body = list.tagName === 'TABLE' ? list.parentNode : list;
    var box = document.createElement('div'), btn = document.createElement('button');
    box.className = 'fold-box';
    btn.type = 'button'; btn.className = 'cfold hidden'; btn.id = id + 'Fold';
    btn.setAttribute('aria-controls', id);
    btn.innerHTML = '<span></span><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
    btn.onclick = function () { toggleFold(id); };
    body.parentNode.insertBefore(box, body); box.appendChild(btn); box.appendChild(body);
    new MutationObserver(function () { renderFold(id); }).observe(list, { childList: true });
  });
  Object.keys(openers || {}).forEach(function (k) {
    var el = $(k), id = openers[k];
    if (/^(INPUT|SELECT)$/.test(el.tagName)) ['input', 'change'].forEach(function (ev) { el.addEventListener(ev, function () { if (el.value.trim()) openFold(id); }); });
    else el.addEventListener('click', function (e) { if (e.target.closest('button')) openFold(id); });
  });
}
