# תוכנית: כפתור "הקם ליד" לביטוחים + סדר הרשימה (21.12.2026)

דרישות: PRD.md, R14–R19. ביקש ואישר: רפאל, בצ'אט עם Claude, 21.12.2026.

## מסד נתונים (מיגרציה insurance_lead_status)
- items: `ins_status` (null | requested | needs_id | sent), `ins_by` (שם מי שביקש), `ins_at`, `ins_note` (עד 200 תווים, למשל "בוט מגדל – חיים").
- הרשאת עדכון לצוות: ins_status, ins_note (ins_by/ins_at נקבעים בטריגר בשרת, כמו done_by).
- reminders: `kind` (manual | ins-alert | ins-followup), ברירת מחדל manual.
- טריגר: כשפריט מקבל וי → תזכורות ins-followup ממתינות שלו מתבטלות.
- קלוד (נוהל "ביטוחים") כותב דרך מחבר Supabase: מעדכן ins_status/ins_note, ומוסיף תזכורות ins-alert (עכשיו) ו-ins-followup (+3 ימי עבודה).

## אתר
- logic.js: `openFirst` (R14), `isInsuranceItem`, `insTag`, `addWorkdays`, `insWaiting`.
- ui.js: רשימה ב-openFirst; בשורת ביטוח: כפתור "הקם ליד" / תגית צבעונית; "בטל בקשה" בתפריט השורה; מעבר ללקוח מ"מחכה לך".
- control.js: חלק "ביטוחים" בראש "מחכה לך" (אדום קודם, אחר כך כתום) של מי שמוצג, ונספר במונה.
- db.js / demo-db.js: `setInsurance(id, status)`.
- styles.css: צבעי התגיות.

## נוהל
- `.claude\insurance\process.md` – שם קוד "ביטוחים", שלב אחר שלב.
- MASTER-PROCESS.md שלב 8.8 מפנה לנוהל. CLAUDE.md – שורת שם קוד.

## בדיקה
- בדיקות logic ב-Node (כשיש Node – במחשב הנייח).
- מצב הדגמה מקומי (?demo): כפתור, תגיות, ביטול, "מחכה לך", סדר.
- העלאה לאתר: מהמחשב הנייח (git push). במחשב של רפאל אין git.
