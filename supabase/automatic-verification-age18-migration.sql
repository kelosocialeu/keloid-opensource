-- Kelo ID — vérification automatique + âge minimum 18 ans
-- À appliquer sur la base Kelo ID existante.

begin;

-- Autorise le nouveau parcours automatique tout en conservant les 2 parcours
-- manuels et la vérification NFC mobile.
alter table public.kelo_id_verification_requests
  drop constraint if exists kelo_id_requests_method_check;

alter table public.kelo_id_verification_requests
  add constraint kelo_id_requests_method_check
  check (method in (
    'personal_video',
    'identity_card_video',
    'automatic_document_video',
    'nfc_identity'
  ));

-- Le mode automatique collecte nom/prénom pour comparer le document.
alter table public.kelo_id_verification_requests
  drop constraint if exists kelo_id_requests_personal_names_check;

alter table public.kelo_id_verification_requests
  add constraint kelo_id_requests_personal_names_check
  check (
    method not in ('personal_video', 'automatic_document_video', 'nfc_identity')
    or (
      first_name is not null
      and length(trim(first_name)) > 0
      and last_name is not null
      and length(trim(last_name)) > 0
    )
  );

-- NFC ne possède pas de challenge vidéo.
alter table public.kelo_id_verification_requests
  alter column liveness_challenge drop not null;

-- Barrière base de données supplémentaire : aucune nouvelle demande d'une
-- personne mineure ne peut être créée, même si un client contourne l'UI/API.
create or replace function public.kelo_id_enforce_minimum_age()
returns trigger
language plpgsql
as $$
begin
  if new.birth_date > (current_date - interval '18 years')::date then
    raise exception 'Kelo ID est réservé aux personnes âgées de 18 ans ou plus.';
  end if;
  return new;
end;
$$;

drop trigger if exists kelo_id_minimum_age_18 on public.kelo_id_verification_requests;
create trigger kelo_id_minimum_age_18
before insert or update of birth_date
on public.kelo_id_verification_requests
for each row execute function public.kelo_id_enforce_minimum_age();

commit;
