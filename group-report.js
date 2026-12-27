// 그룹별 상세 자료 (관리자 페이지와 접수 화면 통계 탭): 접수 현황 · 축의금 집계 · 명단을 엑셀(xlsx)로 저장
// 외부 라이브러리 없이 이 파일에서 바로 만든다. 금액 기준은 common.js 의 cashGift / sentGift / bankGift

/* ---------- 엑셀 파일 만들기 (압축 없는 zip) ---------- */
// 셀: null | {v: 값, s: 모양 번호, f: 수식(선택)}
var XS = { title: 1, note: 2, sec: 3, head: 4, text: 5, num: 6, pct: 7, date: 8, tText: 9, tNum: 10, tPct: 11, mid: 12 };
var XL_STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="1"><numFmt numFmtId="164" formatCode="m&quot;/&quot;d\\ hh:mm"/></numFmts>' +
  '<fonts count="6">' + ['<sz val="10"/>', '<b/><sz val="15"/>', '<sz val="9"/><color rgb="FF777777"/>', '<b/><sz val="11"/><color rgb="FF6152C4"/>', '<b/><sz val="10"/><color rgb="FFFFFFFF"/>', '<b/><sz val="10"/>']
    .map(function (x) { return '<font>' + x + '<name val="맑은 고딕"/></font>'; }).join('') + '</fonts>' +
  '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>' +
  '<fill><patternFill patternType="solid"><fgColor rgb="FF7A6AD8"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFECE8FD"/></patternFill></fill></fills>' +
  '<borders count="2"><border/><border>' + ['left', 'right', 'top', 'bottom'].map(function (x) { return '<' + x + ' style="thin"><color rgb="FFD9D6EA"/></' + x + '>'; }).join('') + '</border></borders>' +
  '<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="13">' +
  // [표시 형식, 글꼴, 채우기, 테두리, 가로 정렬]
  [[0, 0, 0, 0, ''], [0, 1, 0, 0, ''], [0, 2, 0, 0, ''], [0, 3, 0, 0, ''], [0, 4, 2, 1, 'center'], [0, 0, 0, 1, 'left'], [3, 0, 0, 1, 'right'], [10, 0, 0, 1, 'right'], [164, 0, 0, 1, 'center'],
   [0, 5, 3, 1, 'left'], [3, 5, 3, 1, 'right'], [10, 5, 3, 1, 'right'], [0, 0, 0, 1, 'center']].map(function (x) {
    return '<xf numFmtId="' + x[0] + '" fontId="' + x[1] + '" fillId="' + x[2] + '" borderId="' + x[3] + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center"' + (x[4] ? ' horizontal="' + x[4] + '"' : '') + '/></xf>';
  }).join('') + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

function xlEsc(s) { return String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
function xlCol(i) { var s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; }
function xlDate(ts) { return (ts - new Date(ts).getTimezoneOffset() * 60000) / 86400000 + 25569; }

// sheet: { name, widths[], rows[][], freeze: 위에서 고정할 줄 수, filter: 'A15:P40' }
function xlSheet(sh, first) {
  var rows = sh.rows.map(function (r, ri) {
    return '<row r="' + (ri + 1) + '"' + (ri ? '' : ' ht="26" customHeight="1"') + '>' + r.map(function (c, ci) {
      if (!c) return '';
      var at = ' r="' + xlCol(ci) + (ri + 1) + '" s="' + (c.s || 0) + '"', f = c.f ? '<f>' + xlEsc(c.f) + '</f>' : '';
      if (c.v === '' || c.v == null) return '<c' + at + '/>';
      if (typeof c.v === 'number') return '<c' + at + '>' + f + '<v>' + c.v + '</v></c>';
      return '<c' + at + ' t="inlineStr"><is><t xml:space="preserve">' + xlEsc(c.v) + '</t></is></c>';
    }).join('') + '</row>';
  }).join('');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0"' + (first ? ' tabSelected="1"' : '') + ' workbookViewId="0">' +
    (sh.freeze ? '<pane ySplit="' + sh.freeze + '" topLeftCell="A' + (sh.freeze + 1) + '" activePane="bottomLeft" state="frozen"/>' : '') + '</sheetView></sheetViews>' +
    '<sheetFormatPr defaultRowHeight="18" customHeight="1"/><cols>' + sh.widths.map(function (w, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>'; }).join('') + '</cols>' +
    '<sheetData>' + rows + '</sheetData>' + (sh.filter ? '<autoFilter ref="' + sh.filter + '"/>' : '') +
    '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
}
function xlBook(sheets) {
  var used = {}, ns = 'http://schemas.openxmlformats.org/', X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  // 시트 이름: 쓸 수 없는 글자를 빼고 31자까지, 겹치면 번호
  var names = sheets.map(function (s) {
    var b = String(s.name).replace(/[\[\]:*?\/\\\u0000-\u001f]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 31) || '그룹', n = b, i = 2;
    while (used[n.toLowerCase()]) { n = b.slice(0, 27) + ' (' + i + ')'; i++; }
    used[n.toLowerCase()] = 1; return n;
  });
  var files = [
    ['[Content_Types].xml', X + '<Types xmlns="' + ns + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      names.map(function (n, i) { return '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'; }).join('') + '</Types>'],
    ['_rels/.rels', X + '<Relationships xmlns="' + ns + 'package/2006/relationships"><Relationship Id="rId1" Type="' + ns + 'officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
    ['xl/workbook.xml', X + '<workbook xmlns="' + ns + 'spreadsheetml/2006/main" xmlns:r="' + ns + 'officeDocument/2006/relationships"><sheets>' +
      names.map(function (n, i) { return '<sheet name="' + xlEsc(n) + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>'; }).join('') + '</sheets><definedNames>' +
      sheets.map(function (s, i) { return s.filter ? '<definedName name="_xlnm._FilterDatabase" localSheetId="' + i + '" hidden="1">' + xlEsc("'" + names[i].replace(/'/g, "''") + "'!" + s.filter.replace(/([A-Z]+)(\d+)/g, '$$$1$$$2')) + '</definedName>' : ''; }).join('') +
      '</definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>'],
    ['xl/_rels/workbook.xml.rels', X + '<Relationships xmlns="' + ns + 'package/2006/relationships">' +
      names.map(function (n, i) { return '<Relationship Id="rId' + (i + 1) + '" Type="' + ns + 'officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>'; }).join('') +
      '<Relationship Id="rId' + (names.length + 1) + '" Type="' + ns + 'officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['xl/styles.xml', XL_STYLES]
  ];
  if (!sheets.some(function (s) { return s.filter; })) files[2][1] = files[2][1].replace('<definedNames></definedNames>', '');
  sheets.forEach(function (s, i) { files.push(['xl/worksheets/sheet' + (i + 1) + '.xml', xlSheet(s, !i)]); });
  return xlZip(files);
}
function xlCrc(b) {
  var t = xlCrc.t, c, i, k;
  if (!t) { t = xlCrc.t = []; for (i = 0; i < 256; i++) { c = i; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } }
  c = 0xFFFFFFFF;
  for (i = 0; i < b.length; i++) c = t[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
function xlZip(files) {
  var enc = new TextEncoder(), parts = [], dir = [], off = 0, dirLen = 0;
  function rec(a) {   // [바이트 수, 값] 목록을 리틀 엔디언으로
    var o = []; a.forEach(function (x) { for (var i = 0; i < x[0]; i++) o.push(Math.floor(x[1] / Math.pow(256, i)) & 255); });
    return new Uint8Array(o);
  }
  files.forEach(function (f) {
    var nm = enc.encode(f[0]), b = enc.encode(f[1]);
    var common = [[2, 20], [2, 0x0800], [2, 0], [2, 0], [2, 33], [4, xlCrc(b)], [4, b.length], [4, b.length], [2, nm.length], [2, 0]];
    var h = rec([[4, 0x04034b50]].concat(common)), d = rec([[4, 0x02014b50], [2, 20]].concat(common, [[2, 0], [2, 0], [2, 0], [4, 0], [4, off]]));
    parts.push(h, nm, b); off += h.length + nm.length + b.length;
    dir.push(d, nm); dirLen += d.length + nm.length;
  });
  return new Blob(parts.concat(dir, [rec([[4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, dirLen], [4, off], [2, 0]])]),
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

/* ---------- 그룹별 자료 ---------- */
var GR_KINDS = ['청첩장 방문', '명단 외 방문', '현금만 전달(미방문)', '계좌로만(미방문)', '미방문(축의 없음)'];   // 한 분은 한 칸
function grKind(g) { return GR_KINDS[g.visited ? (g.invited ? 0 : 1) : sentGift(g) ? 2 : bankGift(g) ? 3 : 4]; }
var GR_BANDS = [['5만원 이하', 50000], ['5만원 초과 ~ 10만원', 100000], ['10만원 초과 ~ 20만원', 200000], ['20만원 초과 ~ 30만원', 300000], ['30만원 초과 ~ 50만원', 500000], ['50만원 초과', Infinity]];
function grSum(list, fn) { return list.reduce(function (s, g) { return s + fn(g); }, 0); }
function grCnt(list, fn) { return list.filter(fn).length; }
function grTickets(g) { return g.visited ? (Number(g.tickets) || 0) : 0; }
function grAcct(g) { return bankGift(g) ? acctLabel(g.bankAcct) : ''; }

// [{id, name, list(이름순)}] : 그룹 순서대로, 없어진 그룹에 남은 분은 '미분류'
function grGroups() {
  var out = sortedGroups().map(function (x) { return { id: x.id, name: x.name, list: [] }; }), by = {}, none = { id: '_none', name: '미분류', list: [] };
  out.forEach(function (x) { by[x.id] = x; });
  guestArr().forEach(function (g) { (by[g.groupId] || none).list.push(g); });
  if (none.list.length) out.push(none);
  out.forEach(function (x) { x.list.sort(byName); });
  return out;
}
// 입금 계좌 이름 목록 (등록된 계좌 + 자료에만 있는 '기타 계좌')
function grAccts() {
  var a = ACCOUNTS.map(function (x) { return acctLabel(x.id); });
  guestArr().forEach(function (g) { var n = grAcct(g); if (n && a.indexOf(n) < 0) a.push(n); });
  return a;
}
function grStamp() { return new Date().toLocaleString('ko-KR', { dateStyle: 'long', timeStyle: 'short' }) + ' 기준'; }

// 그룹 한 장: 위에 접수 현황 · 축의금 집계 · 금액대, 아래에 명단
function grSheet(gr) {
  var L = gr.list, n = L.length, accts = grAccts(), S = XS, T = grSum(L, totalGift), payN = grCnt(L, totalGift);
  var HEAD = 8 + Math.max(GR_KINDS.length, accts.length, GR_BANDS.length) + 1;   // 명단 머리줄 번호
  var a = HEAD + 1, z = HEAD + n;
  function rg(c) { return '$' + c + '$' + a + ':$' + c + '$' + z; }
  function c(v, s, f) { return { v: v, s: s, f: n ? f : '' }; }
  var rows = []; for (var i = 0; i < HEAD - 1; i++) rows.push([]);
  function put(col, row, cells) { cells.forEach(function (x, k) { rows[row - 1][col + k] = x; }); }
  put(0, 1, [c(gr.name + ' · 접수 현황과 축의금 상세', S.title)]);
  put(0, 2, [c(grStamp() + ' · 금액 단위: 원', S.note)]);

  // 접수 현황 (B:C)
  put(1, 4, [c('접수 현황', S.sec)]);
  put(1, 5, [c('구분', S.head), c('인원(명)', S.head)]);
  GR_KINDS.forEach(function (k, i) { put(1, 6 + i, [c(k, S.text), c(grCnt(L, function (g) { return grKind(g) === k; }), S.num, 'COUNTIF(' + rg('C') + ',"' + k + '")')]); });
  put(1, 6 + GR_KINDS.length, [c('명단 합계', S.tText), c(n, S.tNum, 'SUM(C6:C' + (5 + GR_KINDS.length) + ')')]);
  put(1, 7 + GR_KINDS.length, [c('식권(장)', S.text), c(grSum(L, grTickets), S.num, 'SUM(' + rg('F') + ')')]);

  // 축의금 집계 (E:H)
  put(4, 4, [c('축의금 집계', S.sec)]);
  put(4, 5, [c('성격', S.head), c('인원(명)', S.head), c('금액', S.head), c('비율', S.head)]);
  var ways = [['현장 봉투', cashGift, 'G'], ['현금만 전달', sentGift, 'H']].concat(accts.map(function (nm) { return ['통장 ' + nm, function (g) { return grAcct(g) === nm ? bankGift(g) : 0; }, '', nm]; }));
  var sumRow = 6 + ways.length;
  ways.forEach(function (w, i) {
    var v = grSum(L, w[1]), r = 6 + i;
    put(4, r, [c(w[0], S.text), c(grCnt(L, w[1]), S.num, w[2] ? 'COUNTIF(' + rg(w[2]) + ',">0")' : 'COUNTIF(' + rg('J') + ',"' + w[3] + '")'),
      c(v, S.num, w[2] ? 'SUM(' + rg(w[2]) + ')' : 'SUMIF(' + rg('J') + ',"' + w[3] + '",' + rg('I') + ')'), c(T ? v / T : 0, S.pct, 'IF(G$' + sumRow + '=0,0,G' + r + '/G$' + sumRow + ')')]);
  });
  put(4, sumRow, [c('총액 (낸 분 기준)', S.tText), c(payN, S.tNum, 'COUNTIF(' + rg('K') + ',">0")'), c(T, S.tNum, 'SUM(G6:G' + (sumRow - 1) + ')'), c(T ? 1 : 0, S.tPct, 'IF(G' + sumRow + '=0,0,1)')]);

  // 금액대 (J:K)
  put(9, 4, [c('금액대별 인원', S.sec)]);
  put(9, 5, [c('한 분 합계 금액', S.head), c('인원(명)', S.head)]);
  GR_BANDS.forEach(function (b, i) {
    var lo = i ? GR_BANDS[i - 1][1] : 0, f = 'COUNTIFS(' + rg('K') + ',">' + lo + '"' + (b[1] === Infinity ? '' : ',' + rg('K') + ',"<=' + b[1] + '"') + ')';
    put(9, 6 + i, [c(b[0], S.text), c(grCnt(L, function (g) { var t = totalGift(g); return t > lo && t <= b[1]; }), S.num, f)]);
  });
  put(9, 6 + GR_BANDS.length, [c('평균 금액', S.tText), c(payN ? Math.round(T / payN) : 0, S.tNum, 'IF(F' + sumRow + '=0,0,ROUND(G' + sumRow + '/F' + sumRow + ',0))')]);

  // 명단
  rows[HEAD - 2] = [c('명단', S.sec)];
  rows.push(['번호', '이름', '구분', '청첩장', '방문 시각', '식권', '현장 봉투', '현금만 전달', '통장 입금', '입금 계좌', '축의금 합계', '전해 주신 분', '참석 회신', '휴대폰', '답례', '메모'].map(function (h) { return c(h, S.head); }));
  L.forEach(function (g, i) {
    var r = a + i, rs = rsvpOf(g), t = g.visited && g.visitedAt;
    function amt(v) { return c(v || '', S.num); }
    rows.push([c(i + 1, S.mid), c(g.name || '', S.text), c(grKind(g), S.text), c(g.invited ? (invTypeLabel(g.invType) || 'O') : '', S.mid), c(t ? xlDate(new Date(t).getTime()) : '', S.date),
      c(g.visited ? grTickets(g) : '', S.num), amt(cashGift(g)), amt(sentGift(g)), amt(bankGift(g)), c(grAcct(g), S.text), totalGift(g) ? c(totalGift(g), S.num, 'SUM(G' + r + ':I' + r + ')') : amt(0),
      c(sentGift(g) ? g.sentVia || '' : '', S.text), c(rsvpText(rs), S.mid), c(g.phone || '', S.mid),
      c(thankCat(g) ? { todo: '남음', doing: '진행 중', done: '완료' }[thStatus(g)] : '', S.mid), c(g.memo || '', S.text)]);
  });
  if (n) rows.push([['', S.tText], ['합계 ' + n + '명', S.tText], ['', S.tText], ['', S.tText], ['', S.tText], [grSum(L, grTickets), S.tNum, 'F'], [grSum(L, cashGift), S.tNum, 'G'], [grSum(L, sentGift), S.tNum, 'H'], [grSum(L, bankGift), S.tNum, 'I'],
    ['', S.tText], [T, S.tNum, 'K'], ['', S.tText], ['', S.tText], ['', S.tText], ['', S.tText], ['', S.tText]].map(function (x) { return c(x[0], x[1], x[2] ? 'SUM(' + x[2] + a + ':' + x[2] + z + ')' : ''); }));
  else rows.push([c('등록된 분이 없습니다.', S.note)]);
  return { name: gr.name, widths: [6, 21, 20, 11, 19, 9, 13, 13, 13, 21, 14, 13, 11, 15, 9, 30], rows: rows, freeze: 0, filter: n ? 'A' + HEAD + ':P' + z : '' };
}

// 전체 요약: 그룹마다 한 줄
function grSummary(gs) {
  var S = XS, accts = grAccts(), all = guestArr(), T = grSum(all, totalGift);
  var cols = [['명단', function (l) { return l.length; }]].concat(GR_KINDS.map(function (k) { return [k, function (l) { return grCnt(l, function (g) { return grKind(g) === k; }); }]; }),
    [['식권(장)', function (l) { return grSum(l, grTickets); }], ['축의금 낸 분', function (l) { return grCnt(l, totalGift); }],
     ['현장 봉투', function (l) { return grSum(l, cashGift); }], ['현금만 전달', function (l) { return grSum(l, sentGift); }]],
    accts.map(function (nm) { return ['통장 ' + nm, function (l) { return grSum(l, function (g) { return grAcct(g) === nm ? bankGift(g) : 0; }); }]; }));
  var a = 5, z = 4 + gs.length, k0 = 1 + cols.length, m0 = k0 - accts.length - 2, cT = xlCol(k0), cN = xlCol(m0 - 1);
  function line(name, l, r, tot) {
    var sN = tot ? S.tNum : S.num, t = grSum(l, totalGift), p = grCnt(l, totalGift);
    function sumF(i) { return tot && gs.length ? 'SUM(' + xlCol(i) + a + ':' + xlCol(i) + z + ')' : ''; }
    return [{ v: name, s: tot ? S.tText : S.text }].concat(cols.map(function (c, i) { return { v: c[1](l), s: sN, f: sumF(i + 1) }; }), [
      { v: t, s: S.tNum, f: 'SUM(' + xlCol(m0) + r + ':' + xlCol(k0 - 1) + r + ')' },
      { v: T ? t / T : 0, s: tot ? S.tPct : S.pct, f: 'IF(' + cT + '$' + (z + 1) + '=0,0,' + cT + r + '/' + cT + '$' + (z + 1) + ')' },
      { v: p ? Math.round(t / p) : 0, s: sN, f: 'IF(' + cN + r + '=0,0,ROUND(' + cT + r + '/' + cN + r + ',0))' },
      { v: l.reduce(function (m, g) { return Math.max(m, totalGift(g)); }, 0), s: sN }]);
  }
  var rows = [[{ v: '그룹별 접수 현황과 축의금 요약', s: S.title }], [{ v: grStamp() + ' · 인원 단위: 명, 금액 단위: 원 · 그룹별 명단은 아래 시트에 있습니다', s: S.note }], [],
    ['그룹'].concat(cols.map(function (c) { return c[0]; }), ['축의금 총액', '비율', '평균 금액', '가장 큰 금액']).map(function (h) { return { v: h, s: S.head }; })];
  gs.forEach(function (x, i) { rows.push(line(x.name, x.list, a + i)); });
  rows.push(line('합계', all, z + 1, true));
  return { name: '전체 요약', widths: [24].concat(cols.map(function (c) { return Math.max(11, c[0].length * 1.7 + 2); }), [15, 9, 12, 14]), rows: rows, freeze: 4 };
}

/* ---------- 화면 (관리자 페이지, 접수 화면 통계 탭) ---------- */
// 앱 안 브라우저면 안내를 띄우고 true
function saveBlocked() {
  // 카카오톡 등 앱 안 브라우저는 파일 내려받기를 지원하지 않음 → 외부 브라우저로 열도록 안내
  if (/KAKAOTALK/i.test(navigator.userAgent)) {
    ask('카카오톡에서는 저장할 수 없습니다', '카카오톡 안의 브라우저는 파일 저장을 지원하지 않습니다.\n크롬·사파리 같은 기본 브라우저로 이 화면을 열어 다시 눌러 주세요.', '기본 브라우저로 열기').then(function (ok) {
      if (ok) location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href);
    });
    return true;
  }
  if (/NAVER|Instagram|FBAN|FBAV|Line\//i.test(navigator.userAgent)) {
    notice('이 앱에서는 저장할 수 없습니다', '앱 안의 브라우저는 파일 저장을 지원하지 않습니다.\n오른쪽 위 메뉴에서 "다른 브라우저로 열기"를 눌러 크롬·사파리에서 다시 눌러 주세요.');
    return true;
  }
  return false;
}
function renderGroupReport() {
  var gs = grGroups();
  $('grList').innerHTML = gs.map(function (x) {
    var v = grCnt(x.list, function (g) { return g.visited; });
    return '<li><div class="main"><div class="nm">' + esc(x.name) + '</div><div class="sb">명단 ' + x.list.length + '명 · 방문 ' + v + '명<br>축의금 ' + grCnt(x.list, totalGift) + '명 · ' + won(grSum(x.list, totalGift)) + '</div></div>' +
      '<button class="b" data-id="' + esc(x.id) + '" onclick="saveGroupReport(this.getAttribute(\'data-id\'))"' + (x.list.length ? '' : ' disabled') + '>엑셀 받기</button></li>';
  }).join('');
  $('grAllBtn').disabled = !guestArr().length;
}
// id 가 있으면 그 그룹만, 없으면 전체(요약 + 그룹마다 시트)
function saveGroupReport(id) {
  if (saveBlocked()) return;
  var gs = grGroups(), one = id ? gs.filter(function (x) { return x.id === id; })[0] : null;
  if (id && !one) return;
  var some = gs.filter(function (x) { return x.list.length; });
  var blob = xlBook(one ? [grSheet(one)] : [grSummary(some)].concat(some.map(grSheet)));
  var d = new Date(), a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (one ? '그룹상세_' + one.name.replace(/[\\\/:*?"<>|]/g, ' ').trim() : '그룹별상세_전체') + '_' + d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + '.xlsx';
  document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  toast((one ? one.name : '전체 그룹') + ' 자료를 만들었습니다');
}
