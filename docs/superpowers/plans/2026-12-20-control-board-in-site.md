# לוח הבקרה בתוך אתר הבטחונות – תוכנית בנייה

> לביצוע: superpowers:executing-plans (בנייה בתוך השיחה, בדיקת קוד אחת בסוף).

**המטרה:** שלושת המסכים של לוח הבקרה בתוך אתר הבטחונות, מאחורי הכניסה שלו. הנתונים נשארים בגיליון.
**המבנה:**
- שער Apps Script נפרד, שמריץ את אותו Code.js. לפני כל פעולה הוא בודק את כרטיס הכניסה של Supabase.
- באתר: מודול `src/control.js`, שמועבר מ-Index.html של לוח הבקרה ומדבר עם השער דרך fetch.
**הכלים:** Apps Script (V8) ו-clasp; באתר ES modules בלי בנייה; בדיקות עם `node --test`.
**האפיון:** `docs/superpowers/specs/2026-12-20-control-board-in-site-design.md` (אושר 20.12.2026).

## אילוצים כלליים
- באתר ובשער אין מפתח סודי. באתר יש רק כתובת השער והמפתח הציבורי.
- עמודה I לא נקראת ולא נכתבת. שינויים בתיק – רק בעמודות B, C, E, F, G, K (כמו EDITABLE ב-Code.js).
- כל טקסט מהגיליון עובר esc לפני שהוא מוצג.
- האפליקציה הקיימת של גוגל לא משתנה ולא מועלית מחדש.
- כל הטקסט למשתמש בעברית. RTL. בדיקה ברוחב 390 פיקסלים.

## מוקדי בדיקה
1. מישהו נרשם ל-Supabase עם מייל שמופיע בלשונית המשתמשים, אבל הוא לא חבר צוות מקושר → השער דוחה (בודקים שיש שורה ב-members לפי user_id).
2. כרטיס שפג תוקפו → השער דוחה. האתר מרענן את הכרטיס דרך supabase-js ומנסה שוב פעם אחת.
3. פעולה שלא ברשימה המותרת (למשל `ss_`, `logo`) → נדחית.
4. השער לא זמין → הודעה בלשונית, ולשונית "בטחונות" עובדת כרגיל.
5. הקלדה באמצע רענון של דקה → הטקסט לא נמחק (כמו היום).

---

### משימה 1: השער (gateway/)
**קבצים:**
- `gateway/Api.js`, `gateway/appsscript.json`, `gateway/build.mjs`
- בדיקה: `tests/gateway.test.mjs`
- `gateway/build/` נכנס ל-.gitignore.

**ממשקים:**
- `doPost(e)`:
  - קלט: `{token, fn, args}`.
  - פלט: `{ok:true, data}` או `{ok:false, error, code}`.
  - code הוא אחד מ: `auth` (בלי כרטיס, כרטיס לא תקף, או לא חבר צוות), `fn` (פעולה לא מותרת), `err`.
- `authUser_(token)`: מחזיר שם מהלשונית "לוח - משתמשים", או זורק שגיאה. הבדיקה:
  - `GET /auth/v1/user`;
  - `GET /rest/v1/members?select=name&user_id=eq.<id>` – חייבת לחזור שורה אחת;
  - המייל נמצא בלשונית.
  - תוצאה נשמרת ב-CacheService ל-10 דקות, לפי SHA-256 של הכרטיס.
- `API_USER_`: משתנה גלובלי. `build.mjs` מוסיף בתחילת `requireUser_()` את השורה `if (API_USER_) return API_USER_;`, ומשנה את שם `doGet` ל-`doGet_app_`. אם אחת ההחלפות לא נמצאה – הבנייה נכשלת.
- הפעולות המותרות: getData, answerPending, saveClient, addRequest, hideItem, unhideItem, addTask.

**בדיקות** (טוענות את Api.js ב-node:vm עם תחליפים לשירותי גוגל):
- `rejects missing token`
- `rejects bad token` (auth מחזיר 401)
- `rejects non-member` (members ריק)
- `rejects email not in users tab`
- `rejects unknown fn`
- `runs allowed fn as user` (API_USER_ = 'רפאל', והפונקציה מקבלת את הארגומנטים)
- `caches verified token`

### משימה 2: מסכי לוח הבקרה באתר
**קבצים:**
- `src/control.js` – מועבר מ-Index.html. מחלקות עם קידומת `k-` ומזהים עם קידומת `k`, כדי שלא יתנגשו בעיצוב ובאירועים של האתר.
- `src/control-logic.js` – פונקציות טהורות: clients, waitingParts, stageKey, parseDate, toSheetDate.
- `src/control-demo.js` – נתוני דוגמה למצב ?demo.
- `control.css`.
- שינויים: `index.html` (קישור ל-css), `src/ui.js` (לשוניות, הצגה, מספר), `src/db.js` (`accessToken()`), `src/config.js` (`CONTROL_URL`), `sw.js` (קבצים חדשים במטמון).
- בדיקה: `tests/control-logic.test.mjs`.

**ממשקים:**
- `mountControl(root, {tab, call, toast, onCount})`.
- `call(fn, args)`:
  - מחזיר Promise עם data;
  - בשגיאת auth מרענן את הכרטיס ומנסה שוב פעם אחת.

**בדיקות:**
- `clients() מסנן לא רלוונטי ושורות ריקות`
- `waitingParts מחשב total לפי viewAs`
- `toSheetDate('2026-12-22') === '22.12.26'`
- `stageKey('יא - פגישה') > stageKey('י - ...')`

### משימה 3: העלאה ובדיקה אמיתית
- `clasp create` לפרויקט השער.
- `clasp push`, `clasp deploy`.
- אבינתן מאשר את ההרשאות פעם אחת.
- CONTROL_URL באתר, push לגיטהאב.
- בדיקה אמיתית: getData מחזיר נתונים; מענה ב"מחכה לך" נכתב לגיליון.
- בדיקה בדפדפן: מחשב, וגם 390 פיקסלים.

### משימה 4: תאריך ביצוע ומיון בלוח הבטחונות (בקשת אבינתן 20.12.2026)
**הבקשה:** "לעשות למעלה סינון… לפי תאריכי ביצוע… מה דחוף יותר, ובנוסף גם לפי קצב התקדמות… מי הכי התקדם ומי הכי פחות".
**קבצים:** `supabase/schema.sql` (מיגרציה), `src/logic.js`, `src/ui.js`, `src/demo-db.js`, `styles.css`, `tests/logic.test.mjs`.
**החלטות:**
- עמודה `clients.due_date date` (לא חובה). הרשאת עדכון לחברי הצוות בעמודה הזו. מוצגת ונערכת בחלון "עריכת לקוח" ובחלון "לקוח חדש".
- בכרטיס הלקוח מופיע "ביצוע: 22.12". אם התאריך עבר, הוא אדום. ב-CSV מתווספת עמודה.
- בורר מיון מעל הרשימה, והבחירה נשמרת במכשיר. האפשרויות:
  - "ברירת מחדל" – המיון של היום;
  - "תאריך ביצוע – הדחוף קודם" – בלי תאריך בסוף;
  - "התקדמות – מהגבוה לנמוך";
  - "התקדמות – מהנמוך לגבוה".
- `sortClients(list, progress, mode = 'default')`. שוויון נשבר לפי שם.
**בדיקות:**
- `sort by due puts earliest first and empty last`
- `sort by progress desc / asc`
- `default mode unchanged`
