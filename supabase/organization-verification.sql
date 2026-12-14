-- ============================================================
-- KELO ID — EXTENSION VÉRIFICATION DES ORGANISATIONS
-- À exécuter une seule fois après supabase/schema.sql.
-- Ce script ne supprime aucune donnée existante.
-- ============================================================

begin;

alter table public.kelo_id_profiles
  add column if not exists verification_type text not null default 'human';

alter table public.kelo_id_profiles
  drop constraint if exists kelo_id_profiles_verification_type_check;

alter table public.kelo_id_profiles
  add constraint kelo_id_profiles_verification_type_check
  check (
    verification_type in (
      'human',
      'enterprise',
      'media',
      'university',
      'association',
      'institution'
    )
  );

create table if not exists public.kelo_id_organization_requests (
  id uuid primary key default gen_random_uuid(),
  subject_did text not null,
  subject_handle text not null,
  organization_type text not null,
  status text not null default 'pending',
  legal_name text not null,
  public_name text not null,
  registration_number text not null,
  country text not null,
  website_url text not null,
  professional_email text not null,
  representative_name text not null,
  representative_role text not null,
  official_registry_url text not null,
  ai_provider text,
  ai_model text,
  ai_score integer,
  ai_auto_approved boolean not null default false,
  ai_report jsonb,
  reviewed_at timestamptz,
  reviewed_by_did text,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint kelo_id_org_profile_fkey
    foreign key (subject_did)
    references public.kelo_id_profiles(did)
    on delete cascade,
  constraint kelo_id_org_type_check
    check (
      organization_type in (
        'enterprise',
        'media',
        'university',
        'association',
        'institution'
      )
    ),
  constraint kelo_id_org_status_check
    check (status in ('pending', 'approved', 'rejected')),
  constraint kelo_id_org_score_check
    check (ai_score is null or ai_score between 0 and 100),
  constraint kelo_id_org_required_text_check
    check (
      length(trim(legal_name)) > 0
      and length(trim(public_name)) > 0
      and length(trim(registration_number)) > 0
      and length(trim(country)) > 0
      and length(trim(website_url)) > 0
      and length(trim(professional_email)) > 0
      and length(trim(representative_name)) > 0
      and length(trim(representative_role)) > 0
      and length(trim(official_registry_url)) > 0
    )
);

create unique index if not exists one_pending_organization_request_per_did
  on public.kelo_id_organization_requests(subject_did)
  where status = 'pending';

create index if not exists idx_kelo_id_org_status_created
  on public.kelo_id_organization_requests(status, created_at);

create index if not exists idx_kelo_id_org_subject_created
  on public.kelo_id_organization_requests(subject_did, created_at desc);

create or replace trigger set_kelo_id_org_requests_updated_at
before update on public.kelo_id_organization_requests
for each row
execute function public.set_kelo_id_updated_at();

alter table public.kelo_id_organization_requests enable row level security;
revoke all on table public.kelo_id_organization_requests from anon, authenticated;
grant all on table public.kelo_id_organization_requests to service_role;

commit;
