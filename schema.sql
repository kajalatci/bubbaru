-- Bubbaroo database. Run once on an empty Neon database, then run seed_journey.sql.
create extension if not exists pgcrypto;

create table users (
  id uuid primary key default gen_random_uuid(),
  email text unique not null,
  password_hash text not null,
  whatsapp text not null,                       -- digits only, with country code
  wa_verified boolean not null default false,   -- proven by a one-time code sent on WhatsApp
  wa_consent_at timestamptz,                    -- when the parent agreed to WhatsApp messages
  wa_optout boolean not null default false,     -- STOP / app toggle
  baby_dob date,
  due_date date,
  baby_name text,
  baby_notes text,                              -- optional (allergies etc.), shared with the AI
  subscribed boolean not null default false,
  banned boolean not null default false,
  created_at timestamptz default now(),
  check (baby_dob is not null or due_date is not null)
);
-- A number can only be verified by one account.
create unique index users_wa_verified_uq on users(whatsapp) where wa_verified;

create table groups (id serial primary key, slug text unique not null, name text not null);
insert into groups(slug,name) values ('illness','Illness & health'),('feeding','Feeding & food'),('essentials','Baby essentials'),
  ('shopping','Shopping & deals'),('sleep','Sleep & routines'),('pregnancy','Pregnancy'),('moms','Mom life & wellbeing');

create table posts (id uuid primary key default gen_random_uuid(), user_id uuid references users(id) on delete cascade,
  group_id int references groups(id), title text not null, body text not null,
  hidden boolean default false, reports int default 0, created_at timestamptz default now());
create table comments (id uuid primary key default gen_random_uuid(), post_id uuid references posts(id) on delete cascade,
  user_id uuid references users(id) on delete cascade, body text not null, hidden boolean default false, created_at timestamptz default now());
create table post_reports (post_id uuid references posts(id) on delete cascade, user_id uuid references users(id) on delete cascade, primary key (post_id, user_id));
create table blocks (blocker uuid references users(id) on delete cascade, blocked uuid references users(id) on delete cascade, primary key (blocker, blocked));

-- WhatsApp support tables
create table otps (user_id uuid primary key references users(id) on delete cascade, code_hash text not null,
  expires_at timestamptz not null, attempts int not null default 0, sent_at timestamptz not null default now());
create table wa_usage (user_id uuid references users(id) on delete cascade, day date, n int default 0, primary key (user_id, day));
create table wa_messages (id bigserial primary key, user_id uuid references users(id) on delete cascade,
  role text not null check (role in ('user','assistant')), content text not null, created_at timestamptz default now());
create index wa_messages_user_idx on wa_messages(user_id, created_at desc);
create table wa_seen (id text primary key, at timestamptz default now());   -- de-duplicates Meta webhook retries

-- Content. Only reviewed=true rows reach parents.
create table library (id serial primary key, kind text not null check (kind in ('recipe','activity','care')),
  slot text not null check (slot in ('breakfast','lunch','dinner','snack','play','care')), title text not null, steps text,
  min_months int not null, max_months int not null, reviewed boolean not null default false);
create table vaccine_schedule (id serial primary key, name text not null, due_day int not null); -- days after birth, from the official schedule
create table daily_plan (user_id uuid references users(id) on delete cascade, day date, items jsonb, sent_at timestamptz, primary key (user_id, day));
create table journey (id serial primary key, stage_key text not null, stage_title text not null, stage_order int not null,
  heading text not null, body text not null, reviewed boolean not null default false);
