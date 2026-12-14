-- ============================================================
-- KELO ID — SCHÉMA SUPABASE COMPLET
-- Ce script réinitialise les tables SQL Kelo ID.
-- Il ne supprime jamais directement storage.objects.
-- ============================================================

begin;

create extension if not exists pgcrypto;

-- Nettoyage des anciennes tables et fonctions Kelo ID.
drop function if exists public.cleanup_expired_kelo_id_records();
drop function if exists public.set_kelo_id_updated_at() cascade;

drop table if exists public.kelo_id_audit_logs cascade;
drop table if exists public.kelo_id_qr_challenges cascade;
drop table if exists public.kelo_id_link_tokens cascade;
drop table if exists public.kelo_id_verification_files cascade;
drop table if exists public.kelo_id_verification_requests cascade;
drop table if exists public.kelo_id_profiles cascade;

-- ============================================================
-- Profils permanents, identifiés par le DID AT Protocol.
-- ============================================================
create table public.kelo_id_profiles (
  did text primary key,
  handle text not null,
  verification_status text not null default 'not_started',
  current_request_id uuid,
  verified_at timestamptz,
  kelo_social_linked_at timestamptz,
  pds_url text,
  at_session_encrypted text,
  at_session_updated_at timestamptz,
  kelo_social_app_password_encrypted text,
  kelo_social_app_password_created_at timestamptz,
  last_login_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint kelo_id_profiles_did_check
    check (did like 'did:%'),
  constraint kelo_id_profiles_handle_check
    check (length(trim(handle)) > 0),
  constraint kelo_id_profiles_status_check
    check (
      verification_status in (
        'not_started',
        'pending',
        'approved',
        'rejected'
      )
    )
);

-- ============================================================
-- Demandes de vérification.
-- Un refus permet de créer une nouvelle demande.
-- ============================================================
create table public.kelo_id_verification_requests (
  id uuid primary key default gen_random_uuid(),
  subject_did text not null,
  subject_handle text not null,
  status text not null default 'pending',
  method text not null,
  first_name text,
  last_name text,
  birth_date date not null,
  nationality text not null,
  liveness_challenge text not null,
  consented_at timestamptz not null,
  reviewed_at timestamptz,
  reviewed_by_did text,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint kelo_id_requests_profile_fkey
    foreign key (subject_did)
    references public.kelo_id_profiles(did)
    on delete cascade,
  constraint kelo_id_requests_status_check
    check (status in ('pending', 'approved', 'rejected')),
  constraint kelo_id_requests_method_check
    check (method in ('personal_video', 'identity_card_video')),
  constraint kelo_id_requests_handle_check
    check (length(trim(subject_handle)) > 0),
  constraint kelo_id_requests_nationality_check
    check (length(trim(nationality)) > 0),
  constraint kelo_id_requests_personal_names_check
    check (
      method <> 'personal_video'
      or (
        first_name is not null
        and length(trim(first_name)) > 0
        and last_name is not null
        and length(trim(last_name)) > 0
      )
    ),
  constraint kelo_id_requests_rejection_reason_check
    check (
      status <> 'rejected'
      or rejection_reason is not null
    )
);

alter table public.kelo_id_profiles
  add constraint kelo_id_profiles_current_request_fkey
  foreign key (current_request_id)
  references public.kelo_id_verification_requests(id)
  on delete set null;

-- ============================================================
-- Métadonnées des fichiers privés stockés dans Supabase Storage.
-- Les codecs sont retirés du MIME avant insertion :
-- video/webm;codecs=vp8,opus devient video/webm.
-- ============================================================
create table public.kelo_id_verification_files (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null,
  file_kind text not null,
  storage_path text not null unique,
  mime_type text not null,
  size_bytes bigint not null,
  created_at timestamptz not null default now(),

  constraint kelo_id_files_request_fkey
    foreign key (request_id)
    references public.kelo_id_verification_requests(id)
    on delete cascade,
  constraint kelo_id_files_kind_check
    check (file_kind in ('liveness_video', 'id_front', 'id_back')),
  constraint kelo_id_files_size_check
    check (size_bytes > 0 and size_bytes <= 83886080),
  constraint kelo_id_files_mime_check
    check (
      mime_type in (
        'image/jpeg',
        'image/png',
        'image/webp',
        'video/mp4',
        'video/webm',
        'video/quicktime'
      )
    ),
  constraint kelo_id_files_one_kind_per_request
    unique (request_id, file_kind)
);

-- ============================================================
-- Codes à usage unique pour la liaison Kelo Social.
-- ============================================================
create table public.kelo_id_link_tokens (
  id uuid primary key default gen_random_uuid(),
  subject_did text not null,
  code text not null unique,
  purpose text not null default 'kelo_social_verification',
  expires_at timestamptz not null,
  used_at timestamptz,
  created_at timestamptz not null default now(),

  constraint kelo_id_tokens_profile_fkey
    foreign key (subject_did)
    references public.kelo_id_profiles(did)
    on delete cascade,
  constraint kelo_id_tokens_purpose_check
    check (purpose = 'kelo_social_verification'),
  constraint kelo_id_tokens_code_check
    check (length(trim(code)) >= 6),
  constraint kelo_id_tokens_expiry_check
    check (expires_at > created_at),
  constraint kelo_id_tokens_used_check
    check (used_at is null or used_at >= created_at)
);

-- ============================================================
-- QR de liaison et QR de connexion rapide.
-- ============================================================
create table public.kelo_id_qr_challenges (
  id uuid primary key default gen_random_uuid(),
  purpose text not null,
  status text not null default 'pending',
  subject_did text,
  subject_handle text,
  client_state text,
  expires_at timestamptz not null,
  approved_at timestamptz,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),

  constraint kelo_id_qr_profile_fkey
    foreign key (subject_did)
    references public.kelo_id_profiles(did)
    on delete set null,
  constraint kelo_id_qr_purpose_check
    check (
      purpose in (
        'kelo_social_verification',
        'kelo_social_login'
      )
    ),
  constraint kelo_id_qr_status_check
    check (
      status in (
        'pending',
        'approved',
        'consumed',
        'cancelled',
        'expired'
      )
    ),
  constraint kelo_id_qr_expiry_check
    check (expires_at > created_at),
  constraint kelo_id_qr_approved_check
    check (approved_at is null or approved_at >= created_at),
  constraint kelo_id_qr_consumed_check
    check (consumed_at is null or consumed_at >= created_at)
);

-- ============================================================
-- Historique administratif.
-- ============================================================
create table public.kelo_id_audit_logs (
  id bigint generated always as identity primary key,
  actor_did text not null,
  action text not null,
  target_did text,
  request_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),

  constraint kelo_id_audit_request_fkey
    foreign key (request_id)
    references public.kelo_id_verification_requests(id)
    on delete set null,
  constraint kelo_id_audit_actor_check
    check (length(trim(actor_did)) > 0),
  constraint kelo_id_audit_action_check
    check (length(trim(action)) > 0)
);

-- ============================================================
-- Indexes.
-- ============================================================
create index idx_kelo_id_profiles_status
  on public.kelo_id_profiles(verification_status);
create index idx_kelo_id_profiles_handle
  on public.kelo_id_profiles(lower(handle));
create index idx_kelo_id_requests_status_created
  on public.kelo_id_verification_requests(status, created_at);
create index idx_kelo_id_requests_subject_created
  on public.kelo_id_verification_requests(subject_did, created_at desc);
create unique index one_pending_request_per_did
  on public.kelo_id_verification_requests(subject_did)
  where status = 'pending';
create index idx_kelo_id_files_request
  on public.kelo_id_verification_files(request_id);
create index idx_kelo_id_tokens_subject_created
  on public.kelo_id_link_tokens(subject_did, created_at desc);
create index idx_kelo_id_tokens_expiry
  on public.kelo_id_link_tokens(expires_at)
  where used_at is null;
create index idx_kelo_id_qr_status_expiry
  on public.kelo_id_qr_challenges(status, expires_at);
create index idx_kelo_id_qr_subject_created
  on public.kelo_id_qr_challenges(subject_did, created_at desc);
create index idx_kelo_id_audit_target_created
  on public.kelo_id_audit_logs(target_did, created_at desc);
create index idx_kelo_id_audit_request
  on public.kelo_id_audit_logs(request_id);

-- ============================================================
-- updated_at automatique.
-- ============================================================
create or replace function public.set_kelo_id_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger set_kelo_id_profiles_updated_at
before update on public.kelo_id_profiles
for each row
execute function public.set_kelo_id_updated_at();

create trigger set_kelo_id_requests_updated_at
before update on public.kelo_id_verification_requests
for each row
execute function public.set_kelo_id_updated_at();

-- ============================================================
-- Sécurité : accès uniquement depuis les routes serveur utilisant
-- SUPABASE_SERVICE_ROLE_KEY.
-- ============================================================
alter table public.kelo_id_profiles enable row level security;
alter table public.kelo_id_verification_requests enable row level security;
alter table public.kelo_id_verification_files enable row level security;
alter table public.kelo_id_link_tokens enable row level security;
alter table public.kelo_id_qr_challenges enable row level security;
alter table public.kelo_id_audit_logs enable row level security;

revoke all on table public.kelo_id_profiles from anon, authenticated;
revoke all on table public.kelo_id_verification_requests from anon, authenticated;
revoke all on table public.kelo_id_verification_files from anon, authenticated;
revoke all on table public.kelo_id_link_tokens from anon, authenticated;
revoke all on table public.kelo_id_qr_challenges from anon, authenticated;
revoke all on table public.kelo_id_audit_logs from anon, authenticated;
revoke all on sequence public.kelo_id_audit_logs_id_seq from anon, authenticated;

grant all on table public.kelo_id_profiles to service_role;
grant all on table public.kelo_id_verification_requests to service_role;
grant all on table public.kelo_id_verification_files to service_role;
grant all on table public.kelo_id_link_tokens to service_role;
grant all on table public.kelo_id_qr_challenges to service_role;
grant all on table public.kelo_id_audit_logs to service_role;
grant usage, select on sequence public.kelo_id_audit_logs_id_seq to service_role;

-- ============================================================
-- Bucket privé. Le bucket existant est mis à jour sans supprimer
-- directement les objets Storage.
-- ============================================================
insert into storage.buckets (
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types
)
values (
  'kelo-id-private',
  'kelo-id-private',
  false,
  83886080,
  array[
    'image/jpeg',
    'image/png',
    'image/webp',
    'video/mp4',
    'video/webm',
    'video/quicktime'
  ]
)
on conflict (id) do update set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ============================================================
-- Nettoyage des codes et QR expirés.
-- ============================================================
create or replace function public.cleanup_expired_kelo_id_records()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.kelo_id_qr_challenges
  set status = 'expired'
  where status = 'pending'
    and expires_at < now();

  delete from public.kelo_id_link_tokens
  where (
      used_at is not null
      and used_at < now() - interval '30 days'
    )
    or (
      used_at is null
      and expires_at < now() - interval '7 days'
    );

  delete from public.kelo_id_qr_challenges
  where status in ('consumed', 'expired', 'cancelled')
    and created_at < now() - interval '30 days';
end;
$$;

revoke all on function public.cleanup_expired_kelo_id_records() from public;
grant execute on function public.cleanup_expired_kelo_id_records()
  to service_role;

commit;
