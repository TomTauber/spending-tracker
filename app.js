import { API_URL } from './config.js';
import {
  applyOps, bucketMonth, entriesIn, lastDay, limitFor, money, monthOf, monthTotals, parseAmount, shiftMonth, today,
} from './logic.js';

const $ = (id) => document.getElementById(id);

/** Builds an element. Text is always set as text, never as HTML. */
function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

/* ---------- What the phone remembers ---------- */

const STORE = 'spending-tracker:v1';
let store = { url: '', key: '', base: null, outbox: [] };
try {
  store = { ...store, ...JSON.parse(localStorage.getItem(STORE) || '{}') };
} catch { /* start fresh */ }

function save() {
  localStorage.setItem(STORE, JSON.stringify(store));
}

let seen = {};
function state() {
  if (seen.base !== store.base || seen.outbox !== store.outbox) {
    seen = { base: store.base, outbox: store.outbox, value: applyOps(store.base, store.outbox) };
  }
  return seen.value;
}

/* ---------- Talking to the Sheet ---------- */

const apiUrl = () => store.url || API_URL;

async function call(url, key, ops) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 40000);
  try {
    // text/plain keeps this a "simple" request, which is the only kind Apps Script accepts from other sites.
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ key, ops }),
      signal: stop.signal,
      credentials: 'omit',
    });
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

let syncing = false;
let trouble = ''; // '', 'offline', 'bad_key' or 'server'

async function sync() {
  if (syncing || !store.key) return;
  syncing = true;
  const { url, key } = { url: apiUrl(), key: store.key };
  const sent = store.outbox;
  let again = false;
  try {
    const r = await call(url, key, sent);
    if (store.key !== key) return; // signed out while waiting
    if (r.ok) {
      trouble = '';
      store.base = r.state;
      store.outbox = store.outbox.slice(sent.length);
      save();
      again = store.outbox.length > 0;
      if (r.rejected.length) flash(`The Sheet refused a change: ${r.rejected[0]}.`);
    } else {
      trouble = r.error === 'bad_key' ? 'bad_key' : 'server';
    }
  } catch {
    trouble = 'offline'; // no connection, or the script did not answer with JSON
  } finally {
    syncing = false;
    render();
  }
  if (again) sync();
}

/** Every change goes through here: shown at once, sent when possible. */
function commit(...ops) {
  store.outbox = [...store.outbox, ...ops];
  save();
  render();
  sync();
}

const put = (entry) => ({ op: 'put', entry });
const del = (id) => ({ op: 'del', id });
function newId() {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return 'id-' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function statusText() {
  const n = store.outbox.length;
  const waiting = n === 1 ? '1 change is saved on this phone' : `${n} changes are saved on this phone`;
  if (trouble === 'bad_key') return 'The secret key no longer works. Enter it again in Settings.';
  if (trouble && n) return `${waiting} and will sync when the Sheet can be reached.`;
  if (trouble) return 'Can’t reach the Sheet. Showing the last saved numbers.';
  const bad = store.base.problems.length;
  if (bad) return `${bad} ${bad === 1 ? 'row' : 'rows'} in the Sheet can’t be read. See Settings.`;
  return '';
}

/* ---------- Confirmation bar ---------- */

let flashNow = null;
let flashTimer;
function flash(text, actions = []) {
  clearTimeout(flashTimer);
  flashNow = { text, actions };
  flashTimer = setTimeout(clearFlash, 8000);
  renderFlash();
}
function clearFlash() {
  clearTimeout(flashTimer);
  flashNow = null;
  renderFlash();
}
function renderFlash() {
  const onHome = !$('home').hidden;
  $('entry-line').hidden = onHome && !!flashNow;
  for (const [el, here] of [[$('home-flash'), onHome], [$('page-flash'), !onHome]]) {
    el.hidden = !(flashNow && here);
    el.replaceChildren();
    if (el.hidden) continue;
    el.append(
      h('p', null, flashNow.text),
      h('div', null, flashNow.actions.map(([label, run]) =>
        h('button', { type: 'button', onclick: () => { clearFlash(); run(); } }, label))),
    );
  }
}

/* ---------- Home: type an amount, tap a bucket ---------- */

const NO_BUCKET = '';
let typed = '';
let kind = 'Spent';
const rowEls = new Map();

for (const t of ['Spent', 'Received', 'Lost']) {
  $('types').append(h('button', { type: 'button', 'data-type': t, onclick: () => { kind = t; renderHome(); } }, t));
}
for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '⌫']) {
  $('keys').append(h('button', { type: 'button', 'aria-label': k === '⌫' ? 'Delete digit' : k, onclick: () => press(k) }, k));
}

function press(k) {
  if (flashNow) clearFlash();
  if (k === '⌫') typed = typed.slice(0, -1);
  else if (k === '.') typed = typed.includes('.') ? typed : (typed || '0') + '.';
  else {
    const next = typed === '0' ? k : typed + k;
    if (/^\d{1,6}(\.\d{0,2})?$/.test(next)) typed = next;
  }
  renderHome();
}

document.addEventListener('keydown', (e) => {
  if ($('home').hidden || $('dialog').open || e.metaKey || e.ctrlKey || e.altKey) return;
  if (/^[0-9.]$/.test(e.key)) press(e.key);
  else if (e.key === 'Backspace') press('⌫');
  else if (e.key === 'Escape') { typed = ''; renderHome(); }
});

function tapRow(bucket) {
  const amount = parseAmount(typed);
  if (!amount) {
    location.hash = `#/bucket/${encodeURIComponent(bucket)}`;
    return;
  }
  const entry = { id: newId(), date: today(), amount, bucket, type: kind, note: '' };
  typed = '';
  kind = 'Spent';
  commit(put(entry));
  const where = bucket || 'no bucket';
  const said = { Spent: `${money(amount)} on ${where}`, Received: `${money(amount)} added to ${where}`, Lost: `${money(amount)} lost from ${where}` };
  flash(bucket ? said[entry.type] : `${money(amount)} ${entry.type.toLowerCase()}, no bucket`, [
    ['Add note', () => editEntry(entry, true)],
    ['Undo', () => { commit(del(entry.id)); flash('Removed.'); }],
  ]);
}

function renderHome() {
  const s = state();
  const month = monthOf(today());
  const amount = parseAmount(typed);

  $('home-title').textContent = !amount ? `Left in ${monthName(month)}`
    : kind === 'Spent' ? 'What was it for?' : 'Which bucket?';
  $('home-status').textContent = statusText();
  $('amount').textContent = `₪${typed || '0'}`;
  $('amount').classList.toggle('empty', !typed);
  for (const b of $('types').children) b.setAttribute('aria-pressed', String(b.dataset.type === kind));

  // Extra or lost money does not have to belong to a bucket.
  const names = amount && kind !== 'Spent' ? [...s.buckets, NO_BUCKET] : s.buckets;
  for (const [name, el] of rowEls) if (!names.includes(name)) { el.remove(); rowEls.delete(name); }
  names.forEach((name, i) => {
    let el = rowEls.get(name);
    if (!el) {
      el = h('button', { type: 'button', class: 'row', onclick: () => tapRow(name) },
        h('span', { class: 'name', dir: 'auto' }, name || 'No bucket, just record it'), h('span', { class: 'sum' }));
      rowEls.set(name, el);
    }
    if ($('rows').children[i] !== el) $('rows').insertBefore(el, $('rows').children[i] || null);
    if (name === NO_BUCKET) return;

    const extra = amount ? { date: today(), amount, bucket: name, type: kind } : undefined;
    const now = bucketMonth(s, name, month);
    const then = extra ? bucketMonth(s, name, month, extra) : now;
    el.style.setProperty('--share', then.share);
    el.classList.toggle('over', now.over && then.over); // turns blue again if this would fix it
    el.classList.toggle('will-over', then.over);
    el.lastChild.replaceChildren(...sumParts(then));
  });
}

function sumParts(b) {
  if (b.left === null) return [money(b.spent), h('small', null, 'spent')];
  return b.over ? [money(-b.left), h('small', null, 'over')] : [money(b.left), h('small', null, 'left')];
}

/* ---------- Pages ---------- */

const monthName = (m) => new Date(`${m}-15T12:00`).toLocaleDateString('en-GB', { month: 'long' });
const monthYear = (m) => new Date(`${m}-15T12:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
const dayName = (d) => new Date(`${d}T12:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

function entryLines(entries, showBucket) {
  return h('ul', { class: 'lines' }, entries.map((e) => {
    const label = { Spent: '', Received: 'Received', Lost: 'Lost', Adjustment: 'Adjustment' }[e.type];
    const bucket = e.bucket || 'No bucket';
    const title = e.note || (showBucket ? bucket : label || 'Spent');
    const under = [e.note && showBucket && bucket, label !== title && label].filter(Boolean).join(', ');
    const sum = e.type === 'Received' ? `+${money(e.amount)}` : money(e.amount);
    return h('li', null, h('button', { type: 'button', onclick: () => editEntry(e) },
      h('span', { class: 'what' }, h('span', { dir: 'auto' }, title), under && h('small', null, under)),
      h('span', { class: 'sum' }, sum)));
  }));
}

function byDay(entries, showBucket) {
  const days = [...new Set(entries.map((e) => e.date))];
  return days.flatMap((d) => [h('h2', null, dayName(d)), entryLines(entries.filter((e) => e.date === d), showBucket)]);
}

const back = (href, label) => h('a', { class: 'back', href }, label);

function monthPage(month) {
  const s = state();
  const now = monthOf(today());
  const months = s.entries.map((e) => monthOf(e.date)).concat(now).sort();
  const go = (by) => () => location.replace(`#/month/${shiftMonth(month, by)}`);
  const t = monthTotals(s, month);
  const entries = entriesIn(s, month);
  return [
    back('#/', 'Back to today'),
    h('div', { class: 'stepper' },
      h('button', { type: 'button', 'aria-label': 'Previous month', disabled: month <= months[0], onclick: go(-1) }, '‹'),
      h('h1', null, monthYear(month)),
      h('button', { type: 'button', 'aria-label': 'Next month', disabled: month >= months[months.length - 1], onclick: go(1) }, '›')),
    h('dl', { class: 'totals' },
      [['Spent', t.spent], ['Received', t.received], ['Lost', t.lost]].map(([k, v]) => h('div', null, h('dt', null, k), h('dd', null, money(v))))),
    h('h2', null, 'Buckets'),
    h('ul', { class: 'lines' }, s.buckets.map((name) => {
      const b = bucketMonth(s, name, month);
      return h('li', null, h('a', { href: `#/bucket/${encodeURIComponent(name)}/${month}` },
        h('span', { class: 'what' }, h('span', { dir: 'auto' }, name), h('small', null, spentOf(b))),
        b.left !== null && h('span', { class: b.over ? 'sum is-over' : 'sum' }, `${money(Math.abs(b.left))} ${b.over ? 'over' : 'left'}`)));
    })),
    ...(entries.length ? byDay(entries, true) : [h('h2', null, 'Entries'), h('p', { class: 'quiet' }, 'Nothing was logged this month.')]),
  ];
}

function spentOf(b) {
  const limit = b.limit === null ? `${money(b.spent)} spent, no limit` : `${money(b.spent)} spent of ${money(b.limit)}`;
  return b.received ? `${limit}, plus ${money(b.received)} received` : limit;
}

function bucketPage(name, month) {
  const s = state();
  if (!s.buckets.includes(name)) return [back('#/', 'Back to today'), h('h1', null, 'This bucket is not in the Limits tab')];
  const b = bucketMonth(s, name, month);
  const current = month === monthOf(today());
  const entries = entriesIn(s, month, name);
  return [
    current ? back('#/', 'Back to today') : back(`#/month/${month}`, `Back to ${monthYear(month)}`),
    h('h1', { dir: 'auto' }, name),
    h('p', { class: b.over ? 'big is-over' : 'big' }, sumParts(b)),
    h('p', { class: 'quiet' }, `${spentOf(b)} in ${monthYear(month)}`),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn', onclick: () => editLimit(name, month) }, 'Change limit'),
      h('button', { type: 'button', class: 'btn', onclick: () => editSpent(name, month) }, 'Set amount spent')),
    ...(entries.length ? byDay(entries, false) : [h('h2', null, 'Entries'), h('p', { class: 'quiet' }, 'Nothing here yet. Type an amount on the first screen, then tap this bucket.')]),
  ];
}

function settingsPage() {
  const s = state();
  const month = monthOf(today());
  return [
    back('#/', 'Back to today'),
    h('h1', null, 'Settings'),
    h('h2', null, 'Monthly limits'),
    h('ul', { class: 'lines' }, s.buckets.map((name) => {
      const limit = limitFor(s.limits, name, month);
      return h('li', null, h('button', { type: 'button', onclick: () => editLimit(name, month) },
        h('span', { class: 'what', dir: 'auto' }, name), h('span', { class: 'sum' }, limit === null ? 'No limit' : money(limit))));
    })),
    s.problems.length > 0 && h('h2', null, 'Rows that can’t be read'),
    s.problems.length > 0 && h('p', { class: 'quiet' }, 'These are not counted until they are fixed in the Sheet.'),
    s.problems.map((p) => h('p', { class: 'error' }, p)),
    h('h2', null, 'Google Sheet'),
    h('p', { class: 'quiet' }, statusText() || (store.outbox.length ? 'Sending changes…' : 'Everything is synced.')),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn', onclick: () => sync() }, 'Sync now'),
      /^https:\/\/docs\.google\.com\//.test(s.sheetUrl || '') && h('a', { class: 'btn', href: s.sheetUrl, target: '_blank', rel: 'noopener' }, 'Open the Sheet'),
      h('button', { type: 'button', class: 'btn', onclick: () => { location.hash = '#/connect'; } }, 'Change key or address')),
  ];
}

function connectPage() {
  const error = h('p', { class: 'error', role: 'alert' });
  const url = h('input', { name: 'url', type: 'url', required: true, autocomplete: 'off', placeholder: 'https://script.google.com/macros/s/…/exec', value: apiUrl() });
  const key = h('input', { name: 'key', type: 'text', required: true, autocomplete: 'off', autocapitalize: 'none', autocorrect: 'off', spellcheck: 'false', placeholder: 'abcd-efgh-jkmn-pqrs-tuvw' });
  const button = h('button', { class: 'btn main' }, 'Connect');
  const submit = async (e) => {
    e.preventDefault();
    const address = url.value.trim();
    error.textContent = '';
    if (!/^https:\/\/script\.google\.com\/.+\/exec$/.test(address) && !address.startsWith(location.origin)) {
      error.textContent = 'The address should start with https://script.google.com and end with /exec.';
      return;
    }
    button.disabled = true;
    button.textContent = 'Connecting…';
    try {
      const r = await call(address, key.value, []);
      if (r.ok) {
        store = { ...store, url: address === API_URL ? '' : address, key: key.value.trim(), base: r.state };
        trouble = '';
        save();
        navigator.storage?.persist?.();
        location.hash = '#/';
        render();
        sync();
        return;
      }
      error.textContent = r.error === 'bad_key' ? 'That key is not right. Check it against the one in the Apps Script log.'
        : `The Sheet answered with an error. ${r.message || 'Try again in a moment.'}`;
    } catch {
      error.textContent = 'No answer from that address. Check your connection, and that the web app’s access is set to “Anyone”.';
    }
    button.disabled = false;
    button.textContent = 'Connect';
  };
  return [
    store.base && back('#/settings', 'Back to Settings'),
    h('div', { class: 'connect' },
      h('h1', null, 'Connect your Google Sheet'),
      h('p', { class: 'quiet' }, 'You only do this once. The key is kept on this phone.'),
      h('form', { onsubmit: submit },
        h('label', null, 'Web app address', url),
        h('label', null, 'Secret key', key),
        error, h('div', null, button))),
  ];
}

/* ---------- Dialogs ---------- */

const dialog = $('dialog');
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

function openDialog(title, fields, onsave, { saveLabel = 'Save', extra } = {}) {
  const error = h('p', { class: 'error', role: 'alert' });
  const form = h('form', {
    novalidate: true,
    onsubmit: (e) => {
      e.preventDefault();
      const message = onsave(new FormData(form));
      if (message) error.textContent = message;
      else dialog.close();
    },
  },
  h('h2', null, title), fields, error,
  h('div', { class: 'actions' },
    h('button', { class: 'btn main' }, saveLabel),
    h('button', { type: 'button', class: 'btn plain', onclick: () => dialog.close() }, 'Cancel'),
    extra));
  dialog.replaceChildren(form);
  if (!dialog.open) dialog.showModal();
}

function amountField(label, name, value, hint, signed) {
  return h('label', null, label,
    h('input', { name, value, inputmode: signed ? 'text' : 'decimal', autocomplete: 'off' }), hint && h('small', null, hint));
}

function editEntry(entry, focusNote) {
  const s = state();
  const type = entry.type;
  const kinds = type === 'Adjustment' ? ['Adjustment'] : ['Spent', 'Received', 'Lost'];
  const option = (selected) => (o) => h('option', { value: o, selected: o === selected }, o || 'No bucket');
  const note = h('input', { name: 'note', value: entry.note, dir: 'auto', maxlength: 500, autocomplete: 'off' });
  openDialog('Edit entry', [
    h('label', null, 'What was it for?', note),
    amountField('Amount in ₪', 'amount', String(entry.amount), type === 'Adjustment' && 'Use a minus sign to lower the amount spent.', type === 'Adjustment'),
    h('label', null, 'Bucket', h('select', { name: 'bucket' }, [...s.buckets, NO_BUCKET].map(option(entry.bucket)))),
    h('label', null, 'Kind', h('select', { name: 'type' }, kinds.map(option(type)))),
    h('label', null, 'Date', h('input', { type: 'date', name: 'date', value: entry.date, required: true })),
  ], (f) => {
    const amount = parseAmount(f.get('amount'));
    const next = { ...entry, amount, bucket: f.get('bucket'), type: f.get('type'), note: f.get('note').trim(), date: f.get('date') };
    if (amount === null || (amount <= 0 && type !== 'Adjustment' && amount !== entry.amount)) return 'Enter an amount above zero, such as 40 or 12.50.';
    if (!next.date) return 'Choose a date.';
    if (!next.bucket && (next.type === 'Spent' || next.type === 'Adjustment')) return 'Choose a bucket for this.';
    commit(put(next));
    flash('Saved.', [['Undo', () => commit(put(entry))]]);
  }, {
    extra: h('button', {
      type: 'button',
      class: 'btn plain end',
      onclick: () => {
        dialog.close();
        commit(del(entry.id));
        flash('Entry deleted.', [['Undo', () => commit(put(entry))]]);
      },
    }, 'Delete'),
  });
  if (focusNote) note.focus();
}

function editLimit(bucket, month) {
  const limit = limitFor(state().limits, bucket, month);
  const radio = (value, label, checked) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'scope', value, checked }), label);
  openDialog(`${bucket}: change limit`, [
    amountField('Monthly limit in ₪', 'limit', limit === null ? '' : String(limit), 'Leave empty for no limit.'),
    h('fieldset', null,
      radio('once', `Only ${monthYear(month)}`, true),
      radio('every', `${monthYear(month)} and every month after`)),
  ], (f) => {
    const text = f.get('limit').trim();
    const value = text === '' ? null : parseAmount(text);
    if (text !== '' && (value === null || value < 0)) return 'Enter an amount such as 500, or leave it empty for no limit.';
    commit({ op: 'limit', bucket, limit: value, from: month, once: f.get('scope') === 'once' });
    flash(value === null ? `${bucket} has no limit now.` : `${bucket} limit is ${money(value)} now.`);
  });
}

function editSpent(bucket, month) {
  const { spent } = bucketMonth(state(), bucket, month);
  openDialog(`${bucket}: set amount spent`, [
    amountField(`Spent in ${monthYear(month)}, in ₪`, 'spent', String(spent),
      'Your entries stay as they are. The difference is added as one adjustment, which you can edit or delete.'),
  ], (f) => {
    const target = parseAmount(f.get('spent'));
    if (target === null || target < 0) return 'Enter an amount such as 300.';
    const amount = Math.round((target - bucketMonth(state(), bucket, month).spent) * 100) / 100;
    if (!amount) return;
    const day = month === monthOf(today()) ? today() : lastDay(month);
    const entry = { id: newId(), date: day, amount, bucket, type: 'Adjustment', note: `Set spent to ${money(target)}` };
    commit(put(entry));
    flash(`${bucket} is set to ${money(target)} spent.`, [['Undo', () => commit(del(entry.id))]]);
  });
}

/* ---------- Showing the right page ---------- */

let shown;
function render() {
  const connected = store.key && store.base;
  const [, page = '', a, b] = location.hash.split('/');
  const name = connected ? page : 'connect';
  const home = connected && !['month', 'bucket', 'settings', 'connect'].includes(page);
  $('home').hidden = !home;
  $('page').hidden = home;
  const isMonth = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m || '');
  const month = (m) => (isMonth(m) ? m : monthOf(today()));

  if (home) renderHome();
  // The connect form is left alone once shown, so a background sync cannot wipe what is being typed.
  else if (name !== 'connect' || shown !== 'connect') {
    const parts = name === 'month' ? monthPage(month(a))
      : name === 'bucket' ? bucketPage(decodeURIComponent(a || ''), month(b))
      : name === 'settings' ? settingsPage()
      : connectPage();
    $('page').replaceChildren(...parts.flat().filter(Boolean));
  }
  shown = home ? 'home' : name;
  renderFlash();
}

window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });
window.addEventListener('online', sync);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (store.base) render(); // the month may have changed while the app was closed
  sync();
});
setInterval(() => { if (document.visibilityState === 'visible') sync(); }, 60000);

render();
sync();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
