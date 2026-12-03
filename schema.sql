-- =====================================================================
--  CampusFix — QR-Integrated Campus Maintenance, Inventory & Repair
--  Management System — Supabase schema
--
--  Run this whole file once in: Supabase Dashboard → SQL Editor → New query
--  It is safe to re-run (uses IF NOT EXISTS / OR REPLACE / DROP IF EXISTS).
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- 1. PROFILES  (one row per staff account; created automatically on sign-up)
--    department: 'super' | 'maintenance' | 'technical' | 'utility'
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  username    text unique not null,
  full_name   text not null default '',
  department  text not null check (department in ('super','maintenance','technical','utility')),
  created_at  timestamptz not null default now()
);

-- The super admin account e-mail. Usernames are turned into
-- "<username>@campus-cmms.app" by the app (see AUTH_EMAIL_DOMAIN in config.js).
create or replace function public.super_admin_email() returns text
language sql immutable as $$ select 'admin@campus-cmms.app'::text $$;

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  d text := coalesce(new.raw_user_meta_data->>'department', '');
  u text := lower(split_part(new.email, '@', 1));
begin
  if lower(new.email) = public.super_admin_email() then
    d := 'super';
  elsif d not in ('maintenance','technical','utility') then
    -- nobody can self-register as super admin
    raise exception 'Invalid department. Choose maintenance, technical or utility.';
  end if;

  insert into public.profiles (id, username, full_name, department)
  values (new.id, u, coalesce(nullif(new.raw_user_meta_data->>'full_name',''), u), d)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Helpers used by Row Level Security
create or replace function public.my_department() returns text
language sql stable security definer set search_path = public as $$
  select department from public.profiles where id = auth.uid()
$$;

create or replace function public.can_access(dept text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select p.department = 'super' or p.department = dept
       from public.profiles p where p.id = auth.uid()),
    false)
$$;

-- ---------------------------------------------------------------------
-- 2. ROUTING  — which department receives a request
--    Hardware/IT -> Technical · Appliances/Building -> Maintenance · Furniture/Upkeep -> Utility
--    (keep in sync with public/assets/js/constants.js)
-- ---------------------------------------------------------------------
create or replace function public.route_category(c text) returns text
language sql immutable as $$
  select case
    when c in ('computer','peripheral','projector','network','printer')
      then 'technical'     -- computer hardware, peripherals, AV / IT
    when c in ('aircon','appliance','electrical','lighting','plumbing','door','wall')
      then 'maintenance'   -- appliances, electrical & building fixtures
    else 'utility'         -- furniture, cabinets, boards, cleaning, other
  end
$$;

-- ---------------------------------------------------------------------
-- 3. ITEMS  (inventory, every item gets a QR code = its "code")
-- ---------------------------------------------------------------------
create table if not exists public.items (
  id          uuid primary key default gen_random_uuid(),
  code        text unique not null
              default ('ITM-' || upper(substr(replace(gen_random_uuid()::text,'-',''),1,8))),
  name        text not null,
  category    text not null default 'other',
  department  text not null check (department in ('maintenance','technical','utility')),
  room        text,
  quantity    integer not null default 0 check (quantity >= 0),
  unit        text not null default 'pcs',
  created_at  timestamptz not null default now()
);
create index if not exists items_department_idx on public.items(department);

-- ---------------------------------------------------------------------
-- 4. REQUESTS  (repair / damage reports from students & instructors)
-- ---------------------------------------------------------------------
create sequence if not exists public.request_seq;

create table if not exists public.requests (
  id               uuid primary key default gen_random_uuid(),
  ticket           text unique not null
                   default ('REQ-' || to_char(now(),'YYMM') || '-' || lpad(nextval('public.request_seq')::text, 4, '0')),
  requester_name   text not null,
  requester_role   text not null default 'Student',
  room             text not null,
  category         text not null default 'other',
  item_id          uuid references public.items(id) on delete set null,
  item_name        text,
  description      text not null,
  photo_url        text,
  priority         text not null default 'normal' check (priority in ('low','normal','high','urgent')),
  department       text not null check (department in ('maintenance','technical','utility')),
  status           text not null default 'pending'
                   check (status in ('pending','in_progress','completed','rejected')),
  staff_notes      text,
  handled_by       uuid references public.profiles(id) on delete set null,
  handled_by_name  text,
  transferred_from text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  completed_at     timestamptz
);
create index if not exists requests_dept_status_idx on public.requests(department, status, created_at);

-- Auto-route on INSERT: the item's department wins, otherwise the category decides.
create or replace function public.requests_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare it record;
begin
  new.department := null;
  if new.item_id is not null then
    select department, name into it from public.items where id = new.item_id;
    if found then
      new.department := it.department;
      new.item_name  := coalesce(nullif(new.item_name,''), it.name);
    end if;
  end if;
  if new.department is null then
    new.department := public.route_category(new.category);
  end if;
  new.status := 'pending';
  new.staff_notes := null; new.handled_by := null; new.handled_by_name := null;
  new.transferred_from := null; new.completed_at := null;
  new.created_at := now(); new.updated_at := now();
  return new;
end $$;

drop trigger if exists trg_requests_before_insert on public.requests;
create trigger trg_requests_before_insert before insert on public.requests
  for each row execute function public.requests_before_insert();

create or replace function public.requests_before_update()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  -- "Not for this department" → transferred: goes back to pending in the new department
  if new.department <> old.department then
    new.transferred_from := old.department;
    new.status := 'pending';
    new.completed_at := null;
  end if;
  if new.status = 'completed' and old.status <> 'completed' then
    new.completed_at := now();
  elsif new.status <> 'completed' then
    new.completed_at := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_requests_before_update on public.requests;
create trigger trg_requests_before_update before update on public.requests
  for each row execute function public.requests_before_update();

-- ---------------------------------------------------------------------
-- 5. ITEM TRANSACTIONS  (quantity added / used / replaced)
-- ---------------------------------------------------------------------
create table if not exists public.item_transactions (
  id          uuid primary key default gen_random_uuid(),
  item_id     uuid not null references public.items(id) on delete cascade,
  department  text not null check (department in ('maintenance','technical','utility')),
  type        text not null check (type in ('added','used','replaced')),
  quantity    integer not null check (quantity > 0),
  request_id  uuid references public.requests(id) on delete set null,
  note        text,
  created_by  uuid references public.profiles(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists item_tx_dept_date_idx on public.item_transactions(department, created_at);

create or replace function public.item_tx_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare cur integer; d text;
begin
  select quantity, department into cur, d from public.items where id = new.item_id for update;
  if not found then raise exception 'Item not found'; end if;
  new.department := d;
  if new.type = 'added' then
    update public.items set quantity = quantity + new.quantity where id = new.item_id;
  else
    if cur < new.quantity then
      raise exception 'Not enough stock (only % left)', cur;
    end if;
    update public.items set quantity = quantity - new.quantity where id = new.item_id;
  end if;
  return new;
end $$;

drop trigger if exists trg_item_tx_before_insert on public.item_transactions;
create trigger trg_item_tx_before_insert before insert on public.item_transactions
  for each row execute function public.item_tx_before_insert();

-- ---------------------------------------------------------------------
-- 6. PUBLIC RPCs  (used by the student / instructor page, no login)
-- ---------------------------------------------------------------------
create or replace function public.get_item_public(p_code text)
returns table (id uuid, code text, name text, category text, department text, room text)
language sql stable security definer set search_path = public as $$
  select i.id, i.code, i.name, i.category, i.department, i.room
    from public.items i where upper(i.code) = upper(trim(p_code)) limit 1
$$;

create or replace function public.submit_request(
  p_name text, p_role text, p_room text, p_category text, p_item_code text,
  p_item_name text, p_description text, p_photo_url text, p_priority text)
returns table (ticket text, department text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare v_item uuid;
begin
  if coalesce(trim(p_name),'') = '' or coalesce(trim(p_room),'') = '' or coalesce(trim(p_description),'') = '' then
    raise exception 'Name, room and feedback are required';
  end if;
  if p_item_code is not null and p_item_code <> '' then
    select i.id into v_item from public.items i where upper(i.code) = upper(trim(p_item_code));
  end if;
  return query
  insert into public.requests (requester_name, requester_role, room, category, item_id,
                               item_name, description, photo_url, priority, department)
  values (left(trim(p_name),120), coalesce(nullif(p_role,''),'Student'), left(trim(p_room),80),
          coalesce(nullif(p_category,''),'other'), v_item, nullif(left(trim(coalesce(p_item_name,'')),120),''),
          left(trim(p_description),2000), p_photo_url,
          case when p_priority in ('low','normal','high','urgent') then p_priority else 'normal' end,
          'maintenance')   -- overwritten by the routing trigger
  returning requests.ticket, requests.department;
end $$;

create or replace function public.track_request(p_ticket text)
returns table (ticket text, status text, department text, category text, room text,
               item_name text, created_at timestamptz, updated_at timestamptz,
               completed_at timestamptz, transferred_from text)
language sql stable security definer set search_path = public as $$
  select r.ticket, r.status, r.department, r.category, r.room, r.item_name,
         r.created_at, r.updated_at, r.completed_at, r.transferred_from
    from public.requests r where upper(r.ticket) = upper(trim(p_ticket)) limit 1
$$;

grant execute on function public.get_item_public(text) to anon, authenticated;
grant execute on function public.submit_request(text,text,text,text,text,text,text,text,text) to anon, authenticated;
grant execute on function public.track_request(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 7. ROW LEVEL SECURITY — each department only sees its own data,
--    the super admin sees everything.
-- ---------------------------------------------------------------------
alter table public.profiles          enable row level security;
alter table public.items             enable row level security;
alter table public.requests          enable row level security;
alter table public.item_transactions enable row level security;

drop policy if exists "profiles read" on public.profiles;
create policy "profiles read" on public.profiles for select to authenticated
  using (id = auth.uid() or public.my_department() = 'super');

drop policy if exists "items read"   on public.items;
drop policy if exists "items insert" on public.items;
drop policy if exists "items update" on public.items;
drop policy if exists "items delete" on public.items;
create policy "items read"   on public.items for select to authenticated using (public.can_access(department));
create policy "items insert" on public.items for insert to authenticated with check (public.can_access(department));
create policy "items update" on public.items for update to authenticated using (public.can_access(department)) with check (public.can_access(department));
create policy "items delete" on public.items for delete to authenticated using (public.can_access(department));

drop policy if exists "requests read"   on public.requests;
drop policy if exists "requests update" on public.requests;
drop policy if exists "requests delete" on public.requests;
create policy "requests read"   on public.requests for select to authenticated using (public.can_access(department));
-- staff may transfer a request to another department ("Not for this department")
create policy "requests update" on public.requests for update to authenticated
  using (public.can_access(department)) with check (public.my_department() is not null);
create policy "requests delete" on public.requests for delete to authenticated using (public.my_department() = 'super');

drop policy if exists "tx read"   on public.item_transactions;
drop policy if exists "tx insert" on public.item_transactions;
create policy "tx read"   on public.item_transactions for select to authenticated using (public.can_access(department));
create policy "tx insert" on public.item_transactions for insert to authenticated with check (public.can_access(department));

-- ---------------------------------------------------------------------
-- 8. STORAGE — photos of damaged items
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('request-photos', 'request-photos', true)
on conflict (id) do nothing;

drop policy if exists "request photos upload" on storage.objects;
drop policy if exists "request photos read"   on storage.objects;
create policy "request photos upload" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'request-photos');
create policy "request photos read" on storage.objects for select
  using (bucket_id = 'request-photos');

-- ---------------------------------------------------------------------
-- 9. REALTIME — dashboards refresh instantly when a new request arrives
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_publication_tables
                  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'requests') then
    alter publication supabase_realtime add table public.requests;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 10. SUPER ADMIN ACCOUNT   username: admin   password: admin123
-- ---------------------------------------------------------------------
do $$
declare uid uuid := gen_random_uuid();
begin
  if not exists (select 1 from auth.users where email = public.super_admin_email()) then
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, email_change, email_change_token_new, recovery_token)
    values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated',
            public.super_admin_email(), extensions.crypt('admin123', extensions.gen_salt('bf')), now(),
            '{"provider":"email","providers":["email"]}',
            '{"full_name":"Super Admin","department":"super"}',
            now(), now(), '', '', '', '');

    insert into auth.identities (id, user_id, provider_id, identity_data, provider,
                                 last_sign_in_at, created_at, updated_at)
    values (gen_random_uuid(), uid, uid::text,
            jsonb_build_object('sub', uid::text, 'email', public.super_admin_email(), 'email_verified', true),
            'email', now(), now(), now());
  end if;
end $$;

-- Make sure the admin profile exists and is super (in case the account was made in the dashboard)
insert into public.profiles (id, username, full_name, department)
select u.id, 'admin', 'Super Admin', 'super' from auth.users u
 where u.email = public.super_admin_email()
on conflict (id) do update set department = 'super';


-- =====================================================================
-- 11. ADDED FEATURES: satisfaction rating, request history log,
--     duplicate-request check  (safe to re-run)
-- =====================================================================
alter table public.requests add column if not exists rating smallint check (rating between 1 and 5);
alter table public.requests add column if not exists rating_comment text;
alter table public.requests add column if not exists rated_at timestamptz;

create table if not exists public.request_logs (
  id          uuid primary key default gen_random_uuid(),
  request_id  uuid not null references public.requests(id) on delete cascade,
  action      text not null check (action in ('created','status','transfer','rated')),
  from_value  text,
  to_value    text,
  note        text,
  actor       text,
  created_at  timestamptz not null default now()
);
create index if not exists request_logs_req_idx on public.request_logs(request_id, created_at);
alter table public.request_logs enable row level security;
drop policy if exists "logs read" on public.request_logs;
create policy "logs read" on public.request_logs for select to authenticated
  using (exists (select 1 from public.requests r where r.id = request_id and public.can_access(r.department)));

create or replace function public.requests_log_changes()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.request_logs(request_id, action, to_value, note, actor)
    values (new.id, 'created', new.status, 'Submitted by ' || new.requester_name, new.requester_name);
  elsif new.department <> old.department then
    insert into public.request_logs(request_id, action, from_value, to_value, actor)
    values (new.id, 'transfer', old.department, new.department, coalesce(new.handled_by_name, 'Staff'));
  elsif new.status <> old.status then
    insert into public.request_logs(request_id, action, from_value, to_value, note, actor)
    values (new.id, 'status', old.status, new.status, new.staff_notes, coalesce(new.handled_by_name, 'Staff'));
  end if;
  return new;
end $$;
drop trigger if exists trg_requests_log on public.requests;
create trigger trg_requests_log after insert or update on public.requests
  for each row execute function public.requests_log_changes();

-- possible duplicates: same scanned item, or same room + same category, still open
create or replace function public.find_open_requests(p_item_code text, p_room text, p_category text)
returns table (ticket text, status text, created_at timestamptz, item_name text, category text, room text)
language sql stable security definer set search_path = public as $$
  select r.ticket, r.status, r.created_at, r.item_name, r.category, r.room
    from public.requests r
    left join public.items i on i.id = r.item_id
   where r.status in ('pending','in_progress')
     and ((p_item_code is not null and upper(i.code) = upper(trim(p_item_code)))
       or (lower(trim(r.room)) = lower(trim(coalesce(p_room,''))) and r.category = p_category and p_category <> 'other'))
   order by r.created_at desc limit 5
$$;

-- reporter rates a completed request once, using the ticket number
create or replace function public.rate_request(p_ticket text, p_rating int, p_comment text)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_name text;
begin
  if p_rating < 1 or p_rating > 5 then raise exception 'Rating must be 1 to 5'; end if;
  update public.requests set rating = p_rating, rating_comment = nullif(left(trim(coalesce(p_comment,'')),500),''), rated_at = now()
   where upper(ticket) = upper(trim(p_ticket)) and status = 'completed' and rating is null
  returning id, requester_name into v_id, v_name;
  if v_id is null then raise exception 'Only completed, unrated requests can be rated'; end if;
  insert into public.request_logs(request_id, action, to_value, note, actor) values (v_id, 'rated', p_rating::text, p_comment, v_name);
  return true;
end $$;

drop function if exists public.track_request(text);
create or replace function public.track_request(p_ticket text)
returns table (ticket text, status text, department text, category text, room text,
               item_name text, created_at timestamptz, updated_at timestamptz,
               completed_at timestamptz, transferred_from text, rating smallint, rating_comment text)
language sql stable security definer set search_path = public as $$
  select r.ticket, r.status, r.department, r.category, r.room, r.item_name,
         r.created_at, r.updated_at, r.completed_at, r.transferred_from, r.rating, r.rating_comment
    from public.requests r where upper(r.ticket) = upper(trim(p_ticket)) limit 1
$$;

grant execute on function public.find_open_requests(text,text,text) to anon, authenticated;
grant execute on function public.rate_request(text,int,text) to anon, authenticated;
grant execute on function public.track_request(text) to anon, authenticated;


-- =====================================================================
-- 12. PRODUCT FEATURES: school settings, announcements, staff approval
-- =====================================================================
create table if not exists public.app_settings (
  id                int primary key default 1 check (id = 1),
  school_name       text not null default 'ACLC College of Mandaue',
  overdue_hours     int  not null default 72 check (overdue_hours between 12 and 720),
  require_approval  boolean not null default true,
  announcement      text,
  announcement_on   boolean not null default false,
  updated_at        timestamptz not null default now()
);
insert into public.app_settings (id) values (1) on conflict (id) do nothing;
alter table public.app_settings enable row level security;
drop policy if exists "settings read" on public.app_settings;
drop policy if exists "settings update" on public.app_settings;
create policy "settings read" on public.app_settings for select to anon, authenticated using (true);
create policy "settings update" on public.app_settings for update to authenticated
  using (public.my_department() = 'super') with check (public.my_department() = 'super');

-- staff accounts: pending (needs approval) -> active; can be disabled
alter table public.profiles add column if not exists status text not null default 'active'
  check (status in ('pending','active','disabled'));

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  d text := coalesce(new.raw_user_meta_data->>'department', '');
  u text := lower(split_part(new.email, '@', 1));
  st text := 'active';
begin
  if lower(new.email) = public.super_admin_email() then
    d := 'super';
  elsif d not in ('maintenance','technical','utility') then
    raise exception 'Invalid department. Choose maintenance, technical or utility.';
  else
    select case when coalesce((select require_approval from public.app_settings where id = 1), true) then 'pending' else 'active' end into st;
  end if;
  insert into public.profiles (id, username, full_name, department, status)
  values (new.id, u, coalesce(nullif(new.raw_user_meta_data->>'full_name',''), u), d, st)
  on conflict (id) do nothing;
  return new;
end $$;

-- only ACTIVE accounts get department access
create or replace function public.my_department() returns text
language sql stable security definer set search_path = public as $$
  select department from public.profiles where id = auth.uid() and status = 'active'
$$;
create or replace function public.can_access(dept text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p.department = 'super' or p.department = dept
                     from public.profiles p where p.id = auth.uid() and p.status = 'active'), false)
$$;

drop policy if exists "profiles admin update" on public.profiles;
create policy "profiles admin update" on public.profiles for update to authenticated
  using (public.my_department() = 'super' and department <> 'super')
  with check (department <> 'super');
