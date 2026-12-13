-- ============================================================================
-- IRONCORE — Supabase schema, Row Level Security and Storage policies
-- Run the WHOLE file once in: Supabase Dashboard → SQL Editor → New query.
-- It is safe to re-run (uses IF NOT EXISTS / DROP POLICY IF EXISTS).
--
-- SECURITY MODEL
--   public (anon)   : read active plans / trainers / gallery / settings,
--                     INSERT an enquiry. Nothing else.
--   admin           : a signed-in user whose id exists in public.admins.
--                     Full management of everything.
--   Admins are created ONLY by you (see README step "Create the admin").
--   There is no public admin signup and no API path to add an admin.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- 1. TABLES
-- ---------------------------------------------------------------------------

-- Admin allow-list: one row per authorised Supabase Auth user.
create table if not exists public.admins (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text not null,
  created_at timestamptz not null default now()
);

-- Membership plans shown on the website.
create table if not exists public.memberships (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 60),
  term        text not null check (char_length(term) between 1 and 40),     -- e.g. "Monthly"
  price_inr   integer not null check (price_inr >= 0),
  price_note  text not null default '' check (char_length(price_note) <= 40), -- e.g. "/ month"
  description text not null default '' check (char_length(description) <= 200), -- "Best for..." line
  features    jsonb not null default '[]'::jsonb,                            -- [{"text":"...","included":true}]
  is_featured boolean not null default false,
  is_active   boolean not null default true,
  is_demo     boolean not null default true,                                 -- shows "illustrative price" label
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  constraint features_is_array check (jsonb_typeof(features) = 'array')
);

-- Trainer profiles.
create table if not exists public.trainers (
  id               uuid primary key default gen_random_uuid(),
  name             text not null check (char_length(name) between 1 and 80),
  role             text not null check (char_length(role) between 1 and 80),
  bio              text not null default '' check (char_length(bio) <= 600),
  specializations  text[] not null default '{}',
  experience_years integer check (experience_years between 0 and 60),
  photo_url        text,
  photo_path       text,                       -- storage path, used when deleting
  is_active        boolean not null default true,
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

-- Gallery images (files live in the "media" storage bucket).
create table if not exists public.gallery (
  id           uuid primary key default gen_random_uuid(),
  image_url    text not null,
  storage_path text,
  caption      text not null default '' check (char_length(caption) <= 160),
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now()
);

-- Free-trial / membership enquiries (leads).
create table if not exists public.enquiries (
  id             uuid primary key default gen_random_uuid(),
  full_name      text not null check (char_length(full_name) between 2 and 80),
  phone          text not null check (phone ~ '^[0-9]{10,15}$'),
  email          text check (email is null or (char_length(email) <= 120 and email ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$')),
  interest       text not null check (char_length(interest) between 1 and 40),
  preferred_date date not null,
  preferred_time text not null check (char_length(preferred_time) between 1 and 40),
  consent        boolean not null check (consent = true),
  status         text not null default 'new' check (status in ('new', 'contacted', 'confirmed', 'closed')),
  admin_notes    text not null default '' check (char_length(admin_notes) <= 1000),
  membership_id  uuid references public.memberships (id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- Key/value business settings (contact, hours, WhatsApp number).
create table if not exists public.settings (
  key        text primary key check (key in ('business', 'whatsapp', 'hours')),
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 2. INDEXES
-- ---------------------------------------------------------------------------
create index if not exists idx_enquiries_status_created on public.enquiries (status, created_at desc);
create index if not exists idx_enquiries_created        on public.enquiries (created_at desc);
create index if not exists idx_memberships_active_sort  on public.memberships (is_active, sort_order);
create index if not exists idx_trainers_active_sort     on public.trainers (is_active, sort_order);
create index if not exists idx_gallery_sort             on public.gallery (sort_order, created_at desc);

-- Duplicate-submission guard: one open enquiry per phone + visit date.
create unique index if not exists uq_enquiries_phone_date_open
  on public.enquiries (phone, preferred_date)
  where status in ('new', 'contacted', 'confirmed');

-- ---------------------------------------------------------------------------
-- 3. HELPERS & TRIGGERS
-- ---------------------------------------------------------------------------

-- True only when the caller is a signed-in user listed in public.admins.
-- SECURITY DEFINER so it can read admins even though the table is locked down.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.admins a where a.user_id = auth.uid());
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_memberships_touch on public.memberships;
create trigger trg_memberships_touch before update on public.memberships
  for each row execute function public.touch_updated_at();
drop trigger if exists trg_trainers_touch on public.trainers;
create trigger trg_trainers_touch before update on public.trainers
  for each row execute function public.touch_updated_at();
drop trigger if exists trg_enquiries_touch on public.enquiries;
create trigger trg_enquiries_touch before update on public.enquiries
  for each row execute function public.touch_updated_at();
drop trigger if exists trg_settings_touch on public.settings;
create trigger trg_settings_touch before update on public.settings
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- 4. ROW LEVEL SECURITY
-- ---------------------------------------------------------------------------
alter table public.admins      enable row level security;
alter table public.memberships enable row level security;
alter table public.trainers    enable row level security;
alter table public.gallery     enable row level security;
alter table public.enquiries   enable row level security;
alter table public.settings    enable row level security;

-- Start from a clean slate for the public role, then grant only what is needed.
revoke all on public.admins, public.memberships, public.trainers, public.gallery,
              public.enquiries, public.settings from anon, authenticated;

grant select on public.memberships, public.trainers, public.gallery, public.settings to anon, authenticated;
grant insert (full_name, phone, email, interest, preferred_date, preferred_time, consent)
      on public.enquiries to anon, authenticated;
grant select on public.admins to authenticated;               -- policy limits it to the caller's own row
grant select, insert, update, delete on public.memberships, public.trainers, public.gallery,
      public.enquiries, public.settings to authenticated;      -- every row-level action is still gated by is_admin()

-- admins: a user may read ONLY their own row (so the dashboard can check access).
-- No insert/update/delete policy exists => nobody can change admins through the API.
drop policy if exists "admins read own row" on public.admins;
create policy "admins read own row" on public.admins
  for select to authenticated using (user_id = auth.uid());

-- memberships
drop policy if exists "public reads active plans" on public.memberships;
create policy "public reads active plans" on public.memberships
  for select to anon, authenticated using (is_active = true or public.is_admin());
drop policy if exists "admin manages plans" on public.memberships;
create policy "admin manages plans" on public.memberships
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- trainers
drop policy if exists "public reads active trainers" on public.trainers;
create policy "public reads active trainers" on public.trainers
  for select to anon, authenticated using (is_active = true or public.is_admin());
drop policy if exists "admin manages trainers" on public.trainers;
create policy "admin manages trainers" on public.trainers
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- gallery
drop policy if exists "public reads gallery" on public.gallery;
create policy "public reads gallery" on public.gallery
  for select to anon, authenticated using (true);
drop policy if exists "admin manages gallery" on public.gallery;
create policy "admin manages gallery" on public.gallery
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- settings (public: they are shown on the website anyway)
drop policy if exists "public reads settings" on public.settings;
create policy "public reads settings" on public.settings
  for select to anon, authenticated using (true);
drop policy if exists "admin manages settings" on public.settings;
create policy "admin manages settings" on public.settings
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- enquiries: the public may ONLY insert a brand-new, consented enquiry.
-- They can never read, change or delete enquiries (personal data!).
drop policy if exists "public inserts enquiries" on public.enquiries;
create policy "public inserts enquiries" on public.enquiries
  for insert to anon, authenticated
  with check (status = 'new' and consent = true and admin_notes = '');
drop policy if exists "admin reads enquiries" on public.enquiries;
create policy "admin reads enquiries" on public.enquiries
  for select to authenticated using (public.is_admin());
drop policy if exists "admin updates enquiries" on public.enquiries;
create policy "admin updates enquiries" on public.enquiries
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admin deletes enquiries" on public.enquiries;
create policy "admin deletes enquiries" on public.enquiries
  for delete to authenticated using (public.is_admin());

-- ---------------------------------------------------------------------------
-- 5. STORAGE (public-read bucket "media", admin-only write)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = true, file_size_limit = 5242880,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "media public read" on storage.objects;
create policy "media public read" on storage.objects
  for select to anon, authenticated using (bucket_id = 'media');
drop policy if exists "media admin insert" on storage.objects;
create policy "media admin insert" on storage.objects
  for insert to authenticated with check (bucket_id = 'media' and public.is_admin());
drop policy if exists "media admin update" on storage.objects;
create policy "media admin update" on storage.objects
  for update to authenticated using (bucket_id = 'media' and public.is_admin())
  with check (bucket_id = 'media' and public.is_admin());
drop policy if exists "media admin delete" on storage.objects;
create policy "media admin delete" on storage.objects
  for delete to authenticated using (bucket_id = 'media' and public.is_admin());

-- ---------------------------------------------------------------------------
-- 6. STARTER DATA (fictional demo plans — edit or replace from the admin panel)
-- ---------------------------------------------------------------------------
insert into public.memberships (name, term, price_inr, price_note, description, features, is_featured, sort_order)
select * from (values
  ('Gym Only', 'Monthly', 1500, '/ month', 'Self-guided lifters who just want a great floor to train on.', '[{"text":"Full strength & free-weight floor","included":true},{"text":"Locker & shower access","included":true},{"text":"Open during all gym hours","included":true},{"text":"Free orientation session (1)","included":true},{"text":"Cardio studio","included":false},{"text":"Personal trainer","included":false},{"text":"Diet guidance","included":false}]'::jsonb, false, 1),
  ('Gym Saver', 'Quarterly', 4000, '/ 3 months', 'Committed members who want to save versus paying monthly.', '[{"text":"Everything in Gym Only","included":true},{"text":"Save ₹500 vs 3 monthly payments","included":true},{"text":"1 free guest pass","included":true},{"text":"7-day membership freeze","included":true},{"text":"Cardio studio","included":false},{"text":"Personal trainer","included":false}]'::jsonb, false, 2),
  ('Gym + Cardio', 'Monthly', 2200, '/ month', 'Anyone balancing strength training with fat-loss and stamina.', '[{"text":"Full strength & free-weight floor","included":true},{"text":"Cardio studio — treadmills, bikes, rowers","included":true},{"text":"Weekly group stretch & mobility class","included":true},{"text":"Locker & shower access","included":true},{"text":"Free orientation session (1)","included":true},{"text":"Personal trainer","included":false}]'::jsonb, false, 3),
  ('Gym + Trainer', 'Monthly', 5500, '/ month', 'Beginners and goal-driven members who want a coach beside them.', '[{"text":"Full gym + cardio access","included":true},{"text":"12 personal training sessions / month","included":true},{"text":"Custom workout plan, updated monthly","included":true},{"text":"Basic diet guidance","included":true},{"text":"Monthly body assessment & progress report","included":true},{"text":"Locker & shower access","included":true},{"text":"Guest passes","included":false}]'::jsonb, true, 4),
  ('Couple Plan', 'Monthly', 2800, '/ month (2 people)', 'Partners who want to train and stay consistent together.', '[{"text":"Gym + cardio access for 2 people","included":true},{"text":"2 lockers & shower access","included":true},{"text":"Partner-workout orientation session","included":true},{"text":"Priority booking for group classes","included":true},{"text":"Personal trainer","included":false},{"text":"Diet guidance","included":false}]'::jsonb, false, 5),
  ('Annual Elite', 'Annual', 49999, '/ year', 'Serious members who want the full experience at the best value.', '[{"text":"Full gym + cardio access, all year","included":true},{"text":"3 personal training sessions / week","included":true},{"text":"Personalised diet plan, reviewed quarterly","included":true},{"text":"Body assessment every 3 months","included":true},{"text":"30-day membership freeze","included":true},{"text":"4 guest passes","included":true},{"text":"Priority locker & premium member benefits","included":true}]'::jsonb, false, 6)
) as v(name, term, price_inr, price_note, description, features, is_featured, sort_order)
where not exists (select 1 from public.memberships);

-- ============================================================================
-- AFTER RUNNING THIS FILE — create your admin (do this in the SQL editor):
--   1. Dashboard → Authentication → Users → "Add user" (email + strong password).
--   2. Dashboard → Authentication → Sign In / Providers → turn OFF "Allow new users to sign up".
--   3. Run (replace the email):
--        insert into public.admins (user_id, email)
--        select id, email from auth.users where email = 'you@example.com';
-- ============================================================================
