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
