// לוח הבקרה בתוך אתר הבטחונות: "משימות", "הלקוחות", "מצב המערכת".
// הועבר מ-Index.html של האפליקציה של גוגל, אותה התנהגות. הנתונים בגיליון "תיקי לקוחות", דרך השער (call).
// מחלקות עם k- ומזהים עם k, כדי לא להתנגש בעיצוב ובאירועים של לוח הבטחונות.
import * as K from './control-logic.js';
import { hasWords } from './logic.js';

const STATUSES = ['', '⛔ לא לגעת', '🆕 לקוח חדש – להקים', '📥 איסוף מסמכים', '🔍 לעבור על המסמכים', '✉️ להכין מכתב מסכם', '🏦 הוגש לבנקים – תיוק בלבד', '📞 להוריד הקלטות ולסכם', '⏸️ ממתין להנחיה מאבינתן', '✅ הסתיים'];
const ACTIONS = [
  ['חידוש ניירת', 'רשימת מסמכים עדכניים להיום, לקבוצת "ללא הלקוח"'],
  ['רשימת מסמכים לבנק', 'טיוטת מייל לבנק עם מסמכי הלקוח'],
  ['מייל ביטחונות', 'טיוטת מייל ביטחונות לפי הבנק'],
  ['ביטחונות לקבלן', 'כל רצף פתיחת התיק של לאומי'],
  ['סיכום משכנתא מאושרת', 'תמהיל מאושר מסמארט ולוח פעימות. כתוב בהערה: כסף אמצעי או כסף אחרון'],
  ['הורדת הקלטות וסיכום', 'הורדת שיחות, תמלול וסיכום שיחת היכרות'],
  ['לעבור על המסמכים', 'בדיקת כל המסמכים לפי הצ\'קליסט'],
  ['מכתב מסכם', 'מכתב מסכם לבנק, כשכל המסמכים הגיעו'],
  ['בקשה אחרת', 'כתוב בהערה מה לעשות'],
];
const TASKS = ['סבב הוואטסאפ (כל 5 דקות)', 'תיוק מוואטסאפ (כל שעה)', 'תיוק ממייל המשרד (כל שעה)', 'תזכורות זום (כל שעה)', 'סיכומי פגישות זום (כל שעה)', 'חשבוניות (כל יום ב-20:00)', 'שיחות עם מתעניינים (כל לילה ב-02:00)', 'לוחות תשלומים מקבלן (יום ראשון בבוקר)', 'בדיקת חתימות (פעם ביום)'];

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const store = { get: (k) => { try { return localStorage.getItem('lb-' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('lb-' + k, v); } catch {} } };
const $ = (id) => document.getElementById(id);
// טיוטות של תשובות: נשמרות עד לשליחה, גם כשהמסך מתרענן (PRD R71). רק במכשיר הזה, ונמחקות כשסוגרים את הלשונית.
const drafts = (() => { try { return JSON.parse(sessionStorage.getItem('lb-drafts')) || {}; } catch { return {}; } })();
function setDraft(id, v) { if (v) drafts[id] = v; else delete drafts[id]; try { sessionStorage.setItem('lb-drafts', JSON.stringify(drafts)); } catch {} }
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };

const S = { me: '', viewAs: '', tab: 'waiting', q: '', mgr: 'הכל', station: '', urgent: false, late: false, noOwner: false, data: null, err: '', openRow: null, gone: {}, loading: false, tk: '', tkc: '', noteOpen: {}, grp: {}, shot: null, meetOpen: false, move: '', day: '', open: '', all: false, stale: false, task: false };
let root = null, opts = null, dlg = null, timer = null;

const clients = () => K.clients(S.data);
const syncBoard = () => { if (S.data && opts?.card) { const names = clients().map((c) => c.name); S.data.boardDue = opts.card.boardDues(names); S.data.alias = { ...likeNames(names), ...opts.card.aliases(names) }; } };
// שמות של משימות, פגישות והודעות שלא כתובים כמו בגיליון (R87). מחושב רק כשהנתונים השתנו.
let like = { data: null, map: {} };
function likeNames(names) {
  if (like.data !== S.data) {
    const used = new Set([...S.data.pending, ...(S.data.meetings || []), ...S.data.messages].map((x) => String(x.client || '').trim()));
    like = { data: S.data, map: Object.fromEntries([...used].map((n) => [n, K.matchName(n, names)]).filter(([, v]) => v)) };
  }
  return like.map;
}
const parts = () => K.waitingParts(S.data, S.viewAs, S.gone, today());
const hidden = (key) => !!S.data && S.data.hides.includes(key);
const clientKey = (c) => K.clientKey(c, S.viewAs);
const byRow = (row) => clients().find((x) => x.row === row);

function toast(t, error) { opts.toast(t, error); }
function copy(text) {
  const fallback = () => {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch {}
    ta.remove(); toast(ok ? 'הועתק' : 'ההעתקה לא הצליחה. סמן את הטקסט והעתק ידנית', !ok);
  };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => toast('הועתק'), fallback); else fallback();
}
async function run(fn, args, ok, fail) {
  try { const d = await opts.call(fn, args); if (ok) ok(d); }
  catch (e) { if (fail) fail(e); toast(e?.message || 'משהו השתבש. נסה שוב.', true); }
}

// ===== נתונים =====
export async function load() {
  if (S.loading || !opts) return;
  S.loading = true;
  try {
    const d = await opts.call('getData', []);
    S.data = K.normalize(d); S.err = ''; S.me = d.me;
    if (!S.viewAs) S.viewAs = store.get('view') || d.me;
    for (const id of Object.keys(S.gone)) if (!d.pending.some((p) => p.id === id)) delete S.gone[id];
  } catch (e) {
    S.err = 'לוח הבקרה לא זמין כרגע. ' + (e?.message || '') + ' נסה לרענן בעוד דקה. לוח הבטחונות ממשיך לעבוד כרגיל.';
  } finally { S.loading = false; }
  render();
}
const insList = () => opts?.insWaiting?.(S.viewAs || S.me) || [];
const bankList = () => opts?.card?.waiting(S.viewAs || S.me) || [];
const signList = () => opts?.card?.signings() || [];
const boardRows = () => [
  ...signList().map((f) => ({ key: 's:' + f.id, red: true, name: f.sheet_name, text: `חתימת חוזה ב-${K.toSheetDate(f.contract_date)}`, html: () => opts.card.signingCard(f) })),
  ...insList().map((x) => ({ key: 'i:' + x.item.id, red: x.item.ins_status === 'needs_id' || x.item.ins_status === 'ready', name: x.client.name, text: x.item.title, html: () => insCard(x) })),
  ...bankList().map((x) => ({ key: 'b:' + x.row.id, red: x.row.status !== 'requested', name: x.file.sheet_name, text: `הגשה ל${x.row.bank}`, html: () => opts.card.waitingCard(x) })),
];
const dayList = () => K.dayRows(S.data, S.viewAs, S.gone, boardRows());
export const waitingCount = () => (syncBoard(), S.data ? dayList().filter((r) => r.group !== 'stale').length : insList().length + bankList().length + signList().length);
// שורות ביטוח וחתימה ירוקה מלוח הבטחונות: אדום = מחכה לפעולה שלך, כתום = ביקשת וקלוד עוד לא טיפל
function insCard({ item, client, kind }) {
  const red = item.ins_status === 'needs_id' || item.ins_status === 'ready';
  const note = item.ins_note ? ' · ' + item.ins_note : '';
  const what = kind === 'sign'
    ? (red ? `טיוטה מוכנה בחתימה ירוקה – לשלוח ללקוחות${note}, ואז ללחוץ "שלחתי ללקוחות"` : 'ביקשת חתימה ירוקה. כתוב לקלוד במחשב שלך: חתימות')
    : (red ? `צריך להקליד ת״ז${note}` : 'ביקשת ליד. כתוב לקלוד במחשב שלך: ביטוחים');
  return `<div class="k-card"><div class="k-row"><button class="k-name k-link" type="button" data-kins="${esc(client.id)}">${esc(K.nameOf(S.data, client.name))}</button>` +
    `<span class="k-tag ${red ? 'late' : ''}">${esc(item.title)}</span><span class="k-tag">${esc(K.since(item.ins_at))}</span></div>` +
    `<p class="k-text">${esc(what)}</p></div>`;
}

// ===== תצוגות =====
const stationTag = (c) => { const s = K.stationOf(c.stage); return s === K.NOWHERE ? c.stage : s.name; };
// בחירת אחראי במקום, נשמרת מיד בגיליון. "ממתינים" ו"משימות כלליות" נשארים כמו שהם בגיליון.
const ownCls = (c) => `k-own ${K.hasOwner(c) ? K.ownerClass(c.mgr) : 'none'}`.trim();
function ownerSelect(c, id = '') {
  const cur = String(c.mgrRaw).trim(), all = [...new Set(['', ...(S.data?.lists?.G || distinct('G')), cur].map((x) => String(x || '').trim()))];
  return `<select class="${ownCls(c)}" title="לחיצה לשינוי האחראי"${id ? ` id="${id}"` : ''} data-kown="${c.row}" aria-label="אחראי על ${esc(c.name)}">${all.map((v) => `<option value="${esc(v)}" ${v === cur ? 'selected' : ''}>${v ? esc(K.cleanMgr(v) || v) : 'בלי אחראי'}</option>`).join('')}</select>`;
}
function saveOwner(el) {
  const c = byRow(+el.dataset.kown); if (!c) return;
  const v = el.value, was = String(c.mgrRaw).trim(); el.disabled = true; el.blur();
  run('saveClient', [c.row, c.name, { G: v }], () => {
    setLocal(c.row, 'G', v); el.disabled = false;
    if (S.openRow === c.row) { if ($('kfG')) $('kfG').innerHTML = optionsFor('G', v, distinct('G')); if ($('kownTop')) $('kownTop').className = ownCls(byRow(c.row)); }
    toast(v ? `${c.name}: האחראי עכשיו ${K.cleanMgr(v) || v}` : `${c.name}: בלי אחראי`); render(); load();
  }, () => { el.disabled = false; el.value = was; });
}
// שורה נמוכה ברשימת "הלקוחות". השלב כבר כתוב בכותרת הקבוצה.
function clientRow(c) {
  const note = String(c.notes || '').replace(/\s+/g, ' ').trim(), own = K.hasOwner(c);
  return `<div class="k-li" data-krow="${c.row}" tabindex="0" role="button"><b>${esc(c.name)}</b>${own ? ownerSelect(c) : ''}${c.urgent ? '<span class="k-tag hot">דחוף</span>' : ''}${K.isLate(c, today()) ? '<span class="k-tag late">תאריך ביצוע עבר</span>' : ''}${opts.card?.tag(c) || ''}${K.isContractorLoan(c) ? '<span class="k-tag">הלוואת קבלן</span>' : ''}` +
    `<span class="k-li-note">${esc(note)}</span>${own ? '' : ownerSelect(c)}</div>`;
}
// הרשימה לפי שלבים: סגורה כשיש הרבה, ונפתחת לבד כשמחפשים או כשנשארו מעט
function groups(list, auto) {
  return [...K.STATIONS, K.SHELF, K.NOWHERE].map((s) => {
    const own = list.filter((c) => K.stationOf(c.stage) === s); if (!own.length) return '';
    const hot = own.filter((c) => c.urgent).length;
    return `<details class="k-sec k-grp"${S.grp[s.id] ?? auto ? ' open' : ''}><summary data-kgrp="${s.id}"><b>${esc(s.name)}</b><span class="k-n">${own.length}</span>${hot ? `<span class="k-tag hot">${hot === 1 ? 'אחד דחוף' : `${hot} דחופים`}</span>` : ''}</summary><div class="k-lis">${own.map(clientRow).join('')}</div></details>`;
  }).join('');
}
// ===== "היום שלי" (R72): שורה נמוכה לכל דבר, והפרטים נפתחים בלחיצה =====
function lateBox(c) {
  return `<div class="k-late-edit"><b>תאריך ביצוע: ${esc(c.dueRaw)}</b>` + (c.boardId ? `<button class="k-btn pur" type="button" data-kins="${esc(c.boardId)}">שנה תאריך בבטחונות</button>` : K.canEditExec(S.data) ? `<input type="date" id="kld-${c.row}" value="${K.toInputDate(c.due)}" aria-label="תאריך ביצוע חדש">` +
    `<button class="k-btn pur" type="button" data-klatesave="${c.row}">עדכן תאריך</button>` : '<span class="k-sub" style="margin:0">את התאריך משנים כרגע רק בגיליון.</span>') +
    `<button class="k-btn alt" type="button" data-klatehide="${c.row}">ראיתי, להסתיר</button></div>`;
}
function clientDetail(c) {
  return `<div class="k-row"><span class="k-tag st">${esc(stationTag(c))}</span>${K.hasOwner(c) ? `<span class="k-tag ${K.ownerClass(c.mgr)}">${esc(c.mgr)}</span>` : '<span class="k-tag warn">בלי אחראי – מופיע אצל שניכם</span>'}${opts.card?.tag(c) || ''}</div>` +
    `<p class="k-text">${esc(c.claude.includes('⏸') ? c.claudeDocs || c.notes : c.notes) || 'אין הערות בגיליון.'}</p>` + (K.isLate(c, today()) && !hidden(K.lateKey(c)) ? lateBox(c) : '') +
    `<div class="k-row d-acts"><button class="k-btn pur" type="button" data-krow="${c.row}">פתח את התיק</button><button class="k-btn alt" type="button" data-khide="${c.row}">להוריד מהרשימה</button></div>`;
}
const rowDetail = (r) => (r.p ? pendingDetail(r.p, r) : r.c ? clientDetail(r.c) : r.html());
function dayRow(r) {
  const open = S.open === r.key, k = esc(r.key), id = 'd-' + k;
  const act = r.kind === 'task' ? `<button class="k-btn d-do" type="button" data-kdone="${esc(r.p.id)}" aria-label="ביצעתי: ${esc(r.name)}">ביצעתי</button>`
    : `<button class="k-btn d-do alt" type="button" data-kopen="${k}" tabindex="-1" aria-hidden="true">${r.kind === 'question' ? 'לענות' : r.kind === 'approval' ? 'לאשר' : 'לפתוח'}</button>`;
  return `<div class="d-item${open ? ' open' : ''}"><div class="d-row"><button class="d-main" type="button" data-kopen="${k}" aria-expanded="${open}"${open ? ` aria-controls="${id}"` : ''}>` +
    `<span class="d-when${r.late ? ' late' : ''}${r.hot ? ' hot' : ''}">${esc(r.label || (r.at ? K.since(r.at) : ''))}</span><b class="d-name">${esc(r.name)}</b><span class="d-text">${esc(r.text)}</span></button>${act}<i class="d-chev" aria-hidden="true"></i></div>` +
    (open ? `<div class="d-more" id="${id}">${rowDetail(r)}</div>` : '') + '</div>';
}
function noteBox(p) {
  if (!(S.noteOpen[p.id] ?? drafts[p.id])) return '';
  return `<textarea id="kans-${esc(p.id)}" placeholder="כתוב לקלוד מה אתה רוצה. למשל: עשיתי חלקית, תזכיר לי ביום ראשון" style="margin-top:8px">${esc(drafts[p.id])}</textarea>` +
    `<div class="k-row" style="margin-top:6px"><button class="k-btn" type="button" data-kans="${esc(p.id)}">שלח התייחסות</button></div>`;
}
function pendingDetail(p, r) {
  const opts2 = String(p.options || '').split('|').map((o) => o.trim()).filter(Boolean), id = esc(p.id);
  const kind = p.kind === 'approval' ? 'אישור לשליחה או מחיקה' : p.kind === 'task' ? 'משימה שלך' : 'שאלה מקלוד';
  const no = `<button class="k-btn alt" type="button" data-kdone="${id}">לא רלוונטי</button>`, note = `<button class="k-btn alt" type="button" data-knote="${id}">לכתוב לקלוד</button>`;
  let act;
  if (p.kind === 'approval') act = `<p class="k-info">כדי לאשר: העתק את הנוסח, הדבק אותו בצ'אט של Claude ושלח. הלחיצות כאן לא מאשרות כלום. כשהאישור יבוצע, הפריט יירד לבד.</p><div class="k-row d-acts"><button class="k-btn pur" type="button" data-kcopy="${id}">העתק נוסח אישור</button>${note}${no}</div>` + noteBox(p);
  else if (p.kind === 'task') act = `<div class="k-row d-acts">${note}${no}</div>` + noteBox(p);
  else act = (opts2.length ? '<div class="k-row">' + opts2.map((o) => `<button class="k-btn alt" type="button" data-kans="${id}" data-kval="${esc(o)}">${esc(o)}</button>`).join('') + '</div>' : '') +
    `<textarea id="kans-${id}" aria-label="תשובה לקלוד" placeholder="${opts2.length ? 'או כתוב תשובה חופשית' : 'כתוב תשובה לקלוד'}" style="margin-top:8px">${esc(drafts[p.id])}</textarea><div class="k-row d-acts"><button class="k-btn" type="button" data-kans="${id}">שלח תשובה</button>${no}</div>`;
  const set = r.due?.type === 'set';
  return `<p class="k-text">${esc(p.text)}</p>${act}<div class="k-row d-due"><label for="kdue-${id}">מועד:</label><input type="date" id="kdue-${id}" value="${K.toInputDate(r.due?.at)}"><button class="k-btn alt" type="button" data-kdue="${id}">קבע מועד</button>` +
    (set ? `<button class="k-btn quiet" type="button" data-kdueoff="${id}">בטל את המועד שקבעתי</button>` : '') + `<span class="k-sub">${kind} · נכתב ${esc(K.since(p.createdAt))}</span></div>`;
}
const errBox = () => (S.err ? `<div class="k-err">${esc(S.err)}</div>` : '');

function reqLine(r, withClient) {
  return `<div class="k-req"><b>${esc(r.action)}</b>${withClient ? ' · ' + esc(r.client) : ''} · ${esc(r.by)} · ${esc(K.since(r.at))} · <span class="k-tag ${r.status === 'נכשל' ? 'late' : ''}">${esc(r.status)}</span>${r.file ? ' · צילום מסך מצורף' : ''}${r.note ? ' · ' + esc(r.note) : ''}</div>`;
}
function taskBox() {
  const names = clients().map((c) => c.name);
  const mine = S.data ? S.data.requests.filter((r) => r.by === S.me).sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 5) : [];
  return '<div class="k-card k-task"><h2>משימה לקלוד</h2>' +
    `<textarea id="ktk" placeholder="מה לעשות? למשל: תשלח לקבוצה של משפחת שמש שחסר תלוש של נובמבר">${esc(S.tk)}</textarea>` +
    `<div class="k-row" style="margin-top:8px"><input id="ktkc" list="ktkl" placeholder="לקוח (לא חובה)" value="${esc(S.tkc)}" aria-label="לקוח">` +
    `<datalist id="ktkl">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>` +
    '<label class="k-btn alt" for="ktkf">צרף צילום מסך</label><input type="file" id="ktkf" accept="image/*" hidden>' +
    '<button class="k-btn" id="ktkSend" type="button">שלח לקלוד</button></div>' +
    (S.shot ? `<div class="k-shot"><img src="${S.shot.data}" alt="הצילום שצירפת"><span style="flex:1">הצילום יישלח יחד עם המשימה</span><button class="k-btn alt" id="kshotDel" type="button">להסיר</button></div>` : '') +
    '<p class="k-note">קלוד מבצע בסבב הבא של המחשב הנייח (עד 5 דקות). שליחה ללקוח או לבנק תחכה לאישור שלך בצ\'אט של Claude. אפשר גם להדביק צילום מסך ישר לתיבה.</p>' +
    (mine.length ? '<details style="margin-top:8px"><summary>המשימות האחרונות ששלחת</summary>' + mine.map((r) => reqLine({ ...r, action: r.action === 'משימה כללית' || r.action === 'בקשה אחרת' ? r.extra : r.action }, true)).join('') + '</details>' : '') +
    '</div>';
}
function head() {
  const pc = K.pcState(S.data?.system);
  const day = S.tab === 'waiting';
  return `<div class="k-head${day ? ' d-head' : ''}">${day ? '<h1 class="d-title">היום שלי</h1>' : ''}<div class="k-me" role="group" aria-label="של מי להציג">` +
    ['אבינתן', 'רפאל'].map((n) => `<button type="button" data-kme="${n}" aria-pressed="${S.viewAs === n}">${n}</button>`).join('') +
    `</div>${day ? `<button class="k-btn alt d-new" type="button" id="ktkOpen" aria-expanded="${!!(S.task || S.tk || S.shot)}">משימה לקלוד</button>` : ''}<button class="k-dot ${pc.cls}" id="kpc" type="button" title="מצב המחשב הנייח"><i></i><span>${pc.cls === 'ok' ? 'המחשב פועל' : pc.cls === 'bad' ? 'המחשב לא מגיב' : 'לא מחובר'}</span></button></div>`;
}
const FIRST = 10; // כמה שורות "בלי מועד" מוצגות לפני "הצג עוד"
function viewWaiting() {
  const rows = S.data ? dayList() : [], live = rows.filter((r) => r.group !== 'stale'), stale = rows.filter((r) => r.group === 'stale');
  const w = parts(), of = (g) => live.filter((r) => r.group === g), qs = live.filter((r) => r.kind === 'question');
  const chip = (k, name, n) => `<button class="d-chip ${k}" type="button" data-kday="${k}" aria-pressed="${S.day === k}">${name}<b>${n}</b></button>`;
  const show = S.day === 'question' ? qs : live;
  const group = ([k, name]) => {
    if (['today', 'week', 'none'].includes(S.day) && S.day !== k) return '';
    const list = show.filter((r) => r.group === k);
    if (!list.length) return k === 'today' && S.day !== 'question' || S.day === k ? `<section class="d-grp ${k}"><h2>${name}</h2><div class="k-empty">${S.data ? 'אין כאן כלום כרגע.' : S.err ? 'אי אפשר לטעון כרגע.' : 'טוען…'}</div></section>` : '';
    const cut = k === 'none' && !S.all && !S.day ? list.slice(0, FIRST) : list, rest = list.length - cut.length;
    return `<section class="d-grp ${k}"><h2>${name}</h2>${cut.map(dayRow).join('')}${rest ? `<button class="k-btn alt d-all" type="button" data-kall>הצג עוד ${rest}</button>` : ''}</section>`;
  };
  return errBox() + (S.task || S.tk || S.shot ? taskBox() : '') +
    `<div class="d-chips" role="group" aria-label="סינון המשימות">${chip('today', 'להיום', of('today').length)}${chip('week', 'השבוע', of('week').length)}${chip('question', 'שאלות מקלוד', qs.length)}${chip('none', 'בלי מועד', of('none').length)}</div>` +
    K.DAY_GROUPS.map(group).join('') +
    (stale.length && !S.day ? `<details class="k-sec d-stale"${S.stale ? ' open' : ''} id="kstale"><summary><b>אולי כבר לא רלוונטי (${stale.length})</b></summary><div class="k-sec-body"><p class="k-sub">הפגישה או היום שכתובים כאן כבר עברו. שום דבר לא נמחק לבד. עדיין צריך? פתח וקבע מועד.</p>${stale.map(dayRow).join('')}</div></details>` : '') +
    (S.viewAs === 'אבינתן' && w.meeting.length ? `<details class="k-sec"${S.meetOpen ? ' open' : ''} id="kmeetBox"><summary><b>ממתינים לפגישה איתך (${w.meeting.length})</b></summary><div class="k-lis">${w.meeting.map(clientRow).join('')}</div></details>` : '') +
    (w.off.length ? `<details class="k-sec"><summary><b>הורדו מהרשימה (${w.off.length})</b><span>חוזרים לבד כשהשלב בתיק משתנה</span></summary><div class="k-sec-body">` +
      w.off.map((c) => `<div class="k-row k-req"><span class="k-name" style="font-size:16px">${esc(c.name)}</span><span class="k-tag">${esc(c.stage)}</span><button class="k-hide" type="button" data-kunhide="${c.row}">להחזיר לרשימה</button></div>`).join('') + '</div></details>' : '');
}
function viewClients() {
  const all = clients();
  if (!all.length) return S.err ? errBox() : '<p class="k-sub">טוען את תיקי הלקוחות מהגיליון…</p>';
  const count = {}; all.forEach((c) => { const { id } = K.stationOf(c.stage); count[id] = (count[id] || 0) + 1; });
  const mgrs = [...new Set([...K.OWNERS, ...all.filter(K.hasOwner).map((c) => c.mgr)])];
  const q = S.q.trim(), t = today(), sel = K.stationById(S.station);
  const list = all.filter((c) => hasWords(q, c.name, c.notes) && (S.mgr === 'הכל' || c.mgr === S.mgr) && (!sel || K.stationOf(c.stage) === sel)
    && (!S.urgent || c.urgent) && (!S.late || K.isLate(c, t)) && (!S.noOwner || !K.hasOwner(c))).sort(K.byStation);
  const kpi = (k, n, label, hot) => `<button class="k-kpi${hot ? ' hot' : ''}" type="button" data-kflag="${k}" aria-pressed="${k ? S[k] : !filtered()}"><b>${n}</b>${label}</button>`;
  const line = [...K.STATIONS, K.SHELF, K.NOWHERE].filter((s) => count[s.id]), max = Math.max(...line.map((s) => count[s.id]));
  const station = (s) => `<button class="k-stage" type="button" data-kstation="${s.id}" aria-pressed="${sel === s}"><span>${esc(s.name)}</span><i style="width:${Math.max(4, count[s.id] / max * 100)}%"></i><b>${count[s.id]}</b></button>`;
  const chosen = [sel?.name, S.urgent && 'דחופים', S.late && 'תאריך ביצוע עבר', S.noOwner && 'בלי אחראי'].filter(Boolean).map((x) => ` · ${esc(x)}`).join('');
  return `<div class="k-kpis">${kpi('', all.length, 'תיקים פעילים')}${kpi('urgent', all.filter((c) => c.urgent).length, 'דחופים', true)}${kpi('late', all.filter((c) => K.isLate(c, t)).length, 'תאריך ביצוע עבר')}${kpi('noOwner', all.filter((c) => !K.hasOwner(c)).length, 'בלי אחראי')}</div>` +
    errBox() + '<h2>איפה התיקים עומדים <small>לחיצה על שלב מציגה מי נמצא בו</small></h2>' +
    `<div class="k-stages" role="group" aria-label="כמה תיקים בכל שלב">${line.map(station).join('')}</div>` +
    (sel ? `<p class="k-info"><b>${esc(sel.name)}:</b> ${esc(sel.what)}${sel.next ? `<br><b>עוברים הלאה כש:</b> ${esc(sel.next)}.` : ''}</p>` : '') +
    `<div class="k-filters"><input id="kq" type="search" placeholder="חיפוש לפי שם או הערה" value="${esc(S.q)}" aria-label="חיפוש">` +
    `<div class="own-seg" role="group" aria-label="סינון לפי אחראי">${['הכל', ...mgrs].map((m) => `<button type="button" class="${K.ownerClass(m)}" data-kmgr="${esc(m)}" aria-pressed="${S.mgr === m}">${m === 'הכל' ? 'הכול' : `${esc(m)} <small>${all.filter((c) => c.mgr === m).length}</small>`}</button>`).join('')}</div>` +
    (filtered() ? '<button class="k-btn alt" id="kclr" type="button">הצג את כולם</button>' : '') + '</div>' +
    `<p class="k-sub">${list.length === 1 ? 'תיק אחד' : `${list.length} תיקים`}${chosen}</p>` +
    (groups(list, !!(q || sel) || list.length <= 20) || '<div class="k-empty">אין כאן תיקים כרגע.</div>');
}
const filtered = () => !!(S.station || S.q || S.mgr !== 'הכל' || S.urgent || S.late || S.noOwner);
const clearFilters = () => Object.assign(S, { grp: {}, station: '', q: '', mgr: 'הכל', urgent: false, late: false, noOwner: false });
// העברת לקוח לשלב אחר מתוך "מצב המערכת" (R57)
function moveBox() {
  const list = clients().sort((x, y) => x.name.localeCompare(y.name, 'he'));
  if (!list.length) return '';
  return `<div class="k-card k-task"><h2>העבר שלב ללקוח</h2><div class="k-row"><select id="kmv" aria-label="איזה לקוח להעביר"><option value="">בחר לקוח</option>${list.map((c) => `<option value="${esc(c.name)}" ${S.move === c.name ? 'selected' : ''}>${esc(c.name)} – ${esc(stationTag(c))}</option>`).join('')}</select>` +
    '<button class="k-btn" id="kmvGo" type="button">העבר שלב</button></div><p class="k-note">נפתח חלון שבו בוחרים לאיזה שלב להעביר, קדימה או אחורה. השלב נשמר גם בגיליון.</p></div>';
}
function viewSystem() {
  const pc = K.pcState(S.data?.system), byName = {};
  (S.data?.system || []).forEach((t) => { if (t.id !== 'heartbeat') byName[t.name] = t; });
  const reqs = S.data ? S.data.requests.slice().sort((x, y) => String(y.at).localeCompare(String(x.at))).slice(0, 30) : [];
  return `<p class="k-hello">${esc(S.data ? pc.text : 'טוען…')}</p><p class="k-sub">כל העבודה האוטומטית רצה על המחשב הנייח במשרד. כשהוא כבוי, הכול נעצר.</p>` + errBox() + moveBox() +
    '<p class="k-info">כל משימה מדווחת לכאן בסוף כל ריצה. "אין דיווח" אומר שהיא עוד לא רצה מאז החיבור.</p>' +
    '<h2>המשימות האוטומטיות</h2>' + TASKS.map((n) => {
      const t = byName[n]; const ok = t && String(t.ok).toUpperCase() !== 'FALSE';
      return `<div class="k-card"><div class="k-row"><span class="k-name" style="font-size:16px">${esc(n)}</span>${t ? `<span class="k-tag ${ok ? '' : 'late'}">${ok ? 'רצה' : 'נכשלה'} ${esc(K.since(t.lastRun))}</span>` : '<span class="k-tag">אין דיווח</span>'}</div>${t && t.note ? `<p class="k-note">${esc(t.note)}</p>` : ''}</div>`;
    }).join('') +
    '<h2>בקשות שנשלחו מהלוח</h2>' + (reqs.length ? reqs.map((r) => reqLine(r, true)).join('') : '<div class="k-empty">עוד לא נשלחו בקשות.</div>');
}

function optionsFor(col, current, fallback) {
  const L = S.data?.lists?.[col] || fallback || [];
  const all = L.slice(); if (!all.includes('')) all.unshift('');
  if (current && !all.includes(current)) all.push(current);
  return all.map((s) => `<option value="${esc(s)}" ${s === current ? 'selected' : ''}>${s ? esc(s) : '(ריק)'}</option>`).join('');
}
function distinct(col) {
  const i = { C: 2, F: 5, G: 6 }[col];
  return S.data ? [...new Set(S.data.a.map((r) => String(r[i] || '').trim()).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'he')) : [];
}
function meetingCard(m) {
  const sum = String(m.summary || '').trim(), file = String(m.file || '').trim(), LIM = 400;
  const body = !sum ? '<p class="k-note">אין עדיין עיקרי סיכום.</p>'
    : sum.length <= LIM ? `<p class="k-sum">${esc(sum)}</p>`
      : `<p class="k-sum">${esc(sum.slice(0, LIM).replace(/\s+\S*$/, ''))}…</p><details><summary>הסיכום המלא</summary><p class="k-sum">${esc(sum)}</p></details>`;
  const link = !file ? '' : /^https?:\/\/[^\s"'<>]+$/i.test(file)
    ? `<a href="${esc(file)}" target="_blank" rel="noopener noreferrer">פתח את קובץ הסיכום</a>`
    : `<p class="k-file">קובץ הסיכום: ${esc(file)}</p>`;
  return `<div class="k-card k-mtg"><div class="k-row">${m.date ? `<span class="k-tag">${esc(K.meetDate(m.date))}</span>` : ''}${m.type ? `<span class="k-tag">${esc(m.type)}</span>` : ''}</div>${body}${link}</div>`;
}
function meetingsBox(c) {
  const key = (m) => { const s = String(m.date || '').trim(); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s : ''; };
  const list = (S.data?.meetings || []).filter((m) => K.nameOf(S.data, m.client) === c.name).sort((x, y) => key(y).localeCompare(key(x)));
  if (!list.length) return '';
  return K.section('meetings', 'פגישות', list.length === 1 ? 'פגישה אחת שסוכמה' : list.length + ' פגישות שסוכמו', list.map(meetingCard).join(''));
}
function clientDialog(c) {
  const reqs = S.data.requests.filter((r) => Number(r.row) === c.row && r.client === c.name).sort((x, y) => String(y.at).localeCompare(String(x.at)));
  const f = (k, v) => (v ? `<dt>${k}</dt><dd>${esc(v)}</dd>` : '');
  const msg = S.data.messages.filter((m) => K.nameOf(S.data, m.client) === c.name).sort((x, y) => String(y.at).localeCompare(String(x.at)))[0];
  const facts = `${f('תאריך ביצוע משכנתא', c.boardId ? '' : c.mortgageExec)}${f('מתפעלת', c.op)}${f('סוג עסקה', c.deal)}${f('עדכון מסמכים מקלוד', c.claudeDocs)}${f('הוגשו לבנקים', c.submitted)}${f('איזה בנק נסגר', c.bankClosed)}${f('תוקף אישור', c.expiry)}${f('ביטוח', c.insurance)}${f('הערות לרוחמי', c.ruchami)}`;
  return `<h3>${esc(c.name)}</h3><div class="k-row">${c.urgent ? '<span class="k-tag hot">דחוף</span>' : ''}<span class="k-tag st" id="kstg">${esc(stationTag(c))}</span><span class="k-row k-end"><label for="kownTop">אחראי:</label>${ownerSelect(c, 'kownTop')}</span></div>` + (opts.card?.html(c) || '') +
    (facts ? K.section('facts', 'פרטים מהגיליון', esc([c.deal, c.op && `מתפעלת: ${c.op}`].filter(Boolean).join(' · ')), `<dl>${facts}</dl>`) : '') +
    meetingsBox(c) +
    (msg ? `<h2>הודעה מוכנה ללקוח <small>${esc(K.since(msg.at))}</small></h2><div class="k-card k-text">${esc(msg.text)}</div><button class="k-btn" type="button" data-kmsg="${esc(msg._row)}">העתק הודעה</button>` : '') +
    '<h2>לשנות בתיק</h2><div class="k-form">' +
      `<label for="kfB">סטטוס מול קלוד</label><select id="kfB">${optionsFor('B', c.claude, STATUSES)}</select>` +
      `<label for="kfC">שלב</label><select id="kfC">${optionsFor('C', c.stage, distinct('C'))}</select>` +
      `<label for="kfF">תיעדוף יומי</label><select id="kfF">${optionsFor('F', c.prio, distinct('F'))}</select>` +
      `<label for="kfG">מנהל תיק</label><select id="kfG">${optionsFor('G', String(c.mgrRaw).trim(), distinct('G'))}</select>` +
      (c.boardId ? `<label>תאריך ביצוע</label><span>${esc(c.dueRaw)}, מלוח הבטחונות. משנים אותו שם.</span>` : K.canEditExec(S.data) ? `<label for="kfK">תאריך ביצוע</label><input id="kfK" type="date" value="${K.toInputDate(c.exec)}">` : '<label>תאריך ביצוע</label><span>משנים כרגע רק בגיליון</span>') +
      `<label for="kfE">הערות</label><textarea id="kfE">${esc(c.notes)}</textarea>` +
    '</div><div class="k-row" style="margin-top:10px"><button class="k-btn pur" id="ksave" type="button">שמור בגיליון</button></div>' +
    K.section('acts', 'בקשה מקלוד על הלקוח', 'חידוש ניירת, מכתב מסכם ועוד', '<p class="k-info">לוחצים על פעולה, וקלוד מבצע אותה בסבב הבא של המחשב הנייח. שליחה החוצה תחכה לאישור שלך בצ\'אט של Claude.</p>' +
    '<textarea id="kextra" placeholder="הערה לבקשה (לא חובה). למשל: כסף אחרון"></textarea>' +
    '<div class="k-acts" style="margin-top:8px">' + ACTIONS.map((a) => `<button type="button" data-kaction="${esc(a[0])}" title="${esc(a[1])}">${esc(a[0])}</button>`).join('') + '</div>') +
    (reqs.length ? K.section('reqs', 'בקשות על הלקוח הזה', reqs.length === 1 ? 'בקשה אחת' : `${reqs.length} בקשות`, reqs.map((r) => reqLine(r, false)).join('')) : '');
}

export function render() {
  opts?.onCount?.(waitingCount());
  if (!root || !root.isConnected) return;
  const a = document.activeElement, aid = a?.id, pos = a?.selectionStart;
  // לא מוחקים משהו באמצע כתיבה
  if (aid && root.contains(a) && (aid.startsWith('kans-') || aid.startsWith('kld-') || aid.startsWith('kdue-') || aid === 'ktk' || aid === 'ktkc' || aid === 'kmv')) return;
  if (a?.dataset?.kown && root.contains(a)) return;
  root.innerHTML = head() + (S.tab === 'clients' ? viewClients() : S.tab === 'system' ? viewSystem() : viewWaiting());
  if (aid === 'kq' && $('kq')) { $('kq').focus(); try { $('kq').setSelectionRange(pos, pos); } catch {} }
}

// ===== פעולות =====
function openClient(row) {
  const c = byRow(row); if (!c) return;
  S.openRow = row; $('kdlgBody').innerHTML = clientDialog(c); dlg.showModal(); dlg.scrollTop = 0; opts.card?.center();
}
// שינוי בכרטיס שעוד לא נשמר: שואלים לפני שסוגרים (PRD R71)
const line = (s) => String(s).replace(/\r\n?/g, '\n');
function unsaved() {
  return [...dlg.querySelectorAll('input, textarea, select[id^=kf]')].some((x) => (x.tagName === 'SELECT' ? !x.selectedOptions[0]?.defaultSelected : line(x.value) !== line(x.defaultValue)));
}
const okToLeave = () => !unsaved() || confirm('יש שינויים שלא נשמרו. לצאת בלי לשמור?');
const leave = () => { if (okToLeave()) dlg.close(); };
function setLocal(row, col, v) {
  const i = row - 2, map = { B: ['a', 1], C: ['a', 2], E: ['a', 4], F: ['a', 5], G: ['a', 6], K: ['b', 1] }[col];
  if (S.data[map[0]][i]) S.data[map[0]][i][map[1]] = v;
}
// לכרטיס של התיק: שינוי שלב בגיליון, רענון וסגירה
export const stages = () => K.realStages([...(S.data?.lists?.C || []), ...distinct('C')]).sort((x, y) => K.stageKey(x) - K.stageKey(y));
export const sheetClients = () => clients();
export async function setStage(c, stage) {
  if (!stage) throw new Error('no-stage');
  await opts.call('saveClient', [c.row, c.name, { C: stage }]);
  setLocal(c.row, 'C', stage); c.stage = stage;
  if ($('kstg') && S.openRow === c.row) $('kstg').textContent = stationTag(c);
  if ($('kfC')) $('kfC').innerHTML = optionsFor('C', stage, distinct('C'));
  render(); load();
}
export function refreshCard() { const c = dlg?.open && byRow(S.openRow); if (c) opts.card?.refresh(c); render(); }
export const closeDialog = () => dlg?.close();
function saveClient() {
  const c = byRow(S.openRow); if (!c) return;
  const now = { B: $('kfB').value, C: $('kfC').value, F: $('kfF').value, G: $('kfG').value, E: $('kfE').value };
  const was = { B: c.claude, C: c.stage, F: c.prio, G: String(c.mgrRaw).trim(), E: String(c.notes) };
  if ($('kfK')) { now.K = K.toSheetDate($('kfK').value); was.K = c.exec ? K.toSheetDate(K.toInputDate(c.exec)) : ''; }
  const ch = {}; for (const k of Object.keys(now)) if (now[k] !== was[k]) ch[k] = now[k];
  if (!Object.keys(ch).length) { toast('לא שינית כלום'); return; }
  const btn = $('ksave'); btn.disabled = true; btn.textContent = 'שומר…';
  run('saveClient', [c.row, c.name, ch], () => {
    for (const k of Object.keys(ch)) setLocal(c.row, k, ch[k]);
    toast('נשמר בגיליון'); dlg.close(); render(); load();
  }, () => { btn.disabled = false; btn.textContent = 'שמור בגיליון'; });
}
function addRequest(action) {
  const c = byRow(S.openRow); if (!c) return;
  const extra = $('kextra').value.trim();
  run('addRequest', [c.row, c.name, action, extra], () => { $('kextra').value = ''; toast('הבקשה נרשמה: ' + action); load(); });
}
function sendTask() {
  const text = S.tk.trim(), who = S.tkc.trim(), shot = S.shot ? { data: S.shot.data } : null;
  if (!text && !shot) { toast('כתוב מה לעשות', true); return; }
  const c = who ? clients().find((x) => x.name === who) : null;
  if (who && !c) { toast('לא מצאתי לקוח בשם הזה. בחר מהרשימה, או השאר ריק', true); return; }
  const btn = $('ktkSend'); btn.disabled = true; btn.textContent = shot ? 'מעלה את הצילום…' : 'שולח…';
  const ok = () => { S.tk = ''; S.tkc = ''; S.shot = null; document.activeElement?.blur(); toast('המשימה נשלחה לקלוד'); render(); load(); };
  const fail = () => { const b = $('ktkSend'); if (b) { b.disabled = false; b.textContent = 'שלח לקלוד'; } };
  if (c) run('addRequest', [c.row, c.name, 'בקשה אחרת', text, shot], ok, fail); else run('addTask', [text, shot], ok, fail);
}
// צילום מסך: מקטינים לפני השליחה, כדי שיעלה מהר.
function readShot(file) {
  if (!file) return;
  if (!/^image\//.test(file.type || '')) { toast('אפשר לצרף רק תמונה', true); return; }
  const bad = () => toast('לא הצלחתי לקרוא את התמונה. נסה צילום אחר', true);
  const fr = new FileReader();
  fr.onload = () => {
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, 1800 / Math.max(img.width, img.height));
      const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(img.width * k)); cv.height = Math.max(1, Math.round(img.height * k));
      const cx = cv.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
      S.shot = { data: cv.toDataURL('image/jpeg', 0.85) }; document.activeElement?.blur(); render(); toast('הצילום צורף');
    };
    img.onerror = bad; img.src = fr.result;
  };
  fr.onerror = bad; fr.readAsDataURL(file);
}
function hideKey(key, okMsg) {
  S.data.hides.push(key); render();
  run('hideItem', [key], () => toast(okMsg), () => { S.data.hides = S.data.hides.filter((k) => k !== key); render(); });
}
function unhideClient(row) {
  const c = byRow(row); if (!c) return; const key = clientKey(c), was = S.data.hides.slice();
  S.data.hides = S.data.hides.filter((k) => k !== key); render();
  run('unhideItem', [key], () => toast('חזר לרשימה'), () => { S.data.hides = was; render(); });
}
function answer(id, val, done) {
  S.gone[id] = true; document.activeElement?.blur(); render();
  run('answerPending', [id, val || '', !!done], () => { setDraft(id, ''); toast(done ? 'סומן. ירד מהרשימה' : 'התשובה נשלחה לקלוד'); }, () => { delete S.gone[id]; render(); });
}
// מועד שקבעתם נשמר בגיליון, ברשימת ההסתרות של האתר, ולכן מופיע אצל שניכם
function setDue(id, day) {
  const was = S.data.hides.slice(), old = K.dueHides(S.data, id), key = day && K.dueHide(id, day);
  if (key && old.includes(key)) { toast('זה כבר המועד'); return; }
  S.data.hides = was.filter((k) => !old.includes(k)).concat(key || []); document.activeElement?.blur(); render();
  (async () => {
    try { if (key) await opts.call('hideItem', [key]); for (const k of old) await opts.call('unhideItem', [k]); toast(key ? 'המועד נשמר' : 'המועד שקבעת בוטל'); }
    catch (e) { S.data.hides = was; render(); toast(e?.message || 'המועד לא נשמר. נסה שוב.', true); }
  })();
}
function lateSave(row) {
  const c = byRow(row); if (!c) return; const v = K.toSheetDate($('kld-' + row).value);
  if (!v) { toast('בחר תאריך קודם', true); return; }
  run('saveClient', [c.row, c.name, { K: v }], () => { setLocal(c.row, 'K', v); toast('התאריך עודכן בגיליון'); render(); });
}

function onClick(e) {
  const g = e.target.closest('[data-kgrp]'); if (g) { S.grp[g.dataset.kgrp] = !g.parentElement.open; return; }
  if (e.target.closest('[data-kown]')) return;
  const t = e.target.closest('button,[data-krow]'); if (!t || !(root.contains(t) || dlg.contains(t))) return;
  const ds = t.dataset;
  if ((ds.kc === 'open-board' || ds.kc === 'open-intake') && !okToLeave()) return;
  if (dlg.contains(t) && ds.kc && byRow(S.openRow)) { opts.card.onClick(e, byRow(S.openRow)); return; }
  if (ds.kopen || ds.kday || ds.kall !== undefined || t.id === 'ktkOpen') document.activeElement?.blur(); // כדי שהמסך יתעדכן גם אחרי הקלדה
  if (ds.kopen) { S.open = S.open === ds.kopen ? '' : ds.kopen; render(); [...root.querySelectorAll('.d-main')].find((x) => x.dataset.kopen === ds.kopen)?.focus({ preventScroll: true }); }
  else if (ds.kday) { S.day = S.day === ds.kday ? '' : ds.kday; render(); root.querySelector(`[data-kday="${ds.kday}"]`)?.focus({ preventScroll: true }); }
  else if (ds.kall !== undefined) { S.all = true; render(); }
  else if (ds.kdue) { const v = $('kdue-' + ds.kdue).value; if (v) setDue(ds.kdue, v); else toast('בחר תאריך קודם', true); }
  else if (ds.kdueoff) setDue(ds.kdueoff, '');
  else if (t.id === 'ktkOpen') { if (S.tk || S.shot) { $('ktk')?.focus(); return; } S.task = !S.task; render(); $(S.task ? 'ktk' : 'ktkOpen')?.focus(); }
  else if (ds.kme) { S.open = ''; S.all = false; S.viewAs = ds.kme; store.set('view', S.viewAs); render(); }
  else if (ds.kstation !== undefined) { S.station = S.station === ds.kstation ? '' : ds.kstation; S.grp = {}; render(); root.querySelector(`[data-kstation="${ds.kstation}"]`)?.focus({ preventScroll: true });
    const f = root.querySelector('.k-filters'); if (S.station && f?.getBoundingClientRect().top > innerHeight * 0.55) f.scrollIntoView({ block: 'start' }); }
  else if (ds.kmgr) { S.mgr = ds.kmgr; S.grp = {}; render(); root.querySelector(`[data-kmgr="${ds.kmgr}"]`)?.focus({ preventScroll: true }); }
  else if (ds.kflag !== undefined) { S.grp = {}; if (ds.kflag) S[ds.kflag] = !S[ds.kflag]; else clearFilters(); render(); root.querySelector(`[data-kflag="${ds.kflag}"]`)?.focus({ preventScroll: true }); }
  else if (t.id === 'kmvGo') { const c = clients().find((x) => x.name === S.move); if (c) opts.card.move(c, () => { S.move = ''; render(); }); else toast('בחר קודם לקוח', true); }
  else if (t.id === 'kclr') { clearFilters(); render(); }
  else if (t.id === 'kxbtn') leave();
  else if (t.id === 'ksave') saveClient();
  else if (t.id === 'ktkSend') sendTask();
  else if (t.id === 'kpc') opts.goto?.('system');
  else if (ds.kins) opts.openClient?.(ds.kins);
  else if (ds.kcase) { const c = clients().find((x) => x.name === ds.kcase); if (c) openClient(c.row); else toast('התיק לא נמצא בגיליון. אולי השם שונה', true); }
  else if (ds.kaction) addRequest(ds.kaction);
  else if (ds.kmsg) { const m = S.data.messages.find((x) => String(x._row) === ds.kmsg); if (m) copy(m.text); }
  else if (ds.kcopy) { const p = S.data.pending.find((x) => x.id === ds.kcopy); if (p) copy(p.approvalText || p.text); }
  else if (ds.kdone) answer(ds.kdone, '', true);
  else if (ds.knote) { S.noteOpen[ds.knote] = !(S.noteOpen[ds.knote] ?? drafts[ds.knote]); render(); $('kans-' + ds.knote)?.focus(); }
  else if (ds.kans) { const val = ds.kval || ($('kans-' + ds.kans)?.value || '').trim(); if (!val) { toast('כתוב תשובה קודם', true); return; } answer(ds.kans, val, false); }
  else if (ds.klatesave) lateSave(+ds.klatesave);
  else if (ds.klatehide) { const c = byRow(+ds.klatehide); if (c) hideKey(K.lateKey(c), 'הוסתר. אם התאריך ישתנה, זה יחזור'); }
  else if (ds.khide) { e.stopPropagation(); const c = byRow(+ds.khide); if (c) hideKey(clientKey(c), 'הורד מהרשימה. יחזור לבד כשהשלב בתיק ישתנה'); }
  else if (ds.kunhide) unhideClient(+ds.kunhide);
  else if (t.id === 'kshotDel') { S.shot = null; render(); }
  else if (ds.krow) openClient(+ds.krow);
}

// מחבר את לוח הבקרה לאזור במסך. opts: {call(fn, args), toast(msg, error), onCount(n), goto(tab)}.
export function mountControl(el, o) {
  opts = o;
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.className = 'k-dlg-wrap';
    dlg.innerHTML = '<button class="k-x" type="button" aria-label="סגור" id="kxbtn">×</button><div class="k-dlg" id="kdlgBody"></div>';
    document.body.appendChild(dlg);
    dlg.addEventListener('close', () => { S.openRow = null; });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) leave(); else onClick(e); });
    dlg.addEventListener('cancel', (e) => { if (e.target === dlg && !okToLeave()) e.preventDefault(); });
    dlg.addEventListener('change', (e) => { if (e.target.dataset?.kown) { saveOwner(e.target); return; } const c = byRow(S.openRow); if (c) opts.card?.onChange(e, c); });
    document.addEventListener('paste', (e) => {
      if (e.target.id !== 'ktk' || !e.clipboardData) return;
      for (const it of e.clipboardData.items || []) if (it.kind === 'file' && /^image\//.test(it.type)) { e.preventDefault(); readShot(it.getAsFile()); return; }
    });
    clearInterval(timer);
    timer = setInterval(() => { if (!dlg.open && !document.hidden) load(); }, 60000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) load(); });
  }
  if (el && el !== root) {
    root = el;
    root.addEventListener('click', onClick);
    root.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.dataset?.krow && e.target.matches('.k-card, .k-li')) { e.preventDefault(); openClient(+e.target.dataset.krow); } });
    root.addEventListener('input', (e) => { if (e.target.id === 'kq') { S.q = e.target.value; S.grp = {}; render(); } else if (e.target.id.startsWith('kans-')) setDraft(e.target.id.slice(5), e.target.value); else if (e.target.id === 'ktk') S.tk = e.target.value; else if (e.target.id === 'ktkc') S.tkc = e.target.value; });
    root.addEventListener('change', (e) => { if (e.target.dataset?.kown) saveOwner(e.target); else if (e.target.id === 'kmv') S.move = e.target.value; else if (e.target.id === 'ktkf') { readShot(e.target.files?.[0]); e.target.value = ''; } });
    root.addEventListener('toggle', (e) => { if (e.target.id === 'kmeetBox') S.meetOpen = e.target.open; else if (e.target.id === 'kstale') S.stale = e.target.open; }, true);
  }
}
// שינוי לשונית. root=null כשחוזרים ל"בטחונות" (הנתונים ממשיכים להתעדכן בשביל המספר).
export function show(el, tab) {
  if (el) { mountControl(el, opts); S.tab = tab; render(); window.scrollTo(0, 0); }
  else root = null;
}
