/**
 * Spending tracker: a small JSON API on top of this Google Sheet.
 *
 * First time: run setup() once, copy the key from the execution log,
 * then Deploy > New deployment > Web app (Execute as: Me, Access: Anyone).
 *
 * @OnlyCurrentDoc
 */

var TIME_ZONE = 'Asia/Jerusalem';
var ENTRY_HEAD = ['Date', 'Amount', 'Bucket', 'Type', 'Note', 'ID'];
var LIMIT_HEAD = ['Bucket', 'Monthly limit', 'Starting month', 'Applies to'];
var TYPES = ['Spent', 'Received', 'Lost', 'Adjustment'];
var EVERY = 'Every month';
var ONCE = 'This month only';
var ENTRY_FORMAT = ['yyyy-mm-dd', '#,##0.00', '@', '@', '@', '@'];
var LIMIT_FORMAT = ['@', '#,##0.00', '@', '@'];

var STARTING_LIMITS = [
  ['Driving lessons', 1560],
  ['Driving test', 500],
  ['Food', 400],
  ['Friends / going out', 500],
  ['Subscriptions', 155],
  ['Everything else', '']
];

/* ---------- Run these by hand from the editor ---------- */

/** Creates the tabs and the key. Safe to run again: it never erases data. */
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone(TIME_ZONE);
  ss.rename('Spending Tracker');

  if (!ss.getSheetByName('Entries')) {
    var entries = ss.insertSheet('Entries');
    writeHead_(entries, ENTRY_HEAD, [110, 90, 170, 110, 280, 190]);
    entries.getRange('C2:C').setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInRange(ensureLimits_(ss).getRange('A2:A'), true).setAllowInvalid(true).build());
    entries.getRange('D2:D').setDataValidation(SpreadsheetApp.newDataValidation()
      .requireValueInList(TYPES, true).setAllowInvalid(true).build());
    entries.getRange('A2:A').setNumberFormat(ENTRY_FORMAT[0]);
    entries.getRange('B2:B').setNumberFormat(ENTRY_FORMAT[1]);
    entries.getRange('E2:F').setNumberFormat('@');
  }
  ensureLimits_(ss);
  if (!ss.getSheetByName('Read me')) writeReadMe_(ss);

  var blank = ss.getSheetByName('Sheet1') || ss.getSheetByName('גיליון1');
  if (blank && blank.getLastRow() === 0) ss.deleteSheet(blank);

  if (!props_().getProperty('KEY')) props_().setProperty('KEY', makeKey_());
  showKey();
}

/** Prints the current key in the execution log. */
function showKey() {
  console.log('Your secret key: ' + props_().getProperty('KEY'));
}

/** Replaces the key. The old one stops working immediately. */
function changeKey() {
  props_().setProperty('KEY', makeKey_());
  showKey();
}

/* ---------- Web API ---------- */

function doGet() {
  return json_({ ok: true, message: 'Spending tracker API is running.' });
}

/**
 * Body: { key, ops: [...] }. Applies the ops, then returns the whole state.
 *   { op: 'put',   entry: { id, date, amount, bucket, type, note } }   add or edit
 *   { op: 'del',   id }
 *   { op: 'limit', bucket, limit (number or null), from: 'yyyy-mm', once: bool }
 * Repeating an op is harmless, so the app can retry after a lost connection.
 */
function doPost(e) {
  var req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return json_({ ok: false, error: 'bad_request' });
  }
  var key = props_().getProperty('KEY');
  if (!key || !req || cleanKey_(req.key) !== cleanKey_(key)) {
    return json_({ ok: false, error: 'bad_key' });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return json_({ ok: false, error: 'busy' });
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var rejected = [];
    (req.ops || []).forEach(function (op) {
      var problem = applyOp_(ss, op);
      if (problem) rejected.push(problem);
    });
    SpreadsheetApp.flush();
    return json_({ ok: true, rejected: rejected, state: readState_(ss) });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: 'server', message: String(err && err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Writing ---------- */

/** Returns a message if the op is invalid, otherwise nothing. */
function applyOp_(ss, op) {
  if (op && op.op === 'put') return putEntry_(ss.getSheetByName('Entries'), op.entry || {});
  if (op && op.op === 'del') return deleteEntry_(ss.getSheetByName('Entries'), op.id);
  if (op && op.op === 'limit') return setLimit_(ss.getSheetByName('Limits'), op);
  return 'Unknown operation';
}

function putEntry_(sheet, x) {
  if (!/^id-[a-z0-9]{6,40}$/.test(x.id || '')) return 'Entry has no valid ID';
  if (!isDay_(x.date)) return 'Entry has no valid date';
  if (typeof x.amount !== 'number' || !isFinite(x.amount)) return 'Entry has no valid amount';
  if (TYPES.indexOf(x.type) < 0) return 'Entry has an unknown type';
  var row = findEntry_(sheet, x.id) || sheet.getLastRow() + 1;
  writeRow_(sheet, row, [x.date, x.amount, asText_(x.bucket), x.type, asText_(x.note), x.id], ENTRY_FORMAT);
}

function deleteEntry_(sheet, id) {
  var row = id && findEntry_(sheet, id);
  if (row) removeRow_(sheet, row);
}

function setLimit_(sheet, op) {
  if (!op.bucket) return 'Limit has no bucket';
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(op.from || '')) return 'Limit has no valid month';
  if (op.limit !== null && !(typeof op.limit === 'number' && op.limit >= 0 && isFinite(op.limit))) {
    return 'Limit is not a valid amount';
  }
  var rows = readLimits_(sheet);
  var target = 0, stale = [];
  rows.forEach(function (r) {
    if (!same_(r.bucket, op.bucket) || r.from !== op.from) return;
    if (r.once === !!op.once) target = target || r.row;
    else if (!op.once) stale.push(r.row); // a lasting change replaces that month's one-off
  });
  writeRow_(sheet, target || sheet.getLastRow() + 1,
    [asText_(op.bucket), op.limit === null ? '' : op.limit, op.from, op.once ? ONCE : EVERY], LIMIT_FORMAT);
  stale.sort(function (a, b) { return b - a; }).forEach(function (r) { sheet.deleteRow(r); });
}

function writeRow_(sheet, row, values, formats) {
  var max = sheet.getMaxRows();
  if (row > max) sheet.insertRowsAfter(max, 200);
  sheet.getRange(row, 1, 1, values.length).setNumberFormats([formats]).setValues([values]);
}

/** Sheets refuses to delete the only row under a frozen header, so clear it instead. */
function removeRow_(sheet, row) {
  if (sheet.getMaxRows() <= 2) sheet.getRange(row, 1, 1, ENTRY_HEAD.length).clearContent();
  else sheet.deleteRow(row);
}

function findEntry_(sheet, id) {
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var ids = sheet.getRange(2, 6, last - 1, 1).getValues();
  for (var i = 0; i < ids.length; i++) if (String(ids[i][0]) === id) return i + 2;
  return 0;
}

/* ---------- Reading. Forgiving, because people and AIs also type in the Sheet ---------- */

function readState_(ss) {
  var limits = readLimits_(ss.getSheetByName('Limits'));
  var buckets = [];
  limits.forEach(function (l) {
    if (!buckets.some(function (b) { return same_(b, l.bucket); })) buckets.push(l.bucket);
  });
  var problems = [];
  limits.forEach(function (l) {
    if (l.problem) problems.push('Limits row ' + l.row + ': ' + l.problem);
  });
  var entries = readEntries_(ss.getSheetByName('Entries'), buckets, ss.getSpreadsheetTimeZone(), problems);
  return {
    buckets: buckets,
    limits: limits.filter(function (l) { return !l.problem; }).map(function (l) {
      return { bucket: canonical_(l.bucket, buckets), limit: l.limit, from: l.from, once: l.once };
    }),
    entries: entries,
    problems: problems,
    sheetUrl: ss.getUrl()
  };
}

function readEntries_(sheet, buckets, zone, problems) {
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var seen = {}, out = [];
  sheet.getRange(2, 1, last - 1, 6).getValues().forEach(function (v, i) {
    var row = i + 2;
    if (v.slice(0, 5).every(function (c) { return c === ''; })) return;

    var date = toDay_(v[0], zone);
    var amount = toNumber_(v[1]);
    var type = v[3] === '' ? 'Spent' : canonical_(v[3], TYPES);
    var bucket = String(v[2]).trim();
    var known = bucket ? canonical_(bucket, buckets) : '';
    var why = !date ? 'the date is missing or unreadable'
      : amount === null ? 'the amount is missing or unreadable'
      : !type ? 'unknown type "' + v[3] + '"'
      : bucket && !known ? 'unknown bucket "' + bucket + '"'
      : !bucket && type !== 'Received' && type !== 'Lost' ? 'no bucket'
      : '';
    if (why) {
      problems.push('Entries row ' + row + ': ' + why);
      return;
    }

    // Rows added straight into the Sheet have no ID yet, or a copied one.
    var id = String(v[5]);
    if (!/^id-[a-z0-9]{6,40}$/.test(id) || seen[id]) {
      id = 'id-' + Utilities.getUuid().replace(/-/g, '');
      sheet.getRange(row, 6).setNumberFormat('@').setValue(id);
    }
    seen[id] = true;
    out.push({ id: id, date: date, amount: amount, bucket: known, type: type, note: String(v[4]) });
  });
  return out;
}

function readLimits_(sheet) {
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var zone = sheet.getParent().getSpreadsheetTimeZone();
  return sheet.getRange(2, 1, last - 1, 4).getValues().map(function (v, i) {
    var limit = v[1] === '' ? null : toNumber_(v[1]);
    var from = isDate_(v[2]) ? Utilities.formatDate(v[2], zone, 'yyyy-MM') : String(v[2]).trim().slice(0, 7);
    return {
      row: i + 2,
      bucket: String(v[0]).trim(),
      limit: limit,
      from: from,
      once: same_(v[3], ONCE),
      problem: v[1] !== '' && limit === null ? 'the limit is unreadable'
        : !/^\d{4}-(0[1-9]|1[0-2])$/.test(from) ? 'the starting month should look like 2026-12' : ''
    };
  }).filter(function (l) { return l.bucket; });
}

/* ---------- Helpers ---------- */

function toDay_(v, zone) {
  if (isDate_(v)) return Utilities.formatDate(v, zone, 'yyyy-MM-dd');
  var s = String(v).trim(), m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) s = [m[1], pad_(m[2]), pad_(m[3])].join('-');
  else if ((m = s.match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{4})$/))) s = [m[3], pad_(m[2]), pad_(m[1])].join('-');
  return isDay_(s) ? s : '';
}

function isDay_(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  var d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

function toNumber_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : null;
  var s = String(v).replace(/[₪,\s]/g, '');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

/** Stops a note such as "=1+1" from being run as a formula. */
function asText_(v) {
  var s = String(v === undefined || v === null ? '' : v).slice(0, 500);
  return /^[=+\-@']/.test(s) ? "'" + s : s;
}

function isDate_(v) { return Object.prototype.toString.call(v) === '[object Date]'; }
function pad_(n) { return ('0' + n).slice(-2); }
function same_(a, b) { return String(a).trim().toLowerCase() === String(b).trim().toLowerCase(); }
function canonical_(v, list) {
  return list.filter(function (x) { return same_(x, v); })[0] || '';
}
function props_() { return PropertiesService.getScriptProperties(); }
function cleanKey_(k) { return String(k || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }
function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

/** 20 random characters with no look-alikes, in groups of 4 so it can be typed on a phone. */
function makeKey_() {
  var alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_512, Utilities.getUuid() + Utilities.getUuid());
  var chars = bytes.map(function (b) { return (b + 256) % 256; })
    .filter(function (b) { return b < 248; }).slice(0, 20)
    .map(function (b) { return alphabet[b % 31]; }).join('');
  return chars.match(/.{4}/g).join('-');
}

function writeHead_(sheet, head, widths) {
  sheet.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold');
  sheet.setFrozenRows(1);
  widths.forEach(function (w, i) { sheet.setColumnWidth(i + 1, w); });
}

function ensureLimits_(ss) {
  var sheet = ss.getSheetByName('Limits');
  if (sheet) return sheet;
  sheet = ss.insertSheet('Limits');
  writeHead_(sheet, LIMIT_HEAD, [170, 110, 120, 130]);
  var month = Utilities.formatDate(new Date(), TIME_ZONE, 'yyyy-MM');
  STARTING_LIMITS.forEach(function (b, i) {
    writeRow_(sheet, i + 2, [b[0], b[1], month, EVERY], LIMIT_FORMAT);
  });
  return sheet;
}

function writeReadMe_(ss) {
  var lines = [
    'How this Sheet works (for people and AI assistants)',
    '',
    'This Sheet is the only data store for a personal spending tracker. All amounts are shekels (ILS).',
    '',
    'To log something, add ONE row at the bottom of the Entries tab:',
    'Date: YYYY-MM-DD, today unless told otherwise (Israel time).',
    'Amount: a plain positive number, no currency sign.',
    'Bucket: one of the names in the Limits tab, spelled the same. Use "Everything else" if nothing fits.',
    'Type: Spent (a purchase), Received (extra money in), Lost (money lost, such as a dropped bill), or Adjustment.',
    'Note: optional, what it was for.',
    'ID: leave empty. The app fills it in. Never copy an ID from another row.',
    'Example: "40 on food" becomes 2026-12-30 | 40 | Food | Spent | (empty) | (empty)',
    '',
    'How the numbers work, per bucket and calendar month:',
    'Left = limit + Received - Spent - Lost - Adjustment. Below zero means over the limit, which is allowed.',
    'Received and Lost may have an empty Bucket: they are recorded but change no bucket.',
    'Adjustment corrects the amount spent. Positive means more was spent, negative means less.',
    '',
    'Limits tab: do not overwrite an old row to change a limit, or past months will change too. Add a row:',
    'Starting month: YYYY-MM. Applies to: "Every month" (from then on) or "This month only".',
    'An empty Monthly limit means no limit. A new bucket name in this tab creates a new bucket.',
    '"This month only" wins for its month; otherwise the latest "Every month" row that has started applies.',
    'If extra money was logged as Received in a bucket, do not also raise that limit, or it counts twice.',
    '',
    'To correct or remove an entry, edit or delete its row in Entries. There is no monthly reset to do: months are worked out from the dates.'
  ];
  var sheet = ss.insertSheet('Read me');
  sheet.getRange(1, 1, lines.length, 1).setNumberFormat('@').setValues(lines.map(function (l) { return [l]; }));
  sheet.getRange(1, 1).setFontWeight('bold');
  sheet.setColumnWidth(1, 860);
}
