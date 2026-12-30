// Just enough of Google Apps Script, in memory, to run apps-script/Code.gs on a computer.
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const colNo = (s) => s.charCodeAt(0) - 64;

class Sheet {
  constructor(ss, name) { Object.assign(this, { ss, name, cells: [], max: 1000 }); }
  getName() { return this.name; }
  getParent() { return this.ss; }
  getMaxRows() { return this.max; }
  insertRowsAfter(_, n) { this.max += n; }
  setFrozenRows() {}
  setColumnWidth() {}
  getLastRow() {
    let n = this.cells.length;
    while (n && !(this.cells[n - 1] || []).some((c) => c !== '' && c !== undefined)) n--;
    return n;
  }
  deleteRow(r) { this.cells.splice(r - 1, 1); this.max--; }
  getRange(r, c, rows = 1, cols = 1) {
    if (typeof r === 'string') { // only used for formatting whole columns
      const m = r.match(/^([A-Z])(\d+)/);
      return this.getRange(Number(m[2]), colNo(m[1]));
    }
    if (r < 1 || r + rows - 1 > this.max) throw new Error('Those rows are out of bounds.');
    const range = {
      getValues: () => Array.from({ length: rows }, (_, i) =>
        Array.from({ length: cols }, (_, j) => this.cells[r - 1 + i]?.[c - 1 + j] ?? '')),
      setValues: (v) => {
        v.forEach((line, i) => line.forEach((x, j) => { (this.cells[r - 1 + i] ??= [])[c - 1 + j] = store(x); }));
        return range;
      },
      setValue: (x) => range.setValues([[x]]),
      clearContent: () => range.setValues(Array.from({ length: rows }, () => Array(cols).fill(''))),
    };
    for (const k of ['setNumberFormat', 'setNumberFormats', 'setFontWeight', 'setDataValidation']) range[k] = () => range;
    return range;
  }
}

// Like Sheets: formulas run, a leading apostrophe means "text", ISO dates become real dates.
function store(x) {
  if (typeof x !== 'string') return x;
  if (x.startsWith('=')) return '#FORMULA!';
  if (x.startsWith("'")) return x.slice(1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(x)) return new Date(`${x}T12:00:00Z`);
  return x;
}

export function loadScript() {
  const sheets = [];
  const props = {};
  const ss = {
    getSheetByName: (n) => sheets.find((s) => s.name === n) || null,
    insertSheet: (n) => { const s = new Sheet(ss, n); sheets.push(s); return s; },
    deleteSheet: (s) => sheets.splice(sheets.indexOf(s), 1),
    setSpreadsheetTimeZone() {}, rename() {},
    getSpreadsheetTimeZone: () => 'Asia/Jerusalem',
    getUrl: () => 'https://docs.google.com/spreadsheets/d/fake/edit',
  };
  ss.insertSheet('Sheet1');
  const rule = new Proxy({}, { get: (_, k) => (k === 'build' ? () => ({}) : () => rule) });
  const context = vm.createContext({
    console,
    SpreadsheetApp: { getActiveSpreadsheet: () => ss, flush() {}, newDataValidation: () => rule },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: (t) => ({ setMimeType: () => t }) },
    Utilities: {
      getUuid: randomUUID,
      DigestAlgorithm: { SHA_512: 1 },
      computeDigest: (_, s) => [...new Int8Array(createHash('sha512').update(s).digest())],
      formatDate: (d, zone, f) => {
        const day = new Intl.DateTimeFormat('en-CA', { timeZone: zone }).format(d);
        return f === 'yyyy-MM' ? day.slice(0, 7) : day;
      },
    },
  });
  vm.runInContext(readFileSync(new URL('../apps-script/Code.gs', import.meta.url), 'utf8'), context);
  return { api: context, ss, props, post: (body) => JSON.parse(context.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } })) };
}
