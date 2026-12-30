import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyOps, bucketMonth, lastDay, limitFor, money, monthLeft, monthTotals, parseAmount, shiftMonth } from '../logic.js';
import { loadScript } from './fake-google.mjs';

const entry = (o) => ({ id: 'id-aaaaaa', date: '2026-12-30', amount: 40, bucket: 'Food', type: 'Spent', note: '', ...o });
function ready() {
  const s = loadScript();
  s.api.setup();
  s.send = (...ops) => s.post({ key: s.props.KEY, ops });
  s.rows = (tab) => s.ss.getSheetByName(tab).cells;
  // Pin the starting month so the tests do not depend on today's date.
  s.rows('Limits').slice(1).forEach((r) => { r[2] = '2026-12'; });
  return s;
}

test('amounts are read and shown correctly', () => {
  assert.deepEqual(['40', '12.5', '12,50', '1,560', '₪ 7', '-20', '', 'abc', '.'].map(parseAmount), [40, 12.5, 12.5, 1560, 7, -20, null, null, null]);
  assert.deepEqual([money(1560), money(12.5), money(-60)], ['₪1,560', '₪12.50', '−₪60']);
});

test('months', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
  assert.equal(lastDay('2028-02'), '2028-02-29');
});

test('left, over, received, lost, adjustment and a new month', () => {
  const s = {
    limits: [{ bucket: 'Food', limit: 400, from: '2026-12', once: false }],
    entries: [entry(), entry({ amount: 0.1 }), entry({ amount: 0.2 }), entry({ amount: 50, type: 'Lost' }),
      entry({ amount: 100, type: 'Received' }), entry({ amount: -10, type: 'Adjustment' }), entry({ amount: 9, type: 'Received', bucket: '' })],
  };
  const b = bucketMonth(s, 'Food', '2026-12');
  assert.equal(b.spent, 80.3);
  assert.equal(b.left, 419.7);
  assert.equal(bucketMonth(s, 'Food', '2026-12', entry({ amount: 500 })).over, true);
  assert.equal(bucketMonth(s, 'Food', '2027-01').left, 400);
  assert.deepEqual(monthTotals(s, '2026-12'), { spent: 30.3, received: 109, lost: 50 });
});

test('total left: over counts against it, buckets without a limit do not', () => {
  const s = {
    buckets: ['Food', 'Fun', 'Everything else'],
    limits: [{ bucket: 'Food', limit: 400, from: '2026-12', once: false }, { bucket: 'Fun', limit: 100, from: '2026-12', once: false }],
    entries: [entry({ amount: 450.5 }), entry({ amount: 20, bucket: 'Fun', type: 'Received' }), entry({ amount: 999, bucket: 'Everything else' })],
  };
  assert.deepEqual(monthLeft(s, '2026-12'), { left: 69.5, available: 520, over: false });
  assert.equal(monthLeft({ ...s, entries: [entry({ amount: 600 })] }, '2026-12').over, true);
});

test('limits: one month only, from now on, history kept; app and script agree', () => {
  const s = ready();
  let local = s.send().state;
  const both = (op) => { local = applyOps(local, [op]); return s.send(op).state; };
  const check = (server, month, want) => {
    assert.equal(limitFor(server.limits, 'Food', month), want);
    assert.equal(limitFor(local.limits, 'Food', month), want);
  };
  const limit = (o) => ({ op: 'limit', bucket: 'Food', ...o });
  let r = both(limit({ limit: 600, from: '2027-01', once: true }));
  check(r, '2026-12', 400); check(r, '2027-01', 600); check(r, '2027-02', 400);
  r = both(limit({ limit: 450, from: '2027-01', once: false }));
  check(r, '2026-12', 400); check(r, '2027-01', 450); check(r, '2027-02', 450);
  r = both(limit({ limit: null, from: '2027-02', once: true }));
  check(r, '2027-02', null); check(r, '2027-03', 450);
  assert.deepEqual(r.buckets[2], 'Food');
});

test('setup creates everything and can be repeated without losing data', () => {
  const s = ready();
  assert.match(s.props.KEY, /^([a-z2-9]{4}-){4}[a-z2-9]{4}$/);
  assert.equal(s.ss.getSheetByName('Sheet1'), null);
  const key = s.props.KEY;
  s.send({ op: 'put', entry: entry() });
  s.api.setup();
  assert.equal(s.props.KEY, key);
  assert.equal(s.send().state.entries.length, 1);
  assert.equal(s.send().state.buckets.length, 6);
});

test('the key is required', () => {
  const s = ready();
  for (const key of [undefined, '', 'wrong', null]) assert.deepEqual(s.post({ key }), { ok: false, error: 'bad_key' });
  assert.equal(s.post('not json').error, 'bad_request');
  assert.equal(s.post({ key: s.props.KEY.toUpperCase().replace(/-/g, ' ') }).ok, true);
  delete s.props.KEY;
  assert.equal(s.post({ key: '' }).ok, false);
});

test('add, retry, edit and delete', () => {
  const s = ready();
  s.send({ op: 'put', entry: entry() });
  let r = s.send({ op: 'put', entry: entry() });
  assert.deepEqual(r.state.entries, [entry()]);
  r = s.send({ op: 'put', entry: entry({ amount: 55.5, note: 'pizza', date: '2026-11-02' }) });
  assert.deepEqual(r.state.entries, [entry({ amount: 55.5, note: 'pizza', date: '2026-11-02' })]);
  assert.equal(s.send({ op: 'del', id: 'id-aaaaaa' }).state.entries.length, 0);
  assert.equal(s.send({ op: 'del', id: 'id-aaaaaa' }).ok, true);
});

test('a bad change is refused without blocking the others', () => {
  const s = ready();
  const r = s.send({ op: 'put', entry: entry({ date: '2026-02-31' }) }, { op: 'put', entry: entry() }, null);
  assert.equal(r.rejected.length, 2);
  assert.equal(r.state.entries.length, 1);
});

test('notes cannot become formulas', () => {
  const s = ready();
  for (const note of ['=1+1', "'quoted", '+5', '-x', '@me']) {
    assert.equal(s.send({ op: 'put', entry: entry({ note }) }).state.entries[0].note, note);
  }
});

test('rows typed into the Sheet by a person or an AI', () => {
  const s = ready();
  const rows = s.rows('Entries');
  rows.push(['2026-12-30', 40, 'food', '', '', ''], ['30/12/2026', '₪1,200', 'Driving test', 'spent', 'x', ''], [],
    ['2026-12-30', 5, 'Foood', 'Spent', '', ''], ['', 5, 'Food', 'Spent', '', ''], ['2026-12-30', 200, '', 'Received', 'gift', '']);
  const r = s.send();
  assert.deepEqual(r.state.entries.map((e) => [e.date, e.amount, e.bucket, e.type]),
    [['2026-12-30', 40, 'Food', 'Spent'], ['2026-12-30', 1200, 'Driving test', 'Spent'], ['2026-12-30', 200, '', 'Received']]);
  assert.equal(r.state.problems.length, 2);
  assert.match(r.state.problems[0], /row 5: unknown bucket "Foood"/);
  assert.deepEqual(s.send().state.entries, r.state.entries, 'IDs stay the same');
});

test('a full Sheet grows', () => {
  const s = ready();
  s.ss.getSheetByName('Entries').max = 2;
  s.send({ op: 'put', entry: entry() });
  assert.equal(s.send({ op: 'put', entry: entry({ id: 'id-bbbbbb' }) }).state.entries.length, 2);
});
