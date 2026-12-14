create table if not exists public.kelo_id_nfc_device_keys (
  id uuid primary key default gen_random_uuid(),
  subject_did text not null,
  key_id text not null,
  algorithm text not null check (algorithm = 'ES256'),
  public_key_pem text not null,
  platform text not null default 'android',
  device_label text,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  revoked_at timestamptz,
  unique(subject_did, key_id)
);

create index if not exists kelo_id_nfc_device_keys_subject_idx
  on public.kelo_id_nfc_device_keys(subject_did)
  where revoked_at is null;

alter table public.kelo_id_nfc_device_keys enable row level security;

revoke all on public.kelo_id_nfc_device_keys from anon, authenticated;

comment on table public.kelo_id_nfc_device_keys is
  'Clés publiques P-256 générées par installation Kelo ID. La clé privée reste non exportable dans Android Keystore.';
