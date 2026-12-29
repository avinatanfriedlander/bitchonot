// לשונית "אחרי ביצוע" (PRD R77–R78, רפאל 29.12.2026). אותה שפה עיצובית של הבטחונות ואיסוף המסמכים.
// הפעולות מסומנות data-a, כדי שלא יתנגשו עם האירועים של הלשוניות האחרות.
import * as A from './after-logic.js';
import { hasWords, OWNERS } from './logic.js';

let o = null; // הכלים שמגיעים מ-ui.js
const V = { sel: null, archive: false, open: false, listY: 0, filter: '' };
const esc = (v) => o.esc(v);
const S = () => o.S;
const el = (id) => document.getElementById(id);
const client = (id) => S().after_clients.find((c) => c.id === id);
const task = (id) => S().after_tasks.find((t) => t.id === id);
const tasksOf = (id) => S().after_tasks.filter((t) => t.after_id === id).sort((a, b) => a.done - b.done || a.position - b.position);
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jerusalem' });
const visible = () => S().tab === 'after' && !document.hidden;

export function mount(opts) {
  o = opts;
  document.getElementById('app').addEventListener('click', onClick);
  setInterval(() => { if (visible()) syncSmart(); }, 60000);
}
export function show(view) {
  view.innerHTML = `<div id="aFilters"></div><div id="aBanners"></div>
    <div class="main"><section class="cards" id="aCards" aria-label="לקוחות אחרי ביצוע"></section><section class="detail" id="aDetail" aria-label="מה נשאר ללקוח"></section></div>`;
  render();
  syncSmart();
}

// ===== תצוגה =====
export function render() {
  if (!el('aCards')) return;
  const active = S().after_clients.filter((c) => !c.closed), closed = S().after_clients.length - active.length;
  const has = (c, k) => A.openTasks(tasksOf(c.id)).some((t) => t.kind === k);
  el('aFilters').innerHTML = V.archive ? '' : `<div class="a-filters" role="group" aria-label="סינון לפי נושא">${['', ...A.FILTERS].map((k) => `<button type="button" data-a="filter" data-id="${k}" aria-pressed="${V.filter === k}">${k ? A.KINDS[k].short : 'הכול'} <b>${k ? active.filter((c) => has(c, k)).length : active.length}</b></button>`).join('')}</div>`;
  el('aBanners').innerHTML = [
    V.archive ? '<div class="banner">מציג לקוחות שסיימנו איתם<button class="btn" data-a="archive-view">חזרה לרשימה</button></div>' : '',
    S().live === 'down' ? '<div class="banner warn">העדכון בלייב נותק. מנסה להתחבר מחדש…</div>' : '',
    o.demo ? '<div class="banner warn">מצב הדגמה במחשב המקומי – הנתונים לדוגמה ולא נשמרים</div>' : '',
  ].join('');
  const q = S().q.trim();
  const list = A.sortAfter(S().after_clients.filter((c) => !!c.closed === V.archive && (V.archive || !V.filter || has(c, V.filter)) && hasWords(q, c.name, c.bank)), tasksOf);
  if (V.sel && !client(V.sel)) V.sel = null;
  if (!V.sel && list.length && !o.narrow()) V.sel = list[0].id;
  const groups = V.archive ? [['', 'הסתיימו', list]] : A.GROUPS.map(([id, name]) => [id, name, list.filter((c) => A.groupOf(tasksOf(c.id)) === id)]);
  el('aCards').innerHTML = (list.length ? groups.filter((g) => g[2].length).map(([, name, l]) => `<h2 class="a-group">${name} <b>${l.length}</b></h2>${l.map(card).join('')}`).join('')
    : `<div class="empty"><p>${q ? `לא נמצא לקוח בשם "${esc(q)}".` : V.filter ? 'אין כרגע לקוחות בסינון הזה.' : V.archive ? 'עוד אין לקוחות שסיימנו איתם.' : 'אין כרגע לקוחות אחרי ביצוע. לחיצה על "בוצע" בבטחונות מעבירה לקוח לכאן.'}</p></div>`)
    + (!V.archive && closed ? `<button class="link quiet i-arch" data-a="archive-view">הסתיימו (${closed})</button>` : '');
  const c = client(V.sel), d = el('aDetail');
  d.className = `detail${c ? '' : ' placeholder'}`;
  d.innerHTML = c ? detail(c) : '<p>בחרו לקוח כדי לראות מה נשאר.</p>';
  document.body.classList.toggle('detail-open', !!c && o.narrow() && V.open);
}
const meta = (c) => [c.bank, c.executed_on ? `בוצע ב-${A.dayText(c.executed_on)}` : ''].filter(Boolean).map(esc).join(' · ');
const dueTag = (t) => (A.missingDate(t) ? '<span class="tag i-bad">חסר תאריך</span>' : t.due_on && !t.done ? `<span class="tag ${t.due_on < today() ? 'i-bad' : ''}">${t.due_on < today() ? 'עבר: ' : ''}${A.dayText(t.due_on)}</span>` : '');
const smartTag = (t) => { const x = A.SMART_TAG[t.smart]; return x ? `<span class="tag ins ${x[0]}">${x[1]}</span>` : ''; };

function card(c) {
  const all = tasksOf(c.id), open = A.openTasks(all), r = A.nextRelease(all), problem = all.some((t) => ['problem', 'todo'].includes(t.smart));
  const rest = open.filter((t) => t !== r);
  return `<button class="card${c.id === V.sel ? ' sel' : ''}" data-a="select" data-id="${c.id}" aria-pressed="${c.id === V.sel}">
    <h3>${esc(c.name)}</h3><div class="meta">${meta(c) || '&nbsp;'}</div>
    ${r ? `<div class="a-next"><b>${r.amount ? A.money(r.amount) : 'סכום לא ידוע'}</b>${dueTag(r)}<span class="meta">${esc(A.STAGES.release.find(([k]) => k === r.stage)?.[1])}</span></div>` : ''}
    <div class="itags">${rest.map((t) => `<span class="tag">${esc(t.kind === 'other' ? t.title : A.KINDS[t.kind].short)}</span>`).join('')}${!open.length ? '<span class="tag done">הכול סגור</span>' : ''}${problem ? '<span class="tag i-bad">לבדוק בסמארט</span>' : ''}</div>
  </button>`;
}

function detail(c) {
  const all = tasksOf(c.id), ready = A.allDone(all);
  return `<button class="link quiet back" data-a="back">${o.I.back}חזרה לרשימה</button>
  <div class="dhead"><div><h2>${esc(c.name)}</h2><div class="meta">${meta(c)}</div></div></div>
  ${ready && !c.closed ? '<div class="i-ready">הכול סגור. אפשר ללחוץ "סיימנו".</div>' : ''}
  <div class="dactions">
    ${c.closed ? '<button class="link" data-a="reopen">החזר לרשימה</button>' : `<button class="link" data-a="add">${o.I.plus}הוסף משימה</button><button class="link ${ready ? '' : 'quiet'}" data-a="finish">סיימנו</button>`}
    <button class="link quiet" data-a="edit-client">ערוך פרטים</button>
    ${c.board_client_id ? '<button class="link quiet" data-a="open-board">פתח בבטחונות</button>' : ''}
    ${c.board_client_id && !c.closed ? '<button class="link quiet" data-a="undo">הועבר בטעות</button>' : ''}
  </div>
  ${c.notes ? `<p class="notes">${esc(c.notes)}</p>` : ''}
  <ul class="list">${all.length ? all.map((t) => row(t, c)).join('') : '<li class="item"><span class="meta">אין משימות.</span></li>'}</ul>`;
}

function row(t, c) {
  const lock = c.closed, rem = A.reminderPlan(t, today());
  const sent = S().reminders.some((r) => r.after_task_id === t.id && r.status === 'sent');
  const pending = S().reminders.some((r) => r.after_task_id === t.id && ['pending', 'queued'].includes(r.status));
  const sub = [t.amount && A.money(t.amount), A.doneText(t), t.note].filter(Boolean).map(esc).join(' · ');
  const steps = A.STAGES[t.kind];
  return `<li class="item${t.done ? ' done' : ''}">
    <button class="check" role="checkbox" aria-checked="${t.done}" aria-label="${esc(t.title)}" data-a="toggle" data-id="${t.id}"${lock ? ' disabled' : ''}>${o.I.check}</button>
    <div class="ibody"><div class="ititle">${esc(t.title)}</div>${sub ? `<div class="isub">${sub}</div>` : ''}
      <div class="itags">${dueTag(t)}${t.owner && !t.done ? `<span class="tag own">אצל ${esc(t.owner)}</span>` : ''}${smartTag(t)}</div>
      ${t.smart_note ? `<div class="isub">${esc(t.smart_note)}</div>` : ''}
      ${steps && !t.done && !lock ? `<div class="a-steps" role="group" aria-label="שלב: ${esc(t.title)}">${steps.map(([k, name]) => `<button type="button" data-a="stage" data-id="${t.id}" data-stage="${k}" aria-pressed="${t.stage === k}">${name}</button>`).join('')}</div>` : ''}
      ${pending && rem ? `<div class="isub a-rem">${o.I.bell}תזכורת ל${rem.to.join(' ול')} · ${A.dayText(rem.on)}</div>` : sent && !t.done ? '<div class="isub">תזכורת נשלחה</div>' : ''}
      ${['todo', 'problem'].includes(t.smart) ? `<div class="a-acts">${t.smart === 'todo' ? `<button class="btn ins-btn" data-a="smart-ask" data-id="${t.id}">שלח שוב</button>` : ''}<button class="btn ins-btn" data-a="smart-ok" data-id="${t.id}">עדכנתי בסמארט ביד</button></div>` : ''}
    </div>
    ${lock ? '' : `<div class="iside"><button class="more" data-a="menu" data-id="${t.id}" aria-label="עוד פעולות: ${esc(t.title)}">${o.I.more}</button></div>`}
  </li>`;
}

// ===== חלונות =====
const ownerSelect = (name, v) => `<label class="field"><span>אחראי</span><select name="${name}">${OWNERS.map((x) => `<option${x === v ? ' selected' : ''}>${x}</option>`).join('')}</select></label>`;
const dateField = (name, label, v = '') => `<label class="field"><span>${label}</span><input type="date" name="${name}" value="${esc(v)}"></label>`;
const moneyField = (name, label, v = '') => `<label class="field"><span>${label}</span><input name="${name}" inputmode="decimal" maxlength="15" dir="ltr" value="${esc(v)}"></label>`;
const badMoney = (s) => !!s.trim() && A.parseMoney(s) === null;
const foot = (label) => `<p class="err" role="alert"></p><div class="row"><button class="btn primary" type="submit">${label}</button><button class="btn" data-close>ביטול</button></div>`;

// "מה נשאר?": כמה סימונים יחד, ואחריהם סיכום לפני ההעברה. board = לקוח מהבטחונות, או null בהוספה ידנית.
export function moveDialog(board, openItems = [], sheet = null) {
  const block = (k) => { const x = A.KINDS[k]; return `<div class="a-kind"><label class="k-check"><input type="checkbox" name="on" value="${k}"><b>${k === 'other' ? 'משהו אחר' : x.title}</b></label>
    <div class="a-fields" hidden>${k === 'other' ? '<label class="field a-wide"><span>מה צריך לעשות</span><input name="title-other" maxlength="200"></label>' : ''}
      ${A.MONEY.includes(k) ? moneyField(`amount-${k}`, 'סכום') : ''}${dateField(`due-${k}`, k === 'release' ? 'מתי השחרור' : k === 'equity' ? 'עד מתי' : 'עד מתי (לא חובה)')}${ownerSelect(`owner-${k}`, x.owner)}</div></div>`; };
  const d = o.dialog(`<h2>${board ? 'מה נשאר?' : 'הוספה לאחרי ביצוע'}</h2>
    <div data-step="1" class="a-step">
      ${board ? `<p class="hint">${esc(board.name)} · ${esc(board.bank)}. מסמנים את כל מה שעוד פתוח. אפשר גם לא לסמן כלום.</p>` : `<label class="field"><span>שם הלקוח</span><input name="name" maxlength="120"></label><label class="field"><span>בנק</span><select name="bank"><option value="">לא נבחר</option>${o.BANKS.map((b) => `<option>${esc(b)}</option>`).join('')}</select></label>`}
      ${dateField('executed', 'תאריך הביצוע', board ? today() : '')}
      ${Object.keys(A.KINDS).map(block).join('')}
      ${openItems.length ? `<div class="field"><span>עוד פתוח בלוח הבטחונות</span>${openItems.map((i) => `<label class="k-check"><input type="checkbox" name="carry" value="${i.id}" checked>${esc(i.title)}</label>`).join('')}<p class="hint">מה שמסומן עובר לרשימה כמשימה.</p></div>` : ''}
    </div><div data-step="2" class="a-step" hidden></div>${foot('המשך')}`,
  async (f) => {
    const s1 = f.querySelector('[data-step="1"]'), s2 = f.querySelector('[data-step="2"]');
    const name = board?.name || f.name?.value?.trim() || f.elements.name.value.trim(), bank = board?.bank || f.elements.bank.value;
    if (!name) return 'צריך לכתוב שם לקוח.';
    if (!f.executed.value) return 'צריך לבחור תאריך ביצוע.';
    const kinds = [...f.querySelectorAll('[name=on]:checked')].map((x) => x.value), get = (k) => f.elements[k]?.value.trim() || '';
    if (kinds.includes('other') && !get('title-other')) return 'צריך לכתוב מה המשימה.';
    if (kinds.some((k) => badMoney(get(`amount-${k}`)))) return 'הסכום לא תקין. כותבים רק מספר.';
    const carried = new Set([...f.querySelectorAll('[name=carry]:checked')].map((x) => x.value));
    const tasks = [
      ...kinds.map((k) => ({ kind: k, title: k === 'other' ? get('title-other') : A.KINDS[k].title, owner: get(`owner-${k}`), due_on: get(`due-${k}`) || null, amount: A.parseMoney(get(`amount-${k}`)), stage: A.firstStage(k), note: null })),
      ...openItems.filter((i) => carried.has(i.id)).map((i) => { const k = A.kindOf(i.title); return { kind: k, title: i.title, owner: i.owner || A.KINDS[k].owner, due_on: null, amount: null, stage: A.firstStage(k), note: i.note || null }; }),
    ];
    if (s2.hidden) {
      s2.innerHTML = summary(name, tasks, board, sheet);
      s1.hidden = true; s2.hidden = false;
      f.querySelector('[type=submit]').textContent = board ? 'העבר לאחרי ביצוע' : 'הוסף';
      return ' '; // נשארים בחלון, בשלב הסיכום
    }
    const id = await o.db.moveToAfter({ board_id: board?.id || null, name, bank: bank || null, executed_on: f.executed.value, tasks });
    let msg = `${name} עבר לאחרי ביצוע`, bad = false;
    if (f.elements.sheet?.checked) { try { await sheet.save(); } catch { bad = true; msg += ', אבל השלב לא השתנה בגיליון. שנה אותו ב"הלקוחות"'; } }
    // ההעברה כבר נשמרה: תקלה ברענון לא משאירה את החלון פתוח להעברה כפולה
    try { await o.reload(); } catch { o.toast('נשמר. רענן את הדף כדי לראות.', true); return; }
    Object.assign(V, { sel: id, archive: false, filter: '', open: !o.narrow() });
    o.goto(); o.toast(msg, bad);
  });
  d.addEventListener('change', (e) => { if (e.target.name === 'on') e.target.closest('.a-kind').querySelector('.a-fields').hidden = !e.target.checked; });
  d.addEventListener('click', (e) => {
    if (!e.target.closest('[data-back]')) return;
    d.querySelector('[data-step="1"]').hidden = false; d.querySelector('[data-step="2"]').hidden = true; d.querySelector('[type=submit]').textContent = 'המשך';
  });
}
function summary(name, tasks, board, sheet) {
  const line = (t) => {
    const rem = A.reminderPlan(t, today());
    const when = rem ? `תזכורת ב-${A.dayText(rem.on)} ל${rem.to.join(' ול')}` : A.missingDate({ ...t, done: false }) ? 'חסר תאריך, ולכן אין עדיין תזכורת' : t.due_on ? 'המועד עבר, ולכן אין תזכורת' : 'בלי תזכורת';
    return `<li class="item"><div class="ibody"><div class="ititle">${esc(t.title)}</div><div class="isub">${[t.amount && A.money(t.amount), t.due_on && A.dayText(t.due_on), `אצל ${t.owner}`, when].filter(Boolean).map(esc).join(' · ')}</div></div></li>`;
  };
  return `<p><b>${esc(name)}</b> ${board ? 'יוצא מלוח הבטחונות ונכנס' : 'נכנס'} לקבוצה "${A.GROUPS.find(([k]) => k === A.groupOf(tasks))[1]}".</p>
    <ul class="list">${tasks.map(line).join('') || '<li class="item"><span class="meta">לא נשאר כלום. אפשר יהיה ללחוץ "סיימנו".</span></li>'}</ul>
    ${sheet ? `<label class="k-check"><input type="checkbox" name="sheet" checked>לשנות גם בגיליון לשלב "${esc(sheet.label)}"</label>` : ''}
    <button class="link quiet" type="button" data-back>חזרה לשינוי</button>`;
}

function taskDialog(c, t) {
  const k = t?.kind || 'release';
  const d = o.dialog(`<h2>${t ? 'עריכת משימה' : 'הוסף משימה'}</h2><p class="hint">${esc(t ? t.title : c.name)}</p>
    ${t ? '' : `<label class="field"><span>סוג</span><select name="kind">${Object.entries(A.KINDS).map(([v, x]) => `<option value="${v}">${x.title}</option>`).join('')}</select></label>`}
    <label class="field" data-for="other"><span>מה צריך לעשות</span><input name="title" maxlength="200" value="${esc(t?.title)}"></label>
    <div data-for="${A.MONEY.join(' ')}">${moneyField('amount', 'סכום', t?.amount ?? '')}</div>
    ${dateField('due', 'תאריך', t?.due_on || '')}
    <label class="field" data-for="${A.ADVANCE.join(' ')}"><span>כמה שבועות לפני להזכיר</span><input type="number" name="weeks" min="1" max="12" value="${t?.remind_weeks ?? 3}"></label>
    ${ownerSelect('owner', t?.owner || A.KINDS[k].owner)}
    <label class="field"><span>הערה (לא חובה)</span><textarea name="note" maxlength="300">${esc(t?.note)}</textarea></label>${foot('שמירה')}`,
  async (f) => {
    const kind = t?.kind || f.kind.value, title = kind === 'other' ? f.elements.title.value.trim() : t?.title || A.KINDS[kind].title;
    const weeks = +f.weeks.value, withMoney = A.MONEY.includes(kind), ahead = A.ADVANCE.includes(kind);
    if (!title) return 'צריך לכתוב מה המשימה.';
    if (withMoney && badMoney(f.amount.value)) return 'הסכום לא תקין. כותבים רק מספר.';
    if (ahead && !(Number.isInteger(weeks) && weeks >= 1 && weeks <= 12)) return 'מספר השבועות צריך להיות בין 1 ל-12.';
    const patch = { title, owner: f.owner.value, due_on: f.due.value || null, amount: withMoney ? A.parseMoney(f.amount.value) : null, remind_weeks: ahead ? weeks : 3, note: f.note.value.trim() || null };
    if (t) o.upsert('after_tasks', await o.db.updateAfterTask(t.id, patch));
    else await addTask(c, { ...patch, kind });
    await saved('נשמר');
  });
  const paint = (kind) => d.querySelectorAll('[data-for]').forEach((x) => { x.hidden = !x.dataset.for.split(' ').includes(kind); });
  paint(k);
  d.querySelector('[name=kind]')?.addEventListener('change', (e) => { paint(e.target.value); d.querySelector('[name=owner]').value = A.KINDS[e.target.value].owner; });
}
const addTask = async (c, x) => o.upsert('after_tasks', await o.db.addAfterTask({ after_id: c.id, stage: A.firstStage(x.kind), position: Math.max(0, ...tasksOf(c.id).map((t) => t.position)) + 1, ...x }));
// התזכורות נוצרות בשרת, ולכן טוענים מחדש אחרי שינוי. תקלה בטעינה לא אומרת שהשמירה נכשלה.
async function saved(msg) { try { await o.reload(); } catch {} render(); if (msg) o.toast(msg); }

function releaseDialog(t, c) {
  o.dialog(`<h2>השחרור בוצע</h2><p class="hint">${esc(c.name)}${t.due_on ? ` · מועד ${A.dayText(t.due_on)}` : ''}</p>
    ${moneyField('amount', 'כמה שוחרר', t.amount ?? '')}${dateField('on', 'מתי שוחרר', today())}
    <label class="k-check"><input type="checkbox" name="smart" checked>לסמן "שולם" גם בסמארט</label>
    <p class="hint">העדכון בסמארט נעשה בסבב הקרוב של המחשב במשרד, כשהוא דולק ומחובר לסמארט.</p>${foot('שוחרר')}`,
  async (f) => {
    const amount = A.parseMoney(f.amount.value);
    if (amount === null) return 'צריך לכתוב כמה שוחרר.';
    if (!f.on.value || f.on.value > today()) return 'צריך לבחור תאריך שכבר היה.';
    const plan = f.smart.checked ? A.smartPlan(t, amount) : { smart: null, smart_note: null };
    const row = await o.db.updateAfterTask(t.id, { done: true, stage: A.lastStage('release'), amount, released_on: f.on.value, ...plan });
    o.upsert('after_tasks', row);
    if (plan.smart === 'todo') await askSmart(row, c);
    await saved(plan.smart === 'problem' ? 'השחרור נשמר. בסמארט צריך לבדוק ביד' : 'השחרור נשמר');
    setTimeout(() => moreDialog(c), 0);
  });
}
function moreDialog(c) {
  o.dialog(`<h2>יש עוד שחרור?</h2><p class="hint">${esc(c.name)}. אם אין, סוגרים את החלון.</p>
    ${moneyField('amount', 'סכום')}${dateField('due', 'מתי')}<p class="err" role="alert"></p>
    <div class="row"><button class="btn primary" type="submit">כן, הוסף שחרור</button><button class="btn" data-close>אין עוד</button></div>`,
  async (f) => {
    if (badMoney(f.amount.value)) return 'הסכום לא תקין. כותבים רק מספר.';
    if (!f.amount.value.trim() && !f.due.value) return 'צריך לכתוב סכום או תאריך.';
    await addTask(c, { kind: 'release', title: A.KINDS.release.title, owner: A.KINDS.release.owner, amount: A.parseMoney(f.amount.value), due_on: f.due.value || null });
    await saved('השחרור הבא נוסף');
  });
}

// ===== סמארט =====
// השחרור כבר שמור. אם הבקשה לא יצאה, המשימה נשארת "לא נשלחה" עם כפתור "שלח שוב".
async function askSmart(t, c) {
  try {
    const id = await o.db.controlCall('addTask', [A.smartRequest(c, t, t.amount, t.released_on)]);
    o.upsert('after_tasks', await o.db.updateAfterTask(t.id, { smart: 'asked', smart_req: String(id), smart_note: null }));
    return true;
  } catch { return false; }
}
let syncing = false;
async function syncSmart() {
  const wait = S().after_tasks.filter((t) => t.smart === 'asked');
  if (!wait.length || syncing) return;
  syncing = true;
  try {
    const { requests } = await o.db.controlCall('getData', []);
    for (const t of wait) { const r = A.smartResult(t, requests || []); if (r) o.upsert('after_tasks', await o.db.updateAfterTask(t.id, r)); }
    render();
  } catch { /* הגיליון לא זמין כרגע: מנסים שוב בעוד דקה */ } finally { syncing = false; }
}

// ===== פעולות =====
async function act(b, fn, msg) {
  if (b) b.disabled = true;
  try { await fn(); await saved(msg); } catch (e) { if (b) b.disabled = false; o.toast(o.failMsg(e), true); }
}
const setTask = (t, patch) => async () => o.upsert('after_tasks', await o.db.updateAfterTask(t.id, patch));
function toggle(t, c, b) {
  if (t.done) {
    const undo = { done: false, stage: t.kind === 'release' ? 'bank' : A.firstStage(t.kind) };
    if (t.kind !== 'release') return act(b, setTask(t, undo));
    const inSmart = ['asked', 'done'].includes(t.smart);
    return o.confirmDialog('השחרור לא בוצע?', inSmart ? 'השורה תיפתח שוב. בסמארט התשלום אולי כבר מסומן "שולם", וצריך לבטל את זה שם ביד.' : 'השורה תיפתח שוב.', 'פתח שוב', async () => {
      await setTask(t, { ...undo, released_on: null, smart_req: null, smart: inSmart ? 'problem' : null, smart_note: inSmart ? 'השחרור בוטל כאן. לבדוק שבסמארט לא מסומן "שולם"' : null })(); await saved();
    });
  }
  if (t.kind === 'release') return releaseDialog(t, c);
  return act(b, setTask(t, { done: true, stage: A.lastStage(t.kind) }));
}
function onClick(e) {
  const b = e.target.closest('[data-a]'); if (!b) return;
  const id = b.dataset.id, t = task(id), c = client(V.sel);
  switch (b.dataset.a) {
    case 'filter': V.filter = id; return render();
    case 'archive-view': Object.assign(V, { archive: !V.archive, sel: null, filter: '', open: false }); return render();
    case 'select': if (o.narrow()) V.listY = scrollY; Object.assign(V, { sel: id, open: true }); render(); if (o.narrow()) scrollTo(0, 0); return;
    case 'back': V.open = false; render(); scrollTo(0, V.listY); return;
    case 'toggle': return toggle(t, c, b);
    case 'stage':
      if (b.dataset.stage === t.stage) return;
      if (b.dataset.stage === A.lastStage(t.kind)) return toggle(t, c, b);
      return act(b, setTask(t, { stage: b.dataset.stage }));
    case 'menu': return o.popMenu(b, [
      { label: 'ערוך', run: () => taskDialog(c, t) },
      { label: 'מחק משימה', icon: o.I.trash, run: () => o.confirmDialog('מחיקת משימה', `למחוק את "${t.title}"? גם התזכורת שלה תתבטל.`, 'מחק', async () => { await o.db.deleteAfterTask(t.id); S().after_tasks = S().after_tasks.filter((x) => x.id !== t.id); await saved(); }) },
    ]);
    case 'smart-ask': return act(b, async () => { if (!await askSmart(t, c)) throw new Error('fetch'); }, 'הבקשה נשלחה');
    case 'smart-ok': return act(b, setTask(t, { smart: 'done', smart_note: null }), 'סומן שעודכן');
    case 'add': return taskDialog(c);
    case 'edit-client': return void o.dialog(`<h2>ערוך פרטים</h2><p class="hint">${esc(c.name)}</p>${dateField('executed', 'תאריך הביצוע', c.executed_on || '')}<label class="field"><span>הערות</span><textarea name="notes" maxlength="2000">${esc(c.notes)}</textarea></label>${foot('שמירה')}`,
      async (f) => { o.upsert('after_clients', await o.db.updateAfter(c.id, { executed_on: f.executed.value || null, notes: f.notes.value.trim() || null })); render(); });
    case 'finish': {
      const left = A.openTasks(tasksOf(c.id)).length;
      if (left) return o.toast(left === 1 ? 'נשארה משימה אחת פתוחה. אפשר לסיים רק כשהכול סגור' : `נשארו ${left} משימות פתוחות. אפשר לסיים רק כשהכול סגור`, true);
      return act(b, async () => { o.upsert('after_clients', await o.db.updateAfter(c.id, { closed: true })); Object.assign(V, { sel: null, open: false }); }, `סיימנו עם ${c.name}`);
    }
    case 'reopen': return act(b, async () => { o.upsert('after_clients', await o.db.updateAfter(c.id, { closed: false })); V.archive = false; }, 'הלקוח חזר לרשימה');
    case 'open-board': return o.openBoard(c.board_client_id);
    case 'undo': return o.confirmDialog('הועבר בטעות?', `${c.name} יחזור לבטחונות כמו שהיה. המשימות והתזכורות שלו כאן יימחקו.`, 'החזר לבטחונות', async () => {
      await o.db.undoAfter(c.id); await o.reload(); Object.assign(V, { sel: null, open: false }); o.openBoard(c.board_client_id); o.toast('הלקוח חזר לבטחונות');
    });
  }
}
