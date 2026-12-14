-- Kelo ID — accès QR Kelo Social réutilisable
-- Ajoute un mot de passe d’application AT Protocol chiffré, dédié à Kelo Social.
-- Ce secret est créé automatiquement lors d’une connexion normale à Kelo ID.

begin;

alter table public.kelo_id_profiles
  add column if not exists kelo_social_app_password_encrypted text,
  add column if not exists kelo_social_app_password_created_at timestamptz;

commit;
