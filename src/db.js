// כל הגישה ל-Supabase: כניסה, קריאה, כתיבה ועדכון בלייב.
// כל פונקציה זורקת שגיאה כשהפעולה נכשלת; ui.js מציג הודעה.
import { createClient as createSupabase } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
import { SUPABASE_URL, SUPABASE_KEY, CONTROL_URL } from './config.js';
import { fetchAllPages } from './logic.js';

const sb = createSupabase(SUPABASE_URL, SUPABASE_KEY, { auth: { persistSession: true, autoRefreshToken: true } });

const must = ({ data, error }) => { if (error) throw error; return data; };

export async function session() { return must(await sb.auth.getSession()).session; }
export async function signIn(email, password) { must(await sb.auth.signInWithPassword({ email: email.trim().toLowerCase(), password })); }
export async function signUp(email, password) {
  const data = must(await sb.auth.signUp({ email: email.trim().toLowerCase(), password }));
  if (!data.session) throw new Error('confirm-email');
}
export async function signOut() { await sb.auth.signOut(); }
// קישור לבחירת סיסמה חדשה. הקישור במייל חוזר לדף הזה.
export async function resetPassword(email) { must(await sb.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo: location.origin + location.pathname })); }
export async function setPassword(password) { must(await sb.auth.updateUser({ password })); }
export function onAuthChange(cb) { return sb.auth.onAuthStateChange((_e, s) => cb(s)); }

export async function currentMember() {
  const s = await session();
  if (!s) return null;
  const rows = must(await sb.from('members').select('email, display_name, role').eq('user_id', s.user.id));
  return rows[0] || { email: s.user.email, display_name: '', role: null };
}

export async function loadAll() {
  // בעמודים: השרת מחזיר עד 1000 שורות בכל בקשה, ובלי זה פריטים היו נעלמים בשקט
  const all = (table, col) => fetchAllPages(async (a, b) => must(await sb.from(table).select('*').order(col).order('id').range(a, b)));
  const [clients, items, reminders, templates, intake_clients, intake_docs, case_files, case_banks, after_clients, after_tasks] = await Promise.all([
    all('clients', 'created_at'), all('items', 'position'), all('reminders', 'send_at'), all('doc_templates', 'position'),
    all('intake_clients', 'created_at'), all('intake_docs', 'position'), all('case_files', 'created_at'), all('case_banks', 'created_at'), all('after_clients', 'created_at'), all('after_tasks', 'position'),
  ]);
  return { clients, items, reminders, templates, intake_clients, intake_docs, case_files, case_banks, after_clients, after_tasks };
}

export function subscribe(onChange, onStatus) {
  const ch = sb.channel('board');
  for (const table of ['clients', 'items', 'reminders', 'intake_clients', 'intake_docs', 'case_files', 'case_banks', 'after_clients', 'after_tasks']) {
    ch.on('postgres_changes', { event: '*', schema: 'public', table }, (p) => onChange(table, p.eventType, p.eventType === 'DELETE' ? p.old : p.new));
  }
  ch.subscribe((status) => onStatus && onStatus(status));
  return () => sb.removeChannel(ch);
}

const one = async (q) => must(await q.select().single());

export const toggleItem = (id, done) => one(sb.from('items').update({ done }).eq('id', id));
export const setItemRemoved = (id, removed) => one(sb.from('items').update({ removed }).eq('id', id));
// ביטוח: מהאתר רק 'requested' (הקם ליד) או null (ביטול). מי ומתי – נקבעים בשרת.
export const setInsurance = (id, status) => one(sb.from('items').update({ ins_status: status }).eq('id', id));
export const setItemOwner = (id, owner) => one(sb.from('items').update({ owner: owner || null }).eq('id', id));
export const setItemNote =(id, note) => one(sb.from('items').update({ note: note.trim() || null }).eq('id', id));
// "איך חותמים?": סימון ✓ והערה בשמירה אחת, כדי שהשרת יפתח את המשימה הנכונה
export const setSigned = (id, note) => one(sb.from('items').update({ done: true, note }).eq('id', id));
export const deleteItem = async (id) => { must(await sb.from('items').delete().eq('id', id)); };
// סדר המשימות הפתוחות של לקוח (גרירה). השרת מחלק ביניהן את המקומות שהיו להן.
export const reorderItems = async (clientId, ids) => { must(await sb.rpc('reorder_items', { p_client: clientId, p_ids: ids })); };
export async function addManualItem(clientId, title, position) {
  return one(sb.from('items').insert({ client_id: clientId, title: title.trim(), manual: true, position }));
}

export async function createClient({ name, deal_type, bank, lawyer, notes }) {
  return must(await sb.rpc('create_client', { p_name: name, p_deal_type: deal_type, p_bank: bank, p_lawyer: lawyer || '', p_notes: notes || '' }));
}
export const updateClient = (id, patch) => one(sb.from('clients').update(patch).eq('id', id));
export const deleteClient = async (id) => {
  const rows = must(await sb.from('clients').delete().eq('id', id).select('id'));
  if (!rows.length) throw new Error('not-allowed');
};

export const createReminder = (r) => one(sb.from('reminders').insert(r));
export const cancelReminder = (id) => one(sb.from('reminders').update({ status: 'cancelled' }).eq('id', id));

export async function saveTemplates(deal_type, bank, rows) {
  must(await sb.rpc('save_templates', { p_deal_type: deal_type, p_bank: bank, p_rows: rows.map((r) => ({ title: r.title, optional: !!r.optional })) }));
  return must(await sb.from('doc_templates').select('*').order('position'));
}

// איסוף מסמכים (PRD R39–R44)
export const createIntake = async (c) => must(await sb.rpc('create_intake', { p_name: c.name, p_manager: c.manager || '', p_deal_type: c.deal_type || '', p_notes: c.notes || '', p_people: c.people, p_docs: c.docs, p_source: c.source || '' }));
export const updateIntake = (id, patch) => one(sb.from('intake_clients').update(patch).eq('id', id));
export const deleteIntake = async (id) => { if (!must(await sb.from('intake_clients').delete().eq('id', id).select('id')).length) throw new Error('not-allowed'); };
export const updateIntakeDoc = (id, patch) => one(sb.from('intake_docs').update(patch).eq('id', id));
export const addIntakeDocs = async (rows) => must(await sb.from('intake_docs').insert(rows).select());
export const deleteIntakeDoc = async (id) => { must(await sb.from('intake_docs').delete().eq('id', id)); };

// הכרטיס של התיק (PRD R50–R56). השורה נפתחת בפעם הראשונה ששומרים משהו, לפי השם בגיליון.
export const saveCase = (row) => one(sb.from('case_files').upsert(row, { onConflict: 'sheet_name' }));
export const renameCase = (id, sheet_name) => one(sb.from('case_files').update({ sheet_name }).eq('id', id));
export const addCaseBank = (row) => one(sb.from('case_banks').insert(row));
export const updateCaseBank = (id, patch) => one(sb.from('case_banks').update(patch).eq('id', id));
export const deleteCaseBank = async (id) => { if (!must(await sb.from('case_banks').delete().eq('id', id).select('id')).length) throw new Error('not-allowed'); };

// אחרי ביצוע (PRD R77–R78)
export const moveToAfter = async (c) => must(await sb.rpc('move_to_after', { p_board: c.board_id, p_name: c.name, p_bank: c.bank || '', p_executed: c.executed_on, p_tasks: c.tasks }));
export const undoAfter = async (id) => { must(await sb.rpc('undo_after', { p_id: id })); };
export const updateAfter = (id, patch) => one(sb.from('after_clients').update(patch).eq('id', id));
export const addAfterTask = (row) => one(sb.from('after_tasks').insert(row));
export const updateAfterTask = (id, patch) => one(sb.from('after_tasks').update(patch).eq('id', id));
export const deleteAfterTask = async (id) => { must(await sb.from('after_tasks').delete().eq('id', id)); };

// לוח הבקרה: בקשה לשער בגוגל עם כרטיס הכניסה. כרטיס שפג – מרעננים ומנסים שוב פעם אחת.
export async function controlCall(fn, args = []) {
  if (!CONTROL_URL) throw new Error('לוח הבקרה עוד לא מחובר לאתר.');
  for (let attempt = 0; attempt < 2; attempt++) {
    const s = attempt ? must(await sb.auth.refreshSession()).session : await session();
    if (!s) throw new Error('צריך להתחבר מחדש לאתר.');
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 45000);
    let j;
    try {
      const res = await fetch(CONTROL_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ token: s.access_token, fn, args }), signal: ctrl.signal });
      j = await res.json();
    } catch (e) {
      throw new Error(e.name === 'AbortError' ? 'הגיליון לא ענה בזמן.' : 'אין חיבור לגיליון.');
    } finally { clearTimeout(t); }
    if (j.ok) return j.data;
    if (j.code !== 'auth' || attempt) throw new Error(j.error || 'משהו השתבש.');
  }
}
