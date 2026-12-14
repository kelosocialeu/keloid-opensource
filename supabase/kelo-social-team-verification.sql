-- Kelo ID — synchronisation des vérifications effectuées par l’équipe Kelo Social.
-- À appliquer une seule fois sur la base Kelo ID existante.

begin;

alter table public.kelo_id_profiles
  add column if not exists verification_source text not null default 'kelo-id';

alter table public.kelo_id_profiles
  drop constraint if exists kelo_id_profiles_verification_type_check;

alter table public.kelo_id_profiles
  add constraint kelo_id_profiles_verification_type_check
  check (verification_type in ('human', 'enterprise', 'media', 'university', 'association', 'institution', 'political-party', 'ai'));

alter table public.kelo_id_profiles
  drop constraint if exists kelo_id_profiles_verification_source_check;

alter table public.kelo_id_profiles
  add constraint kelo_id_profiles_verification_source_check
  check (verification_source in ('kelo-id', 'kelo-social-team'));

commit;
