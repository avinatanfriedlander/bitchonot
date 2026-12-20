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
