// Pure calculations: no page, no network. Money is summed in agorot to avoid rounding drift.

const agorot = (n) => Math.round(n * 100);

export const monthOf = (day) => day.slice(0, 7);

export function today(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function shiftMonth(month, by) {
  const [y, m] = month.split('-').map(Number);
  const i = y * 12 + (m - 1) + by;
  return `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`;
}

export function lastDay(month) {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
}

/** Reads "40", "12.5", "12,50" and "1,560". Returns null if it is not an amount. */
export function parseAmount(text) {
  let s = String(text).replace(/[₪\s]/g, '').replace('−', '-');
  s = /^-?\d{1,3}(,\d{3})+(\.\d*)?$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  return agorot(Number(s)) / 100;
}

export function money(n) {
  const abs = Math.abs(agorot(n)) / 100;
  const digits = Number.isInteger(abs) ? 0 : 2;
  return (agorot(n) < 0 ? '−₪' : '₪') +
    abs.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** The limit that applied to a bucket in a given month. null means no limit. */
export function limitFor(limits, bucket, month) {
  const mine = limits.filter((l) => l.bucket === bucket);
  const once = mine.filter((l) => l.once && l.from === month).pop();
  if (once) return once.limit;
  const lasting = mine.filter((l) => !l.once).sort((a, b) => a.from.localeCompare(b.from));
  const current = lasting.filter((l) => l.from <= month).pop() || lasting[0];
  return current ? current.limit : null;
}

/** Lays changes that have not reached the Sheet yet over the last known state. */
export function applyOps(state, ops) {
  let { entries, limits } = state;
  for (const op of ops) {
    if (op.op === 'put') {
      entries = entries.some((e) => e.id === op.entry.id)
        ? entries.map((e) => (e.id === op.entry.id ? op.entry : e))
        : [...entries, op.entry];
    } else if (op.op === 'del') {
      entries = entries.filter((e) => e.id !== op.id);
    } else if (op.op === 'limit') {
      const { bucket, limit, from, once } = op;
      limits = limits.filter((l) => !(l.bucket === bucket && l.from === from && (l.once === once || !once)));
      limits = [...limits, { bucket, limit, from, once }];
    }
  }
  return { ...state, entries, limits };
}

/** One bucket in one month. `extra` is an optional entry that has not been logged, for previews. */
export function bucketMonth(state, bucket, month, extra) {
  let spent = 0;
  let received = 0;
  for (const e of extra ? [...state.entries, extra] : state.entries) {
    if (e.bucket !== bucket || monthOf(e.date) !== month) continue;
    if (e.type === 'Received') received += agorot(e.amount);
    else spent += agorot(e.amount);
  }
  const limit = limitFor(state.limits, bucket, month);
  const available = limit === null ? null : agorot(limit) + received;
  const left = available === null ? null : available - spent;
  return {
    bucket,
    limit,
    spent: spent / 100,
    received: received / 100,
    left: left === null ? null : left / 100,
    over: left !== null && left < 0,
    share: left === null || available <= 0 ? 0 : Math.min(1, Math.max(0, left / available)),
  };
}

/** What is left across every bucket that has a limit. Overspending in one lowers the total. */
export function monthLeft(state, month) {
  let left = 0;
  let available = 0;
  for (const name of state.buckets) {
    const b = bucketMonth(state, name, month);
    if (b.left === null) continue;
    left += agorot(b.left);
    available += agorot(b.limit) + agorot(b.received);
  }
  return { left: left / 100, available: available / 100, over: left < 0 };
}

export function monthTotals(state, month) {
  const t = { spent: 0, received: 0, lost: 0 };
  for (const e of state.entries) {
    if (monthOf(e.date) !== month) continue;
    t[e.type === 'Received' ? 'received' : e.type === 'Lost' ? 'lost' : 'spent'] += agorot(e.amount);
  }
  return { spent: t.spent / 100, received: t.received / 100, lost: t.lost / 100 };
}

/** Newest first. Entries from the same day keep the most recently added on top. */
export function entriesIn(state, month, bucket) {
  return state.entries
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => monthOf(e.date) === month && (bucket === undefined || e.bucket === bucket))
    .sort((a, b) => b.e.date.localeCompare(a.e.date) || b.i - a.i)
    .map(({ e }) => e);
}
