-- Kinza's Maths Studio — accounts, plans, payments and AI usage.
-- Everything lives in the private schema "kms", which Supabase does NOT expose through its public REST API.
-- Only the server (Vercel function, using DATABASE_URL) reads and writes these tables.
create schema if not exists kms;

create table if not exists kms.users (
  id text primary key,                 -- Supabase auth user id (or demo id)
  email text unique not null,
  name text,
  provider text,
  created_at timestamptz not null default now(),
  last_seen timestamptz
);

create table if not exists kms.entitlements (
  user_id text primary key references kms.users(id) on delete cascade,
  plan text not null default 'free',   -- free | s1 | s5 | s8 | all | tutor
  subjects jsonb not null default '[]',-- subject ids, e.g. ["maths"]
  ai boolean not null default false,
  role text not null default 'student',-- student | tutor
  expires_at timestamptz,              -- null = never expires
  group_discount boolean not null default false,
  bonus_credits int not null default 0,
  note text,
  updated_at timestamptz not null default now()
);

create table if not exists kms.plans (
  id text primary key,
  name text not null,
  subjects_count int not null,         -- 0 free, 1, 5, 8, 999 = all
  price_pkr int not null,
  ai_price_pkr int not null,
  ai_credits int not null,
  sort int not null default 0,
  active boolean not null default true
);

create table if not exists kms.settings (
  key text primary key,
  value jsonb not null
);

create table if not exists kms.subjects (
  id text primary key,
  name text not null,
  spec text,
  available boolean not null default false,
  sort int not null default 0
);

create table if not exists kms.payments (
  id serial primary key,
  ref text unique not null,
  user_id text not null references kms.users(id) on delete cascade,
  kind text not null default 'new',    -- new | upgrade | renew
  plan text not null,
  subjects jsonb not null default '[]',
  ai boolean not null default false,
  amount_pkr int not null,
  discount_pct int not null default 0,
  method text,                         -- jazzcash | bank
  txn_id text,
  payer_note text,
  status text not null default 'pending', -- pending | confirmed | rejected
  created_at timestamptz not null default now(),
  decided_by text,
  decided_at timestamptz
);

create table if not exists kms.unlock_codes (
  id serial primary key,
  code_hash text unique not null,      -- sha256 of the normalised code; the code itself is never stored
  hint text,                           -- last 2 characters only, to tell codes apart
  plan text not null,
  subjects jsonb not null default '[]',
  ai boolean not null default false,
  role text not null default 'student',
  months int not null default 1,
  days int,                            -- optional day-based duration (e.g. 14); used instead of months when > 0
  payment_id int,
  created_by text,
  created_at timestamptz not null default now(),
  redeemed_by text,
  redeemed_at timestamptz,
  status text not null default 'active' -- active | redeemed | revoked
);

create table if not exists kms.ai_usage (
  id bigserial primary key,
  user_id text not null,
  ts timestamptz not null default now(),
  month text not null,                 -- YYYY-MM (Asia/Karachi)
  provider text,
  model text,
  kind text,                           -- text | photo
  credits int not null,
  in_tokens int not null default 0,
  out_tokens int not null default 0,
  cost_usd double precision not null default 0,
  plan text
);
create index if not exists ai_usage_month on kms.ai_usage(month, user_id);

create table if not exists kms.legacy_conversions (
  code_hash text primary key,
  user_id text not null,
  converted_at timestamptz not null default now()
);

-- demo/test mode only (production uses Supabase Auth)
create table if not exists kms.demo_auth (
  email text primary key,
  user_id text not null,
  pw_hash text not null
);

-- Wave 1 study tools (Personal Study Plan, Mistake Book, Hint Ladder, Topic Heatmap)
create table if not exists kms.study_attempts (
  id bigserial primary key,
  user_id text not null,
  subject text not null,
  question_id text not null,
  topic text not null,
  marks int not null default 0,
  max_marks int not null default 1,
  correct boolean not null default false,
  ts timestamptz not null default now()
);
create index if not exists study_attempts_user on kms.study_attempts(user_id, subject);

create table if not exists kms.mistakes (
  id serial primary key,
  user_id text not null,
  subject text not null,
  question_id text not null,
  topic text not null,
  reason text not null default 'other',  -- concept | method | careless | misread | time | other
  note text,
  box int not null default 1,            -- Leitner box 1..5 (6 = fixed)
  times int not null default 1,
  status text not null default 'open',   -- open | fixed
  created_at timestamptz not null default now(),
  next_review timestamptz not null default now(),
  reviewed_at timestamptz
);
create index if not exists mistakes_user on kms.mistakes(user_id, status);

create table if not exists kms.hint_uses (
  id bigserial primary key,
  user_id text not null,
  subject text not null,
  question_id text not null,
  topic text not null,
  level int not null,
  ts timestamptz not null default now()
);
create index if not exists hint_uses_user on kms.hint_uses(user_id, subject);

create table if not exists kms.study_plans (
  user_id text primary key,
  plan jsonb not null,
  made_by text,
  updated_at timestamptz not null default now()
);

-- a student shares their progress with a tutor (tutor can then read it and set their plan)
create table if not exists kms.tutor_shares (
  tutor_id text not null,
  student_id text not null,
  created_at timestamptz not null default now(),
  primary key (tutor_id, student_id)
);


-- Wave 2: timed mocks, streak activity, flashcards, daily warm-ups, Urdu explanation cache
create table if not exists kms.mocks (
  id serial primary key,
  user_id text not null,
  subject text not null,
  paper_id text not null,
  status text not null default 'open',  -- open | marking (self-marks pending) | done
  started_at timestamptz not null default now(),
  ends_at timestamptz not null,
  submitted_at timestamptz,
  late boolean not null default false,
  max_marks int not null default 0,
  score int,
  rows jsonb,
  result jsonb
);
create index if not exists mocks_user on kms.mocks(user_id);

create table if not exists kms.study_activity (
  user_id text not null,
  day text not null,                    -- YYYY-MM-DD (Asia/Karachi)
  kinds jsonb not null default '[]',
  primary key (user_id, day)
);

create table if not exists kms.flash_progress (
  user_id text not null,
  deck text not null,
  card_id text not null,
  box int not null default 1,
  next_review timestamptz not null default now(),
  primary key (user_id, deck, card_id)
);

create table if not exists kms.warmups (
  user_id text not null,
  day text not null,
  subject text not null,
  question_ids jsonb not null,
  result jsonb,
  done_at timestamptz,
  primary key (user_id, day, subject)
);

create table if not exists kms.urdu_cache (
  key text primary key,
  text text not null,
  created_at timestamptz not null default now()
);


-- Wave 3: AI photo marking log (no photos stored), parent report links, homework
create table if not exists kms.photo_marks (
  id bigserial primary key,
  user_id text not null,
  subject text not null,
  question_id text not null,
  marks int not null,
  max_marks int not null,
  result jsonb,
  ts timestamptz not null default now()
);
create table if not exists kms.report_links (
  id serial primary key,
  token_hash text unique not null,      -- sha256 of the link token; the token itself is never stored
  hint text,
  user_id text not null,
  created_by text,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  last_viewed timestamptz,
  views int not null default 0
);
create table if not exists kms.homework (
  id serial primary key,
  tutor_id text not null,
  student_id text not null,
  subject text not null,
  title text not null,
  question_ids jsonb not null,
  due_at timestamptz not null,
  created_at timestamptz not null default now(),
  status text not null default 'set',   -- set | done | cancelled
  submitted_at timestamptz,
  late boolean not null default false,
  score int,
  max_marks int,
  result jsonb
);
create index if not exists homework_student on kms.homework(student_id, status);

