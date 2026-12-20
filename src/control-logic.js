// לוח הבקרה: חישובים בלי מסך (הועבר מ-Index.html של האפליקציה של גוגל, אותה התנהגות).
// data = מה ש-getData בשער מחזיר: a (עמודות A–H), b (J–R), pending, requests, system, messages, hides, meetings.

const LETTER = { 'א': 1, 'ב': 2, 'ג': 3, 'ד': 4, 'ה': 5, 'ו': 6, 'ז': 7, 'ח': 8, 'ט': 9, 'י': 10, 'כ': 20, 'ל': 30 };
export function stageKey(s) {
  const m = /^([א-ת]{1,3})\s*-/.exec(s || '');
  if (!m) return 999;
  return m[1].split('').reduce((n, c) => n + (LETTER[c] || 0), 0);
}
export const cleanMgr = (s) => String(s || '').replace(/^[^-]{1,3}-\s*/, '').trim();

export function parseDate(v, today = new Date()) {
  v = String(v || '').trim();
  if (!v) return null;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(v);
  if (iso) return new Date(+iso[1], iso[2] - 1, +iso[3]);
  const p = v.split(/[./]/).map(Number);
  if (p.length < 2 || !p[0] || !p[1]) return null;
  let y = p[2] || today.getFullYear();
  if (y < 100) y += 2000;
  const d = new Date(y, p[1] - 1, p[0]);
  return isNaN(d) ? null : d;
}
const two = (n) => (n < 10 ? '0' : '') + n;
export const toInputDate = (d) => (d ? `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}` : '');
export function toSheetDate(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
  return m ? `${+m[3]}.${+m[2]}.${m[1].slice(2)}` : '';
}
export function since(iso, now = Date.now()) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d)) return '';
  const days = Math.floor((now - d) / 864e5);
  return days <= 0 ? 'היום' : days === 1 ? 'מאתמול' : `לפני ${days} ימים`;
}
// 2026-12-22T10:30:00 -> 22.12.2026, 10:30. ערך אחר מוצג כמו שהוא.
export function meetDate(v) {
  const s = String(v || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/.exec(s);
  if (!m) return s;
  return `${m[3]}.${m[2]}.${m[1]}` + (m[4] && `${m[4]}:${m[5]}` !== '00:00' ? `, ${m[4]}:${m[5]}` : '');
}

export function clients(data) {
  if (!data) return [];
  const out = [];
  data.a.forEach((r, i) => {
    const b = data.b[i] || [];
    const name = String(r[0] || '').trim(), stage = String(r[2] || '').trim();
    if (!name || !stage || stage.includes('לא רלוונטי')) return;
    const prio = String(r[5] || '').trim();
    out.push({
      row: i + 2, name, claude: String(r[1] || '').trim(), stage, deal: r[3] || '', notes: r[4] || '', prio, urgent: prio === 'דחוף',
      mgrRaw: r[6] || '', mgr: cleanMgr(r[6]), op: cleanMgr(r[7]), ruchami: b[0] || '', exec: parseDate(b[1]), execRaw: b[1] || '', expiry: b[2] || '',
      submitted: b[4] || '', bankClosed: b[5] || '', insurance: b[6] || '', claudeDocs: b[7] || '', mortgageExec: b[8] || '',
    });
  });
  return out;
}

export const lateKey = (c) => `late|${c.name}|${c.execRaw}`;
// "להוריד מהרשימה": לכל אדם בנפרד, ועד שהשלב של התיק משתנה.
export const clientKey = (c, viewAs) => `client|${viewAs}|${c.name}|${c.stage}`;

export function waitingParts(data, me, gone = {}, today = new Date()) {
  today = new Date(today); today.setHours(0, 0, 0, 0);
  const hidden = (k) => !!data && data.hides.includes(k);
  let cs = clients(data);
  const mine = data ? data.pending.filter((p) => p.owner === me && !gone[p.id]).sort((x, y) => String(x.createdAt).localeCompare(String(y.createdAt))) : [];
  const off = cs.filter((c) => hidden(clientKey(c, me)));
  cs = cs.filter((c) => !hidden(clientKey(c, me)));
  const urgent = cs.filter((c) => c.urgent && c.mgr === me);
  const halted = me === 'אבינתן' ? cs.filter((c) => c.claude.includes('⏸')) : [];
  const late = cs.filter((c) => c.exec && c.exec < today && c.mgr === me && !/^י\s*-|^יד/.test(c.stage) && !hidden(lateKey(c)));
  const meeting = me === 'אבינתן' ? cs.filter((c) => c.stage.indexOf('יא') === 0) : [];
  return { mine, urgent, halted, late, meeting, off, total: mine.length + urgent.length + halted.length + late.length };
}

export function pcState(system, now = new Date()) {
  const hb = (system || []).find((r) => r.id === 'heartbeat');
  const at = hb && hb.lastRun ? new Date(hb.lastRun) : null;
  if (!at || isNaN(at)) return { cls: '', text: 'המחשב הנייח עוד לא מחובר ללוח' };
  const min = (now - at) / 6e4;
  return min <= 10 ? { cls: 'ok', text: 'המחשב הנייח פועל' }
    : { cls: 'bad', text: 'המחשב הנייח לא מגיב מאז ' + at.toLocaleString('he-IL', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'numeric' }) };
}
