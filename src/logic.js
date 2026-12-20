// לוגיקה טהורה של לוח הבטחונות: בלי DOM ובלי רשת, כדי שאפשר לבדוק אותה ב-Node.

export function progress(items) {
  const active = (items || []).filter((i) => !i.removed);
  const total = active.length;
  const done = active.filter((i) => i.done).length;
  if (total === 0) return { done: 0, total: 0, percent: null, complete: false };
  return { done, total, percent: Math.round((done / total) * 100), complete: done === total };
}

export function buildChecklist(templateRows) {
  return [...(templateRows || [])]
    .sort((a, b) => a.position - b.position)
    .map((r) => ({ title: r.title, optional: !!r.optional, manual: false, removed: false, done: false, position: r.position }));
}

export function sortClients(clients, progressById) {
  const key = (c) => progressById[c.id] || { percent: null, complete: false };
  return [...clients].sort((a, b) => {
    const pa = key(a), pb = key(b);
    if (pa.complete !== pb.complete) return pa.complete ? 1 : -1;
    const va = pa.percent ?? 0, vb = pb.percent ?? 0;
    if (va !== vb) return va - vb;
    return String(a.name).localeCompare(String(b.name), 'he');
  });
}

export function matchesSearch(client, query) {
  const q = String(query || '').trim();
  if (!q) return true;
  return [client.name, client.lawyer].some((v) => String(v || '').includes(q));
}

export function defaultReminderText(itemTitle, clientName) {
  return `תזכורת: ${itemTitle} – ${clientName}`;
}

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;

export function toCsv(clients, itemsByClient) {
  const header = ['שם לקוח', 'סוג עסקה', 'בנק', 'עורך דין', 'אחוז', 'מסמכים חסרים'];
  const rows = clients.map((c) => {
    const items = itemsByClient[c.id] || [];
    const p = progress(items);
    const missing = items.filter((i) => !i.removed && !i.done).map((i) => i.title).join('; ');
    return [c.name, c.deal_type, c.bank, c.lawyer, p.percent === null ? '' : `${p.percent}%`, missing];
  });
  return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n');
}

const whoFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jerusalem', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
});

export function formatWho(name, isoDate) {
  const parts = Object.fromEntries(whoFmt.formatToParts(new Date(isoDate)).map((p) => [p.type, p.value]));
  return `${name} · ${parts.day}.${parts.month} ${parts.hour}:${parts.minute}`;
}

// ===== תאריכים בשעון ישראל =====
const ilParts = (d) => Object.fromEntries(
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false })
    .formatToParts(d).map((p) => [p.type, p.value]),
);
const dayKey = (d) => { const p = ilParts(d); return `${p.year}-${p.month}-${p.day}`; };
const dayNumber = (d) => { const p = ilParts(d); return Date.UTC(+p.year, +p.month - 1, +p.day) / 86400000; };
const WEEKDAYS = { Sun: 'ראשון', Mon: 'שני', Tue: 'שלישי', Wed: 'רביעי', Thu: 'חמישי', Fri: 'שישי', Sat: 'שבת' };

export const RECIPIENTS = { avinatan: 'אבינתן', rafael: 'רפאל' };

export function isTodayIL(iso, now = new Date()) {
  return dayKey(new Date(iso)) === dayKey(now);
}

export function whenLabel(iso, now = new Date()) {
  const d = new Date(iso), p = ilParts(d);
  const diff = dayNumber(d) - dayNumber(now);
  const day = diff === 0 ? 'היום' : diff === 1 ? 'מחר' : diff > 1 && diff < 7 ? WEEKDAYS[p.weekday] : `${p.day}.${p.month}`;
  return `${day} ${p.hour}:${p.minute}`;
}

export function reminderLabel(r, now = new Date()) {
  const who = RECIPIENTS[r.recipient] || r.recipient;
  if (r.status === 'sent') return `נשלחה ל${who}`;
  if (r.status === 'failed') return 'לא נשלחה – בדקו';
  return `תזכורת ל${who} · ${whenLabel(r.send_at, now)}`;
}

export function statsFor(clients, items, reminders, now = new Date()) {
  const active = clients.filter((c) => !c.archived);
  const byClient = {};
  for (const i of items) (byClient[i.client_id] ||= []).push(i);
  const nearDone = active.filter((c) => { const p = progress(byClient[c.id]); return !p.complete && p.percent !== null && p.percent >= 80; }).length;
  const remindersToday = reminders.filter((r) => (r.status === 'pending' || r.status === 'queued') && isTodayIL(r.send_at, now)).length;
  return { active: active.length, nearDone, remindersToday };
}

export function firstName(name) { return String(name || '').trim().split(/\s+/)[0] || ''; }
export function initials(name) { return String(name || '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join(''); }

// טעינה בעמודים: השרת מחזיר עד 1000 שורות בכל פעם
export async function fetchAllPages(fetchPage, size = 1000) {
  const all = [];
  for (let from = 0; ; from += size) {
    const page = await fetchPage(from, from + size - 1);
    all.push(...page);
    if (page.length < size) return all;
  }
}
