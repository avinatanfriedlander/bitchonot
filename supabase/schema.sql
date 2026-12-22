-- מסד הנתונים של לוח הבטחונות (פרידלנדר משכנתאות).
-- כל ההרשאות לפי הטבלה members: רק מי שהמייל שלו שם רואה נתונים.

create extension if not exists pgcrypto with schema extensions;

-- ===== טבלאות =====
create table public.members (
  email text primary key check (email = lower(email)),
  display_name text not null check (char_length(display_name) between 1 and 40),
  role text not null default 'staff' check (role in ('admin', 'staff'))
);

create table public.doc_templates (
  id uuid primary key default gen_random_uuid(),
  deal_type text not null,
  bank text not null,
  position int not null,
  title text not null check (char_length(title) between 1 and 200),
  optional boolean not null default false
);
create index doc_templates_combo on public.doc_templates (deal_type, bank, position);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 120),
  deal_type text not null check (deal_type in ('יד שנייה', 'יד שנייה – נכס לא רשום', 'מחיר למשתכן', 'דירה מקבלן')),
  bank text not null check (bank in ('לאומי', 'הפועלים', 'מזרחי טפחות', 'דיסקונט', 'הבינלאומי', 'מרכנתיל')),
  lawyer text check (char_length(lawyer) <= 80),
  notes text check (char_length(notes) <= 2000),
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  created_by text default lower(auth.jwt() ->> 'email')
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients (id) on delete cascade,
  position int not null,
  title text not null check (char_length(trim(title)) between 1 and 200),
  optional boolean not null default false,
  manual boolean not null default false,
  removed boolean not null default false,
  done boolean not null default false,
  done_by text,
  done_at timestamptz,
  note text check (char_length(note) <= 300)
);
create index items_client on public.items (client_id, position);

create table public.reminders (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.items (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete cascade,
  recipient text not null check (recipient in ('avinatan', 'rafael')),
  send_at timestamptz not null,
  text text not null check (char_length(trim(text)) between 1 and 500),
  status text not null default 'pending' check (status in ('pending', 'queued', 'sent', 'failed', 'cancelled')),
  queue_file text,
  queued_at timestamptz,
  created_by text default lower(auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);
create index reminders_due on public.reminders (status, send_at);
create index reminders_item on public.reminders (item_id);

create table public.bridge_tokens (token_hash text primary key);

-- ===== עזרים =====
create function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where email = lower(auth.jwt() ->> 'email'));
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where email = lower(auth.jwt() ->> 'email') and role = 'admin');
$$;

-- מי סימן ומתי: נקבע בשרת, לא בדפדפן
create function public.items_stamp_done() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.done is distinct from old.done then
    if new.done then
      new.done_at := now();
      new.done_by := coalesce((select display_name from public.members where email = lower(auth.jwt() ->> 'email')), 'לא ידוע');
    else
      new.done_at := null;
      new.done_by := null;
    end if;
  end if;
  return new;
end;
$$;
create trigger items_stamp_done before update on public.items
  for each row execute function public.items_stamp_done();

-- לקוח חדש + הרשימה שלו, בטרנזקציה אחת
create function public.create_client(p_name text, p_deal_type text, p_bank text, p_lawyer text, p_notes text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare new_id uuid;
begin
  insert into public.clients (name, deal_type, bank, lawyer, notes)
  values (trim(p_name), p_deal_type, p_bank, nullif(trim(p_lawyer), ''), nullif(trim(p_notes), ''))
  returning id into new_id;
  insert into public.items (client_id, position, title, optional)
  select new_id, t.position, t.title, t.optional
  from public.doc_templates t where t.deal_type = p_deal_type and t.bank = p_bank;
  return new_id;
end;
$$;

-- שמירת רשימה של צירוף אחד במסך טבלת הכללים (רק מנהל, לפי RLS)
create function public.save_templates(p_deal_type text, p_bank text, p_rows jsonb)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'רק מנהל יכול לשנות את טבלת הכללים'; end if;
  delete from public.doc_templates where deal_type = p_deal_type and bank = p_bank;
  insert into public.doc_templates (deal_type, bank, position, title, optional)
  select p_deal_type, p_bank, r.ord::int, trim(r.value ->> 'title'), coalesce((r.value ->> 'optional')::boolean, false)
  from jsonb_array_elements(p_rows) with ordinality as r(value, ord)
  where trim(coalesce(r.value ->> 'title', '')) <> '';
end;
$$;

-- ===== הגשר לתור הוואטסאפ (קוד גישה מוגבל) =====
create function public.bridge_check(p_token text) returns void
language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not exists (select 1 from public.bridge_tokens where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')) then
    raise exception 'bad token';
  end if;
end;
$$;

-- מושך תזכורות שהגיע זמנן ומסמן אותן "queued". UPDATE אחד = אותה תזכורת לא נמשכת פעמיים.
create function public.bridge_claim(p_token text)
returns table (id uuid, recipient text, text text, send_at timestamptz, client_name text)
language plpgsql security definer set search_path = public as $$
begin
  perform public.bridge_check(p_token);
  -- תזכורת שנמשכה ולא נכתבה לתור תוך 10 דקות חוזרת להמתנה
  update public.reminders r set status = 'pending', queued_at = null
   where r.status = 'queued' and r.queue_file is null and r.queued_at < now() - interval '10 minutes';
  return query
  with c as (
    update public.reminders r set status = 'queued', queued_at = now()
     where r.status = 'pending' and r.send_at <= now()
    returning r.id, r.recipient, r.text, r.send_at, r.client_id
  )
  select c.id, c.recipient, c.text, c.send_at, cl.name
  from c join public.clients cl on cl.id = c.client_id
  order by c.send_at;
end;
$$;

-- תזכורות שכבר נכתבו לתור ומחכות לדעת אם נשלחו
create function public.bridge_queued(p_token text)
returns table (id uuid, queue_file text)
language plpgsql security definer set search_path = public as $$
begin
  perform public.bridge_check(p_token);
  return query select r.id, r.queue_file from public.reminders r where r.status = 'queued' and r.queue_file is not null;
end;
$$;

create function public.bridge_report(p_token text, p_id uuid, p_status text, p_file text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.bridge_check(p_token);
  if p_status not in ('pending', 'queued', 'sent', 'failed') then raise exception 'bad status'; end if;
  update public.reminders
     set status = p_status,
         queue_file = case when p_status = 'pending' then null else coalesce(p_file, queue_file) end,
         queued_at = case when p_status = 'pending' then null else queued_at end
   where id = p_id and status <> 'cancelled';
end;
$$;

revoke execute on function public.bridge_check(text) from public, anon, authenticated;
revoke execute on function public.create_client(text, text, text, text, text) from public, anon;
revoke execute on function public.save_templates(text, text, jsonb) from public, anon;
revoke execute on function public.items_stamp_done() from public, anon, authenticated;
grant execute on function public.bridge_claim(text), public.bridge_queued(text), public.bridge_report(text, uuid, text, text) to anon;

-- ===== הרשאות (RLS) =====
alter table public.members enable row level security;
alter table public.doc_templates enable row level security;
alter table public.clients enable row level security;
alter table public.items enable row level security;
alter table public.reminders enable row level security;
alter table public.bridge_tokens enable row level security;

create policy members_read on public.members for select to authenticated using (public.is_member());
create policy members_admin on public.members for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy templates_read on public.doc_templates for select to authenticated using (public.is_member());
create policy templates_admin on public.doc_templates for all to authenticated using (public.is_admin()) with check (public.is_admin());

create policy clients_read on public.clients for select to authenticated using (public.is_member());
create policy clients_insert on public.clients for insert to authenticated with check (public.is_member());
create policy clients_update on public.clients for update to authenticated using (public.is_member()) with check (public.is_member());
create policy clients_delete on public.clients for delete to authenticated using (public.is_admin());

create policy items_read on public.items for select to authenticated using (public.is_member());
create policy items_insert on public.items for insert to authenticated with check (public.is_member());
create policy items_update on public.items for update to authenticated using (public.is_member()) with check (public.is_member());
create policy items_delete on public.items for delete to authenticated using (public.is_member() and manual);

create policy reminders_read on public.reminders for select to authenticated using (public.is_member());
create policy reminders_insert on public.reminders for insert to authenticated with check (public.is_member() and status = 'pending');
create policy reminders_update on public.reminders for update to authenticated using (public.is_member()) with check (public.is_member());

-- ===== עדכון בלייב =====
alter publication supabase_realtime add table public.clients, public.items, public.reminders;

-- ===== הידוק הרשאות לפונקציות (מיגרציה tighten_function_grants) =====
revoke execute on function public.is_member(), public.is_admin() from public, anon;
grant execute on function public.is_member(), public.is_admin() to authenticated;
revoke execute on function public.bridge_claim(text), public.bridge_queued(text), public.bridge_report(text, uuid, text, text) from public, authenticated;
grant execute on function public.bridge_claim(text), public.bridge_queued(text), public.bridge_report(text, uuid, text, text) to anon;

-- ===== מיגרציה bind_members_to_user_id_and_column_grants (20.12.2026, אחרי בדיקת קוד) =====
-- גישה לפי מזהה המשתמש (auth.uid) ולא לפי מייל: מי שנרשם עם מייל של איש צוות לא מקבל גישה.
-- איש צוות חדש: מוסיפים שורה ל-members, ואחרי שנרשם מקשרים: update members set user_id = <id> where email = ...
alter table public.members add column user_id uuid unique references auth.users (id) on delete set null;
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where user_id = auth.uid());
$$;
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members where user_id = auth.uid() and role = 'admin');
$$;
create or replace function public.items_stamp_done() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.done is distinct from old.done then
    if new.done then
      new.done_at := now();
      new.done_by := coalesce((select display_name from public.members where user_id = auth.uid()), 'לא ידוע');
    else
      new.done_at := null;
      new.done_by := null;
    end if;
  else
    new.done_at := old.done_at;
    new.done_by := old.done_by;
  end if;
  return new;
end;
$$;
revoke update on public.items from authenticated, anon;
grant update (done, removed, note) on public.items to authenticated;
revoke update on public.clients from authenticated, anon;
grant update (name, deal_type, bank, lawyer, notes, archived) on public.clients to authenticated;
revoke update on public.reminders from authenticated, anon;
grant update (status) on public.reminders to authenticated;
drop policy reminders_update on public.reminders;
create policy reminders_update on public.reminders for update to authenticated
  using (public.is_member() and status = 'pending')
  with check (public.is_member() and status = 'cancelled');
-- ===== מיגרציה new_deal_types_and_staff_rules (20.12.2026) =====
-- שני סוגי עסקה חדשים, ועריכת טבלת הכללים גם לרפאל (כל איש צוות)
alter table public.clients drop constraint clients_deal_type_check;
alter table public.clients add constraint clients_deal_type_check check (deal_type in ('יד שנייה', 'יד שנייה – נכס לא רשום', 'מחיר למשתכן', 'דירה מקבלן', 'קרקע / בנייה עצמית', 'הלוואה לכל מטרה'));
drop policy templates_admin on public.doc_templates;
create policy templates_write on public.doc_templates for all to authenticated using (public.is_member()) with check (public.is_member());
create or replace function public.save_templates(p_deal_type text, p_bank text, p_rows jsonb)
returns void language plpgsql security invoker set search_path = public as $$
begin
  if not public.is_member() then raise exception 'אין הרשאה לשנות את טבלת הכללים'; end if;
  delete from public.doc_templates where deal_type = p_deal_type and bank = p_bank;
  insert into public.doc_templates (deal_type, bank, position, title, optional)
  select p_deal_type, p_bank, r.ord::int, trim(r.value ->> 'title'), coalesce((r.value ->> 'optional')::boolean, false)
  from jsonb_array_elements(p_rows) with ordinality as r(value, ord)
  where trim(coalesce(r.value ->> 'title', '')) <> '';
end;
$$;
insert into public.doc_templates (deal_type, bank, position, title, optional) values
('קרקע / בנייה עצמית', 'לאומי', 1, 'דמי פתיחת תיק / משכון / עיון', false),
('קרקע / בנייה עצמית', 'לאומי', 2, 'ביטוח חיים', false),
('קרקע / בנייה עצמית', 'לאומי', 3, 'שמאות (לבקש מעו״ד מסמכים)', false),
('קרקע / בנייה עצמית', 'לאומי', 4, 'תאריך הוראת קבע (1/10/15)', false),
('קרקע / בנייה עצמית', 'לאומי', 5, 'מש״ח', false),
('קרקע / בנייה עצמית', 'לאומי', 6, 'הצהרה על מש״ח', true),
('קרקע / בנייה עצמית', 'לאומי', 7, 'חשבון נאמנות + אסמכתא', true),
('קרקע / בנייה עצמית', 'לאומי', 8, 'אישור על חשבון הון עצמי', false),
('קרקע / בנייה עצמית', 'לאומי', 9, 'ייפוי כוח נוטריוני / בלתי חוזר + אימות', false),
('קרקע / בנייה עצמית', 'לאומי', 10, 'כתב התחייבות / התחייבות לרישום משכנתא', false),
('קרקע / בנייה עצמית', 'לאומי', 11, 'בקשה לרישום הערת אזהרה לטובת הבנק', false),
('קרקע / בנייה עצמית', 'לאומי', 12, 'ויתור/הסכמת בן או בת זוג (מוכר/קונה)', true),
('קרקע / בנייה עצמית', 'לאומי', 13, 'דיווח מס רכישה', false),
('קרקע / בנייה עצמית', 'לאומי', 14, 'הצהרת מוכרים מס שבח', true),
('קרקע / בנייה עצמית', 'לאומי', 15, 'אישור תשלום מס שבח', true),
('קרקע / בנייה עצמית', 'לאומי', 16, 'אישור ניהול חשבון מוכרים', true),
('קרקע / בנייה עצמית', 'לאומי', 17, 'ת״ז מוכרים עם ספח פתוח', true),
('קרקע / בנייה עצמית', 'לאומי', 18, 'הוראה בלתי חוזרת – חשבון לתשלום המשכנתא', true),
('קרקע / בנייה עצמית', 'לאומי', 19, 'פתיחת חשבון (במידת הצורך)', true),
('קרקע / בנייה עצמית', 'לאומי', 20, 'אישור זכויות / הסכם חכירה רמ״י', false),
('קרקע / בנייה עצמית', 'לאומי', 21, 'היתר בנייה ותוכנית הגשה', false),
('קרקע / בנייה עצמית', 'לאומי', 22, 'אסמכתא לתשלום ממקורות עצמיים', false),
('קרקע / בנייה עצמית', 'לאומי', 23, 'פתיחת חשבון צל', true),
('קרקע / בנייה עצמית', 'הפועלים', 1, 'דמי פתיחת תיק / משכון / עיון', false),
('קרקע / בנייה עצמית', 'הפועלים', 2, 'ביטוח חיים', false),
('קרקע / בנייה עצמית', 'הפועלים', 3, 'שמאות (לבקש מעו״ד מסמכים)', false),
('קרקע / בנייה עצמית', 'הפועלים', 4, 'הקמת הרשאה לחיוב + תאריך חיוב', false),
('קרקע / בנייה עצמית', 'הפועלים', 5, 'מש״ח', false),
('קרקע / בנייה עצמית', 'הפועלים', 6, 'הצהרה על מש״ח', true),
('קרקע / בנייה עצמית', 'הפועלים', 7, 'חשבון נאמנות + אסמכתא', true),
('קרקע / בנייה עצמית', 'הפועלים', 8, 'אישור על חשבון הון עצמי', false),
('קרקע / בנייה עצמית', 'הפועלים', 9, 'ייפוי כוח נוטריוני / בלתי חוזר + אימות', false),
('קרקע / בנייה עצמית', 'הפועלים', 10, 'כתב התחייבות / התחייבות לרישום משכנתא', false),
('קרקע / בנייה עצמית', 'הפועלים', 11, 'בקשה לרישום הערת אזהרה לטובת הבנק', false),
('קרקע / בנייה עצמית', 'הפועלים', 12, 'ויתור/הסכמת בן או בת זוג (מוכר/קונה)', true),
('קרקע / בנייה עצמית', 'הפועלים', 13, 'תצהיר דירה יחידה', false),
('קרקע / בנייה עצמית', 'הפועלים', 14, 'דיווח מס רכישה', false),
('קרקע / בנייה עצמית', 'הפועלים', 15, 'הצהרת מוכרים מס שבח', true),
('קרקע / בנייה עצמית', 'הפועלים', 16, 'אישור תשלום מס שבח', true),
('קרקע / בנייה עצמית', 'הפועלים', 17, 'אישור ניהול חשבון מוכרים', true),
('קרקע / בנייה עצמית', 'הפועלים', 18, 'ת״ז מוכרים עם ספח פתוח', true),
('קרקע / בנייה עצמית', 'הפועלים', 19, 'הוראה בלתי חוזרת – חשבון לתשלום המשכנתא', true),
('קרקע / בנייה עצמית', 'הפועלים', 20, 'פתיחת חשבון (במידת הצורך)', true),
('קרקע / בנייה עצמית', 'הפועלים', 21, 'אישור זכויות / הסכם חכירה רמ״י', false),
('קרקע / בנייה עצמית', 'הפועלים', 22, 'היתר בנייה ותוכנית הגשה', false),
('קרקע / בנייה עצמית', 'הפועלים', 23, 'אסמכתא לתשלום ממקורות עצמיים', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 1, 'דמי פתיחת תיק / משכון / עיון', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 2, 'ביטוח חיים', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 3, 'שמאות (לבקש מעו״ד מסמכים)', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 4, 'הקמת הרשאה לחיוב (קוד 704) + תאריך חיוב', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 5, 'מש״ח', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 6, 'הצהרה על מש״ח', true),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 7, 'חשבון נאמנות + אסמכתא', true),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 8, 'אישור על חשבון הון עצמי', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 9, 'ייפוי כוח נוטריוני / בלתי חוזר + אימות', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 10, 'כתב התחייבות / התחייבות לרישום משכנתא', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 11, 'בקשה לרישום הערת אזהרה לטובת הבנק', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 12, 'ויתור/הסכמת בן או בת זוג (מוכר/קונה)', true),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 13, 'תצהיר דירה יחידה', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 14, 'דיווח מס רכישה', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 15, 'אישור תשלום מס שבח', true),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 16, 'אישור ניהול חשבון מוכרים', true),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 17, 'ת״ז מוכרים עם ספח פתוח', true),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 18, 'הוראה בלתי חוזרת – חשבון לתשלום המשכנתא', true),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 19, 'פתיחת חשבון (במידת הצורך)', true),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 20, 'אישור זכויות / הסכם חכירה רמ״י', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 21, 'היתר בנייה ותוכנית הגשה', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 22, 'אסמכתא לתשלום ממקורות עצמיים', false),
('קרקע / בנייה עצמית', 'מזרחי טפחות', 23, 'אישור עירייה (אם מעבירים את כל הכספים)', false),
('קרקע / בנייה עצמית', 'דיסקונט', 1, 'דמי פתיחת תיק / משכון / עיון', false),
('קרקע / בנייה עצמית', 'דיסקונט', 2, 'ביטוח חיים', false),
('קרקע / בנייה עצמית', 'דיסקונט', 3, 'שמאות (לבקש מעו״ד מסמכים)', false),
('קרקע / בנייה עצמית', 'דיסקונט', 4, 'הקמת הרשאה לחיוב + תאריך חיוב', false),
('קרקע / בנייה עצמית', 'דיסקונט', 5, 'מש״ח', false),
('קרקע / בנייה עצמית', 'דיסקונט', 6, 'הצהרה על מש״ח', true),
('קרקע / בנייה עצמית', 'דיסקונט', 7, 'חשבון נאמנות + אסמכתא', true),
('קרקע / בנייה עצמית', 'דיסקונט', 8, 'אישור על חשבון הון עצמי', false),
('קרקע / בנייה עצמית', 'דיסקונט', 9, 'ייפוי כוח נוטריוני / בלתי חוזר + אימות', false),
('קרקע / בנייה עצמית', 'דיסקונט', 10, 'כתב התחייבות / התחייבות לרישום משכנתא', false),
('קרקע / בנייה עצמית', 'דיסקונט', 11, 'בקשה לרישום הערת אזהרה לטובת הבנק', false),
('קרקע / בנייה עצמית', 'דיסקונט', 12, 'ויתור/הסכמת בן או בת זוג (מוכר/קונה)', true),
('קרקע / בנייה עצמית', 'דיסקונט', 13, 'תצהיר דירה יחידה', false),
('קרקע / בנייה עצמית', 'דיסקונט', 14, 'דיווח מס רכישה', false),
('קרקע / בנייה עצמית', 'דיסקונט', 15, 'הצהרת מוכרים מס שבח', true),
('קרקע / בנייה עצמית', 'דיסקונט', 16, 'אישור תשלום מס שבח', true),
('קרקע / בנייה עצמית', 'דיסקונט', 17, 'אישור ניהול חשבון מוכרים', true),
('קרקע / בנייה עצמית', 'דיסקונט', 18, 'ת״ז מוכרים עם ספח פתוח', true),
('קרקע / בנייה עצמית', 'דיסקונט', 19, 'הוראה בלתי חוזרת – חשבון לתשלום המשכנתא', true),
('קרקע / בנייה עצמית', 'דיסקונט', 20, 'פתיחת חשבון (במידת הצורך)', true),
('קרקע / בנייה עצמית', 'דיסקונט', 21, 'אישור זכויות / הסכם חכירה רמ״י', false),
('קרקע / בנייה עצמית', 'דיסקונט', 22, 'היתר בנייה ותוכנית הגשה', false),
('קרקע / בנייה עצמית', 'דיסקונט', 23, 'אסמכתא לתשלום ממקורות עצמיים', false),
('קרקע / בנייה עצמית', 'דיסקונט', 24, 'דוחות עיון רוכשים', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 1, 'דמי פתיחת תיק / משכון / עיון', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 2, 'ביטוח חיים', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 3, 'שמאות (לבקש מעו״ד מסמכים)', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 4, 'הקמת הרשאה לחיוב + תאריך חיוב', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 5, 'מש״ח', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 6, 'הצהרה על מש״ח', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 7, 'חשבון נאמנות + אסמכתא', true),
('קרקע / בנייה עצמית', 'הבינלאומי', 8, 'אישור על חשבון הון עצמי', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 9, 'ייפוי כוח נוטריוני / בלתי חוזר + אימות', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 10, 'כתב התחייבות / התחייבות לרישום משכנתא', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 11, 'בקשה לרישום הערת אזהרה לטובת הבנק', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 12, 'ויתור/הסכמת בן או בת זוג (מוכר/קונה)', true),
('קרקע / בנייה עצמית', 'הבינלאומי', 13, 'תצהיר דירה יחידה', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 14, 'דיווח מס רכישה', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 15, 'הצהרת מוכרים מס שבח', true),
('קרקע / בנייה עצמית', 'הבינלאומי', 16, 'אישור תשלום מס שבח', true),
('קרקע / בנייה עצמית', 'הבינלאומי', 17, 'אישור ניהול חשבון מוכרים', true),
('קרקע / בנייה עצמית', 'הבינלאומי', 18, 'ת״ז מוכרים עם ספח פתוח', true),
('קרקע / בנייה עצמית', 'הבינלאומי', 19, 'הוראה בלתי חוזרת – חשבון לתשלום המשכנתא', true),
('קרקע / בנייה עצמית', 'הבינלאומי', 20, 'פתיחת חשבון (במידת הצורך)', true),
('קרקע / בנייה עצמית', 'הבינלאומי', 21, 'אישור זכויות / הסכם חכירה רמ״י', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 22, 'היתר בנייה ותוכנית הגשה', false),
('קרקע / בנייה עצמית', 'הבינלאומי', 23, 'אסמכתא לתשלום ממקורות עצמיים', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 1, 'דמי פתיחת תיק / משכון / עיון', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 2, 'ביטוח חיים', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 3, 'שמאות (לבקש מעו״ד מסמכים)', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 4, 'הקמת הרשאה לחיוב + תאריך חיוב', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 5, 'מש״ח', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 6, 'הצהרה על מש״ח', true),
('קרקע / בנייה עצמית', 'מרכנתיל', 7, 'חשבון נאמנות + אסמכתא', true),
('קרקע / בנייה עצמית', 'מרכנתיל', 8, 'אישור על חשבון הון עצמי', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 9, 'ייפוי כוח נוטריוני / בלתי חוזר + אימות', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 10, 'כתב התחייבות / התחייבות לרישום משכנתא', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 11, 'בקשה לרישום הערת אזהרה לטובת הבנק', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 12, 'ויתור/הסכמת בן או בת זוג (מוכר/קונה)', true),
('קרקע / בנייה עצמית', 'מרכנתיל', 13, 'תצהיר דירה יחידה', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 14, 'דיווח מס רכישה', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 15, 'הצהרת מוכרים מס שבח', true),
('קרקע / בנייה עצמית', 'מרכנתיל', 16, 'אישור תשלום מס שבח', true),
('קרקע / בנייה עצמית', 'מרכנתיל', 17, 'אישור ניהול חשבון מוכרים', true),
('קרקע / בנייה עצמית', 'מרכנתיל', 18, 'ת״ז מוכרים עם ספח פתוח', true),
('קרקע / בנייה עצמית', 'מרכנתיל', 19, 'הוראה בלתי חוזרת – חשבון לתשלום המשכנתא', true),
('קרקע / בנייה עצמית', 'מרכנתיל', 20, 'פתיחת חשבון (במידת הצורך)', true),
('קרקע / בנייה עצמית', 'מרכנתיל', 21, 'אישור זכויות / הסכם חכירה רמ״י', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 22, 'היתר בנייה ותוכנית הגשה', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 23, 'אסמכתא לתשלום ממקורות עצמיים', false),
('קרקע / בנייה עצמית', 'מרכנתיל', 24, 'דוחות עיון רוכשים (הבנק מוציא ללקוחות)', false),
('הלוואה לכל מטרה', 'לאומי', 1, 'דמי פתיחת תיק / משכון / עיון', false),
('הלוואה לכל מטרה', 'לאומי', 2, 'ביטוח חיים', false),
('הלוואה לכל מטרה', 'לאומי', 3, 'ביטוח מבנה לפי ערך כינון', false),
('הלוואה לכל מטרה', 'לאומי', 4, 'שמאות (לבקש מעו״ד מסמכים)', false),
('הלוואה לכל מטרה', 'לאומי', 5, 'תאריך הוראת קבע (1/10/15)', false),
('הלוואה לכל מטרה', 'לאומי', 6, 'ייפוי כוח נוטריוני / בלתי חוזר + אימות', false),
('הלוואה לכל מטרה', 'לאומי', 7, 'שליחת אישור רישום + נסח לאחר רישום', false),
('הלוואה לכל מטרה', 'לאומי', 8, 'ויתור/הסכמת בן או בת זוג (מוכר/קונה)', true),
('הלוואה לכל מטרה', 'לאומי', 9, 'פתיחת חשבון (במידת הצורך)', true),
('הלוואה לכל מטרה', 'לאומי', 10, 'נסח טאבו עדכני', false),
('הלוואה לכל מטרה', 'לאומי', 11, 'חוזה שיפוץ / הצעת מחיר חתומה', false),
('הלוואה לכל מטרה', 'לאומי', 12, 'פתיחת חשבון צל', true),
('הלוואה לכל מטרה', 'הפועלים', 1, 'דמי פתיחת תיק / משכון / עיון', false),
('הלוואה לכל מטרה', 'הפועלים', 2, 'ביטוח חיים', false),
('הלוואה לכל מטרה', 'הפועלים', 3, 'ביטוח מבנה לפי ערך כינון', false),
('הלוואה לכל מטרה', 'הפועלים', 4, 'שמאות (לבקש מעו״ד מסמכים)', false),
('הלוואה לכל מטרה', 'הפועלים', 5, 'הקמת הרשאה לחיוב + תאריך חיוב', false),
('הלוואה לכל מטרה', 'הפועלים', 6, 'ייפוי כוח נוטריוני / בלתי חוזר + אימות', false),
('הלוואה לכל מטרה', 'הפועלים', 7, 'שליחת אישור רישום + נסח לאחר רישום', false),
('הלוואה לכל מטרה', 'הפועלים', 8, 'ויתור/הסכמת בן או בת זוג (מוכר/קונה)', true),
('הלוואה לכל מטרה', 'הפועלים', 9, 'פתיחת חשבון (במידת הצורך)', true),
('הלוואה לכל מטרה', 'הפועלים', 10, 'נסח טאבו עדכני', false),
('הלוואה לכל מטרה', 'הפועלים', 11, 'חוזה שיפוץ / הצעת מחיר חתומה', false),
('הלוואה לכל מטרה', 'מזרחי טפחות', 1, 'דמי פתיחת תיק / משכון / עיון', false),
('הלוואה לכל מטרה', 'מזרחי טפחות', 2, 'ביטוח חיים', false),
('הלוואה לכל מטרה', 'מזרחי טפחות', 3, 'ביטוח מבנה לפי ערך כינון', false),
('הלוואה לכל מטרה', 'מזרחי טפחות', 4, 'שמאות (לבקש מעו״ד מסמכים)', false),
('הלוואה לכל מטרה', 'מזרחי טפחות', 5, 'הקמת הרשאה לחיוב (קוד 704) + תאריך חיוב', false),
('הלוואה לכל מטרה', 'מזרחי טפחות', 6, 'ייפוי כוח נוטריוני / בלתי חוזר + אימות', false),
('הלוואה לכל מטרה', 'מזרחי טפחות', 7, 'שליחת אישור רישום + נסח לאחר רישום', false),
('הלוואה לכל מטרה', 'מזרחי טפחות', 8, 'ויתור/הסכמת בן או בת זוג (מוכר/קונה)', true),
('הלוואה לכל מטרה', 'מזרחי טפחות', 9, 'פתיחת חשבון (במידת הצורך)', true),
('הלוואה לכל מטרה', 'מזרחי טפחות', 10, 'נסח טאבו עדכני', false),
('הלוואה לכל מטרה', 'מזרחי טפחות', 11, 'חוזה שיפוץ / הצעת מחיר חתומה', false),
('הלוואה לכל מטרה', 'מזרחי טפחות', 12, 'אישור עירייה (אם מעבירים את כל הכספים)', false),
('הלוואה לכל מטרה', 'דיסקונט', 1, 'דמי פתיחת תיק / משכון / עיון', false),
('הלוואה לכל מטרה', 'דיסקונט', 2, 'ביטוח חיים', false),
('הלוואה לכל מטרה', 'דיסקונט', 3, 'ביטוח מבנה לפי ערך כינון', false),
('הלוואה לכל מטרה', 'דיסקונט', 4, 'שמאות (לבקש מעו״ד מסמכים)', false),
('הלוואה לכל מטרה', 'דיסקונט', 5, 'הקמת הרשאה לחיוב + תאריך חיוב', false),
('הלוואה לכל מטרה', 'דיסקונט', 6, 'ייפוי כוח נוטריוני / בלתי חוזר + אימות', false),
('הלוואה לכל מטרה', 'דיסקונט', 7, 'שליחת אישור רישום + נסח לאחר רישום', false),
('הלוואה לכל מטרה', 'דיסקונט', 8, 'ויתור/הסכמת בן או בת זוג (מוכר/קונה)', true),
('הלוואה לכל מטרה', 'דיסקונט', 9, 'פתיחת חשבון (במידת הצורך)', true),
('הלוואה לכל מטרה', 'דיסקונט', 10, 'נסח טאבו עדכני', false),
('הלוואה לכל מטרה', 'דיסקונט', 11, 'חוזה שיפוץ / הצעת מחיר חתומה', false),
('הלוואה לכל מטרה', 'דיסקונט', 12, 'דוחות עיון רוכשים', false),
('הלוואה לכל מטרה', 'הבינלאומי', 1, 'דמי פתיחת תיק / משכון / עיון', false),
('הלוואה לכל מטרה', 'הבינלאומי', 2, 'ביטוח חיים', false),
('הלוואה לכל מטרה', 'הבינלאומי', 3, 'ביטוח מבנה לפי ערך כינון', false),
('הלוואה לכל מטרה', 'הבינלאומי', 4, 'שמאות (לבקש מעו״ד מסמכים)', false),
('הלוואה לכל מטרה', 'הבינלאומי', 5, 'הקמת הרשאה לחיוב + תאריך חיוב', false),
('הלוואה לכל מטרה', 'הבינלאומי', 6, 'ייפוי כוח נוטריוני / בלתי חוזר + אימות', false),
('הלוואה לכל מטרה', 'הבינלאומי', 7, 'שליחת אישור רישום + נסח לאחר רישום', false),
('הלוואה לכל מטרה', 'הבינלאומי', 8, 'ויתור/הסכמת בן או בת זוג (מוכר/קונה)', true),
('הלוואה לכל מטרה', 'הבינלאומי', 9, 'פתיחת חשבון (במידת הצורך)', true),
('הלוואה לכל מטרה', 'הבינלאומי', 10, 'נסח טאבו עדכני', false),
('הלוואה לכל מטרה', 'הבינלאומי', 11, 'חוזה שיפוץ / הצעת מחיר חתומה', false),
('הלוואה לכל מטרה', 'מרכנתיל', 1, 'דמי פתיחת תיק / משכון / עיון', false),
('הלוואה לכל מטרה', 'מרכנתיל', 2, 'ביטוח חיים', false),
('הלוואה לכל מטרה', 'מרכנתיל', 3, 'ביטוח מבנה לפי ערך כינון', false),
('הלוואה לכל מטרה', 'מרכנתיל', 4, 'שמאות (לבקש מעו״ד מסמכים)', false),
('הלוואה לכל מטרה', 'מרכנתיל', 5, 'הקמת הרשאה לחיוב + תאריך חיוב', false),
('הלוואה לכל מטרה', 'מרכנתיל', 6, 'ייפוי כוח נוטריוני / בלתי חוזר + אימות', false),
('הלוואה לכל מטרה', 'מרכנתיל', 7, 'שליחת אישור רישום + נסח לאחר רישום', false),
('הלוואה לכל מטרה', 'מרכנתיל', 8, 'ויתור/הסכמת בן או בת זוג (מוכר/קונה)', true),
('הלוואה לכל מטרה', 'מרכנתיל', 9, 'פתיחת חשבון (במידת הצורך)', true),
('הלוואה לכל מטרה', 'מרכנתיל', 10, 'נסח טאבו עדכני', false),
('הלוואה לכל מטרה', 'מרכנתיל', 11, 'חוזה שיפוץ / הצעת מחיר חתומה', false),
('הלוואה לכל מטרה', 'מרכנתיל', 12, 'דוחות עיון רוכשים (הבנק מוציא ללקוחות)', false);

-- ===== מיגרציה: client_due_date (20.12.2026) =====
-- תאריך ביצוע לכל לקוח (לא חובה), למיון "הדחוף קודם". חברי הצוות יכולים לעדכן אותו.
alter table public.clients add column if not exists due_date date;
grant update (due_date) on public.clients to authenticated;

-- ===== מיגרציה insurance_lead_status (21.12.2026, רפאל) =====
-- כפתור "הקם ליד" לביטוחים: מצב הבקשה על הפריט, וסוג לתזכורות (התראה / מעקב אחרי 3 ימים).
alter table public.items
  add column if not exists ins_status text check (ins_status in ('requested', 'needs_id', 'sent')),
  add column if not exists ins_by text check (char_length(ins_by) <= 40),
  add column if not exists ins_at timestamptz,
  add column if not exists ins_note text check (char_length(ins_note) <= 200);
alter table public.reminders
  add column if not exists kind text not null default 'manual' check (kind in ('manual', 'ins-alert', 'ins-followup'));

-- מי ביקש ומתי – נקבע בשרת. מהאתר אפשר רק לבקש (requested) או לבטל (ריק). קלוד (מחבר השרת) מעדכן את שאר המצבים.
create or replace function public.items_stamp_ins() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.ins_status is distinct from old.ins_status then
    new.ins_at := case when new.ins_status is null then null else now() end;
    if auth.uid() is not null then
      if new.ins_status is not null and new.ins_status <> 'requested' then
        raise exception 'מהאתר אפשר רק לבקש ליד או לבטל בקשה';
      end if;
      if new.ins_status = 'requested' then
        new.ins_by := coalesce((select display_name from public.members where user_id = auth.uid()), 'לא ידוע');
        new.ins_note := null;
      else
        new.ins_by := null; new.ins_note := null;
      end if;
    end if;
  elsif auth.uid() is not null then
    new.ins_at := old.ins_at; new.ins_by := old.ins_by; new.ins_note := old.ins_note;
  end if;
  return new;
end;
$$;
create trigger items_stamp_ins before update on public.items
  for each row execute function public.items_stamp_ins();

-- וי על הפריט → תזכורת המעקב מתבטלת. ביטול בקשה → כל תזכורות הביטוח הממתינות שלו מתבטלות.
create or replace function public.items_ins_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.done and not old.done then
    update public.reminders set status = 'cancelled'
     where item_id = new.id and kind = 'ins-followup' and status = 'pending';
  end if;
  if new.ins_status is null and old.ins_status is not null then
    update public.reminders set status = 'cancelled'
     where item_id = new.id and kind in ('ins-alert', 'ins-followup') and status = 'pending';
  end if;
  return null;
end;
$$;
create trigger items_ins_cleanup after update on public.items
  for each row execute function public.items_ins_cleanup();

revoke execute on function public.items_stamp_ins(), public.items_ins_cleanup() from public, anon, authenticated;
grant update (ins_status) on public.items to authenticated;

-- ===== חתימה ירוקה מהלוח (רפאל 21.12.2026), migrations: sign_request_status + sign_followup_reminder =====
-- ins_status מקבל גם 'ready' (קלוד הכין טיוטה בחתימה ירוקה). מהאתר מותר גם ready -> sent ("שלחתי ללקוחות").
-- אחרי sent בשורת "תשלומים המגיעים לנו…": תזכורת ins-followup אחת, 2 ימי עבודה (א'-ה') ב-09:00 שעון ישראל, למי שביקש.
-- הגרסה החיה של הפונקציות: items_stamp_ins, items_ins_cleanup (ראו במסד, pg_get_functiondef).
alter table public.items drop constraint if exists items_ins_status_check;
alter table public.items add constraint items_ins_status_check check (ins_status in ('requested','needs_id','ready','sent'));

-- ===== על מי זה עכשיו + תוקף אישור עקרוני (רפאל 21.12.2026, PRD R21, R24) – מיגרציה owner_and_approval_expiry =====
alter table public.items add column if not exists owner text
  check (owner in ('לקוח', 'עו״ד', 'קבלן', 'בנקאי', 'רפאל', 'אבינתן'));
grant update (owner) on public.items to authenticated;
alter table public.clients add column if not exists approval_until date;
grant update (approval_until) on public.clients to authenticated;
-- תזכורת ברמת לקוח (לא שייכת לשורה)
alter table public.reminders alter column item_id drop not null;
alter table public.reminders drop constraint if exists reminders_kind_check;
alter table public.reminders add constraint reminders_kind_check
  check (kind in ('manual', 'ins-alert', 'ins-followup', 'approval-expiry'));
-- כל שינוי בתוקף: מבטל תזכורת קודמת ויוצר אחת לרפאל, 10 ימים לפני ב-09:00 (אם כבר עבר – בעוד 2 דקות). פג / ארכיון / ריק → בלי תזכורת.
create or replace function public.clients_approval_reminder()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare at_ timestamptz; left_ int;
begin
  if tg_op = 'UPDATE' and new.approval_until is not distinct from old.approval_until
     and new.archived = old.archived then
    return null;
  end if;
  update public.reminders set status = 'cancelled'
   where client_id = new.id and kind = 'approval-expiry' and status = 'pending';
  if new.approval_until is null or new.archived
     or new.approval_until < (now() at time zone 'Asia/Jerusalem')::date then
    return null;
  end if;
  at_ := ((new.approval_until - 10) + time '09:00') at time zone 'Asia/Jerusalem';
  if at_ < now() then at_ := now() + interval '2 minutes'; end if;
  left_ := new.approval_until - (at_ at time zone 'Asia/Jerusalem')::date;
  insert into public.reminders (item_id, client_id, recipient, send_at, text, kind, created_by)
  values (null, new.id, 'rafael', at_,
    'תזכורת: ' || new.name || ' – האישור העקרוני בתוקף עד ' || to_char(new.approval_until, 'DD.MM.YY') ||
    case when left_ > 0 then ' (עוד ' || left_ || ' ימים)' else ' (היום)' end ||
    '. לבדוק ריביות / לבקש חידוש מהבנקאי.',
    'approval-expiry', 'claude');
  return null;
end;
$function$;
revoke all on function public.clients_approval_reminder() from public, anon, authenticated;
drop trigger if exists clients_approval_reminder on public.clients;
create trigger clients_approval_reminder after insert or update on public.clients
  for each row execute function public.clients_approval_reminder();

-- ===== גרירת משימות לפי חשיבות (רפאל 22.12.2026, PRD R28) – מיגרציה reorder_items =====
-- p_ids = המשימות שהוזזו, בסדר החדש. הן מתחלקות במקומות שכבר היו להן, וכל שאר השורות נשארות במקומן.
create or replace function public.reorder_items(p_client uuid, p_ids uuid[])
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.is_member() then raise exception 'not-allowed'; end if;
  perform 1 from public.items where client_id = p_client order by id for update;
  with moved as (
    select i.id, row_number() over (order by min(u.ord)) k
    from unnest(p_ids) with ordinality u(id, ord)
    join public.items i on i.id = u.id and i.client_id = p_client
    group by i.id
  ), cur as (
    select id, row_number() over (order by position, id) rn from public.items where client_id = p_client
  ), slots as (
    select c.rn, row_number() over (order by c.rn) k from cur c join moved m on m.id = c.id
  ), target as (
    select m.id, s.rn from moved m join slots s on s.k = m.k
    union all
    select c.id, c.rn from cur c where not exists (select 1 from moved m where m.id = c.id)
  )
  update public.items i set position = t.rn from target t where t.id = i.id and i.position is distinct from t.rn;
end;
$$;
revoke execute on function public.reorder_items(uuid, uuid[]) from public, anon;
grant execute on function public.reorder_items(uuid, uuid[]) to authenticated;

-- ===== תגית "אצל רמ״י" (רפאל 22.12.2026, PRD R21) – מיגרציה owner_add_rmi =====
alter table public.items drop constraint items_owner_check;
alter table public.items add constraint items_owner_check check (owner in ('לקוח', 'עו״ד', 'קבלן', 'רמ״י', 'בנקאי', 'רפאל', 'אבינתן'));

-- ===== הוזמנה תעודת זכאות -> נפתחת "קבלת תעודת זכאות" (רפאל 22.12.2026, PRD R29) – מיגרציה eligibility_receipt_auto_open =====
create or replace function public.items_eligibility_receipt()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  auto_note constant text := 'התעודה הוזמנה. לבדוק מול הבנק אם הגיעה';
  r public.items;
begin
  select * into r from public.items
   where client_id = new.client_id and title like 'קבלת תעודת זכאות%'
   order by removed, position limit 1;
  if new.done and not new.removed then
    if r.id is null then
      update public.items set position = position + 1
       where client_id = new.client_id and position > new.position;
      insert into public.items (client_id, position, title, owner, note)
      values (new.client_id, new.position + 1, 'קבלת תעודת זכאות – המשרד מול הבנקאי', 'בנקאי', auto_note);
    elsif r.removed then
      update public.items set removed = false, note = coalesce(note, auto_note), owner = coalesce(owner, 'בנקאי') where id = r.id;
    end if;
  elsif not new.done and r.id is not null and not r.done and not r.removed and r.note = auto_note then
    -- הסימון בוטל: מסתירים רק שורה שנפתחה כאן ואיש לא נגע בה
    update public.items set removed = true where id = r.id;
  end if;
  return null;
end;
$function$;
revoke all on function public.items_eligibility_receipt() from public, anon, authenticated;
create trigger items_eligibility_receipt_upd after update on public.items for each row
  when (new.title like 'הזמנת תעודת זכאות%' and new.done is distinct from old.done)
  execute function public.items_eligibility_receipt();
create trigger items_eligibility_receipt_ins after insert on public.items for each row
  when (new.title like 'הזמנת תעודת זכאות%' and new.done)
  execute function public.items_eligibility_receipt();

-- ===== מסמך שדורש עורך דין + "איך חותמים?" (רפאל 22.12.2026, PRD R30) =====
create or replace function public.signed_at_branch(p_note text) returns boolean language sql immutable set search_path to '' as $$
  -- הבחירה "עו״ד של הלקוח" בכפתור "איך חותמים?" גוברת על הערה ישנה שמזכירה סניף
  select coalesce(p_note, '') like '%בסניף%' and coalesce(p_note, '') not like '%נחתם אצל עו״ד של הלקוח%';
$$;
create or replace function public.open_lawyer_followup(p_item uuid)
returns void language plpgsql security definer set search_path to 'public'
as $function$
declare
  i public.items; r public.items; v_bank text; doc text; t text; n text; at_branch boolean;
begin
  select * into i from public.items where id = p_item;
  select bank into v_bank from public.clients where id = i.client_id;
  if i.id is null or i.removed or not i.done or v_bank not in ('דיסקונט', 'מזרחי טפחות') then return; end if;
  doc := case when i.title like 'תצהיר דירה%' then 'תצהיר דירה' else 'ייפוי כוח נוטריוני' end;
  at_branch := public.signed_at_branch(i.note);
  if at_branch then
    t := 'לדאוג שעורך דין יגיע לסניף'; n := doc;           -- משימה אחת ללקוח, גם לשני המסמכים
  else
    t := 'לוודא שהמקור הגיע לבנק – ' || doc; n := 'נחתם אצל עו״ד מטעם הלקוח';
  end if;
  select * into r from public.items where client_id = i.client_id and title = t order by removed, position limit 1;
  if r.id is null then
    update public.items set position = position + 1 where client_id = i.client_id and position > i.position;
    insert into public.items (client_id, position, title, owner, note) values (i.client_id, i.position + 1, t, 'רפאל', n);
  elsif r.removed then
    update public.items set removed = false, note = n where id = r.id;
  elsif at_branch and not r.done and coalesce(r.note, '') not like '%' || doc || '%' then
    update public.items set note = left(concat_ws(' + ', r.note, doc), 300) where id = r.id;
  end if;
end;
$function$;
create or replace function public.items_lawyer_followup()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare doc text; was boolean; now_b boolean;
begin
  doc := case when new.title like 'תצהיר דירה%' then 'תצהיר דירה' else 'ייפוי כוח נוטריוני' end;
  if tg_op = 'INSERT' then perform public.open_lawyer_followup(new.id); return null; end if;
  was := public.signed_at_branch(old.note);
  now_b := public.signed_at_branch(new.note);
  if old.done and (not new.done or was <> now_b) then
    -- הסימון בוטל, או שהתברר שחותמים במקום אחר: מסתירים רק משימה שאיש לא נגע בה
    if was then
      update public.items set removed = true
       where client_id = new.client_id and title = 'לדאוג שעורך דין יגיע לסניף' and not done and note = doc;
      update public.items set note = case when note like doc || ' + %' then substr(note, length(doc) + 4) else replace(note, ' + ' || doc, '') end
       where client_id = new.client_id and title = 'לדאוג שעורך דין יגיע לסניף' and not done and not removed and note like '%' || doc || '%';
    else
      update public.items set removed = true
       where client_id = new.client_id and title = 'לוודא שהמקור הגיע לבנק – ' || doc and not done and note = 'נחתם אצל עו״ד מטעם הלקוח';
    end if;
  end if;
  if new.done and (not old.done or was <> now_b) then perform public.open_lawyer_followup(new.id); end if;
  return null;
end;
$function$;
revoke all on function public.signed_at_branch(text) from public, anon, authenticated;
revoke all on function public.open_lawyer_followup(uuid) from public, anon, authenticated;
revoke all on function public.items_lawyer_followup() from public, anon, authenticated;
create trigger items_lawyer_followup_upd after update on public.items for each row
  when ((new.title like 'תצהיר דירה%' or new.title like 'ייפוי כוח נוטריוני%') and (new.done is distinct from old.done or (new.done and new.note is distinct from old.note)))
  execute function public.items_lawyer_followup();
create trigger items_lawyer_followup_ins after insert on public.items for each row
  when (new.done and (new.title like 'תצהיר דירה%' or new.title like 'ייפוי כוח נוטריוני%'))
  execute function public.items_lawyer_followup();

-- "קבלת תעודת זכאות" מוסתרת עד שההזמנה מסומנת (רפאל 22.12.2026, PRD R29)
create or replace function public.items_receipt_wait_for_order()
returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  -- לקוח חדש: "קבלת תעודת זכאות" מוסתרת כל עוד ההזמנה פתוחה
  update public.items set removed = true
   where id = new.id and exists (select 1 from public.items o where o.client_id = new.client_id
     and o.title like 'הזמנת תעודת זכאות%' and not o.done and not o.removed);
  return null;
end;
$function$;
revoke all on function public.items_receipt_wait_for_order() from public, anon, authenticated;
create trigger items_receipt_wait_for_order_ins after insert on public.items for each row
  when (new.title like 'קבלת תעודת זכאות%' and not new.done and not new.removed)
  execute function public.items_receipt_wait_for_order();
