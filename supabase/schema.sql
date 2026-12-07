-- 다해줘 기본 스키마
-- 브라우저 익명 키는 직접 읽지 않고, 서버의 service role로만 접근한다.

create extension if not exists pgcrypto;

create table if not exists public.users (
  id uuid primary key default gen_random_uuid(),
  device_id text not null unique,
  display_name text,
  font_scale text not null default 'md',
  plan text not null default 'free',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.usage_logs (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  intent text,
  has_image boolean not null default false,
  model text,
  created_at timestamptz not null default now()
);

create index if not exists usage_logs_device_created_idx
  on public.usage_logs (device_id, created_at desc);

create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  plan text not null,
  status text not null,
  order_id text unique,
  payment_key text,
  amount integer,
  current_period_end timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists subscriptions_device_idx
  on public.subscriptions (device_id, created_at desc);

create table if not exists public.family_links (
  id uuid primary key default gen_random_uuid(),
  owner_device_id text not null,
  member_device_id text,
  invite_code text not null unique,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create index if not exists family_links_owner_idx
  on public.family_links (owner_device_id);

create index if not exists family_links_member_idx
  on public.family_links (member_device_id);

create index if not exists family_links_code_idx
  on public.family_links (invite_code);

create table if not exists public.memos (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  title text,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists memos_device_created_idx
  on public.memos (device_id, created_at desc);

create table if not exists public.ad_rewards (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  reward_day date not null,
  bonus integer not null default 3,
  created_at timestamptz not null default now(),
  unique (device_id, reward_day)
);

create table if not exists public.partner_alerts (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  title text not null,
  body text not null,
  created_at timestamptz not null default now()
);

create index if not exists partner_alerts_device_idx
  on public.partner_alerts (device_id, created_at desc);

-- 공유 Supabase에서는 이 테이블 구문만 실행한다. users 등 기존 테이블은 변경하지 않는다.
create table if not exists public.gift_requests (
  id uuid primary key default gen_random_uuid(),
  requester_user_id text not null,
  requested_plan text not null,
  paid_plan text,
  status text not null default 'pending',
  created_at timestamptz not null default now()
);

create index if not exists gift_requests_requester_idx
  on public.gift_requests (requester_user_id, created_at desc);

alter table public.users enable row level security;
alter table public.usage_logs enable row level security;
alter table public.subscriptions enable row level security;
alter table public.family_links enable row level security;
alter table public.memos enable row level security;
alter table public.ad_rewards enable row level security;
alter table public.partner_alerts enable row level security;
alter table public.gift_requests enable row level security;

-- 평가원 기출. 기존 테이블은 변경하지 않고 이 테이블만 추가한다.
create table if not exists public.past_exam_questions (
  id uuid primary key default gen_random_uuid(),
  exam_year integer not null,
  exam_month integer not null,
  exam_type text not null,
  subject text not null,
  question_number integer not null,
  question_latex text not null default '',
  listening_script text,
  choices jsonb not null default '[]'::jsonb,
  official_answer text not null,
  has_figure boolean not null default false,
  is_verified boolean not null default false,
  unique (exam_year, exam_month, exam_type, subject, question_number)
);

alter table public.past_exam_questions enable row level security;

-- ORBA 기기 프로필. 공유 public.users 는 변경하지 않는다.
create table if not exists public.orba_user_profiles (
  device_id text primary key,
  age_group text not null,
  gender text not null,
  updated_at timestamptz not null default now()
);

alter table public.orba_user_profiles enable row level security;

-- ORBA 로그인 계정과 기기 프로필·무료 이용 내역. 공유 public.users 는 변경하지 않는다.
create table if not exists public.orba_accounts (
  user_id uuid primary key,
  device_id text,
  provider text,
  email text,
  phone text,
  age_group text,
  gender text,
  free_uses integer,
  linked_at timestamptz not null default now()
);

alter table public.orba_accounts enable row level security;

-- 정밀 풀이 오답노트. 공유 public.users 는 변경하지 않고 이 테이블만 추가한다.
create table if not exists public.study_wrong_notes (
  id uuid primary key,
  user_id uuid not null,
  subject text not null default '',
  unit text not null default '',
  seen text not null default '',
  summary text not null default '',
  question text not null default '',
  answer text not null default '',
  photo_base64 text,
  photo_mime text,
  reviewed boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists study_wrong_notes_user_idx
  on public.study_wrong_notes (user_id, created_at desc);

alter table public.study_wrong_notes enable row level security;

-- 문제 풀이권. 공유 public.users 는 변경하지 않고 이 테이블만 추가한다.
-- 신규 기기는 첫 조회 때 1회(180일)를 넣고, 구매분은 구매일로부터 180일이다.
create table if not exists public.study_credit_grants (
  id uuid primary key default gen_random_uuid(),
  device_id text not null,
  remaining integer not null check (remaining >= 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists study_credit_grants_device_idx
  on public.study_credit_grants (device_id, expires_at);

alter table public.study_credit_grants enable row level security;
