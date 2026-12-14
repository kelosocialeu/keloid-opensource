-- Kelo ID — migration pour la vérification NFC d'identité
-- À exécuter une fois dans Supabase SQL Editor sur une base Kelo ID existante.

begin;

-- La vérification NFC n'utilise pas de challenge vidéo de vivacité.
alter table public.kelo_id_verification_requests
  alter column liveness_challenge drop not null;

-- Ajoute la méthode native NFC aux méthodes autorisées.
alter table public.kelo_id_verification_requests
  drop constraint if exists kelo_id_requests_method_check;

alter table public.kelo_id_verification_requests
  add constraint kelo_id_requests_method_check
  check (method in ('personal_video', 'identity_card_video', 'nfc_identity'));

-- Pour NFC, nom et prénom doivent être présents car ils sont comparés aux données DG1/MRZ.
alter table public.kelo_id_verification_requests
  drop constraint if exists kelo_id_requests_personal_names_check;

alter table public.kelo_id_verification_requests
  add constraint kelo_id_requests_personal_names_check
  check (
    method not in ('personal_video', 'nfc_identity')
    or (
      first_name is not null
      and length(trim(first_name)) > 0
      and last_name is not null
      and length(trim(last_name)) > 0
    )
  );

commit;
