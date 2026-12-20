/* שער לוח הבקרה – מקבל בקשות מאתר הבטחונות ומריץ את הפעולות של Code.js (אותו קובץ כמו באפליקציה של גוגל).
   כל בקשה חייבת לבוא עם כרטיס כניסה של אתר הבטחונות (Supabase). בודקים שלושה דברים:
   1. הכרטיס תקף (Supabase מחזיר את המשתמש).
   2. המשתמש הוא חבר צוות מקושר באתר (שורה בטבלת members לפי user_id – מי שרק נרשם עם מייל מוכר לא עובר).
   3. המייל שלו רשום בלשונית "לוח - משתמשים" – משם השם (אבינתן / רפאל).
   אין כאן שום מפתח סודי: הכתובת והמפתח הציבורי בלבד. */

var SUPA_URL = 'https://lplkuwhsuxcirsheitcw.supabase.co';
var SUPA_KEY = 'sb_publishable_3QJvLW5NfdlcMJo546I2Ew_sSPm_9QN';
var API_USER_ = '';

// הפעולות היחידות שמותר להריץ מהאתר.
function apiFns_() {
  return {
    getData: getData, answerPending: answerPending, saveClient: saveClient, addRequest: addRequest,
    hideItem: hideItem, unhideItem: unhideItem, addTask: addTask
  };
}

function json_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

function apiError_(code, msg) { var e = new Error(msg); e.code = code; return e; }

function nameForEmail_(email) {
  var sh = ss_().getSheetByName(T.users);
  if (!sh || !email || sh.getLastRow() < 2) return '';
  var v = sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues();
  for (var i = 0; i < v.length; i++) {
    if (String(v[i][0]).toLowerCase().trim() === email) return String(v[i][1]).trim();
  }
  return '';
}

function authUser_(token) {
  token = String(token || '');
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) throw apiError_('auth', 'צריך להתחבר מחדש לאתר.');
  var cache = CacheService.getScriptCache();
  var key = 'u:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token));
  var hit = cache.get(key);
  if (hit) return hit;
  var opt = {headers: {apikey: SUPA_KEY, Authorization: 'Bearer ' + token}, muteHttpExceptions: true};
  var r = UrlFetchApp.fetch(SUPA_URL + '/auth/v1/user', opt);
  if (r.getResponseCode() !== 200) throw apiError_('auth', 'צריך להתחבר מחדש לאתר.');
  var u = JSON.parse(r.getContentText()) || {};
  if (!u.id) throw apiError_('auth', 'צריך להתחבר מחדש לאתר.');
  var m = UrlFetchApp.fetch(SUPA_URL + '/rest/v1/members?select=user_id&user_id=eq.' + encodeURIComponent(u.id), opt);
  if (m.getResponseCode() !== 200) throw apiError_('err', 'לא הצלחתי לבדוק את ההרשאה שלך. נסה שוב בעוד רגע.');
  var rows = JSON.parse(m.getContentText());
  // 'forbidden' = דחייה קבועה: האתר לא מנסה שוב ולא מרענן את הכניסה.
  if (!rows || rows.length !== 1) throw apiError_('forbidden', 'אין לך גישה ללוח הבקרה.');
  var name = nameForEmail_(String(u.email || '').toLowerCase().trim());
  if (!name) throw apiError_('forbidden', 'המייל שלך לא רשום בלוח הבקרה. בקש מאבינתן להוסיף אותו ללשונית "לוח - משתמשים".');
  cache.put(key, name, 600);
  return name;
}

function doPost(e) {
  var req;
  try { req = JSON.parse(e.postData.contents); } catch (x) { return json_({ok: false, code: 'err', error: 'בקשה לא תקינה.'}); }
  try {
    var name = authUser_(req && req.token);
    var fns = apiFns_();
    var fn = req.fn;
    if (typeof fn !== 'string' || !Object.prototype.hasOwnProperty.call(fns, fn)) throw apiError_('fn', 'פעולה לא מוכרת.');
    API_USER_ = name;
    try {
      return json_({ok: true, data: fns[fn].apply(null, Array.isArray(req.args) ? req.args : [])});
    } finally {
      API_USER_ = '';
    }
  } catch (err) {
    return json_({ok: false, code: err.code || 'err', error: String(err && err.message || err)});
  }
}

// בדיקת חיים פשוטה (בלי נתונים).
function doGet() { return json_({ok: true, service: 'לוח בקרה – שער'}); }
