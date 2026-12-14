export type NfcIdentityCountryProfile = {
  code: string;
  label: string;
  documentLabel: string;
  accessMethod: "can" | "mrz";
  nfcIdentityCard: boolean;
  note?: string;
};

export const NFC_IDENTITY_COUNTRIES: readonly NfcIdentityCountryProfile[] = [
  { code: "BE", label: "Belgique", documentLabel: "Carte d’identité électronique (eID)", accessMethod: "mrz", nfcIdentityCard: true },
  { code: "FR", label: "France", documentLabel: "Carte nationale d’identité électronique (CNIe)", accessMethod: "can", nfcIdentityCard: true },
  { code: "IT", label: "Italie", documentLabel: "Carta d’Identità Elettronica (CIE)", accessMethod: "can", nfcIdentityCard: true },
  { code: "ES", label: "Espagne", documentLabel: "DNI electrónico (DNIe)", accessMethod: "can", nfcIdentityCard: true },
  { code: "PT", label: "Portugal", documentLabel: "Cartão de Cidadão", accessMethod: "can", nfcIdentityCard: true },
  { code: "NL", label: "Pays-Bas", documentLabel: "Carte d’identité néerlandaise", accessMethod: "can", nfcIdentityCard: true },
  { code: "DE", label: "Allemagne", documentLabel: "Personalausweis", accessMethod: "can", nfcIdentityCard: true },
] as const;

export const NFC_IDENTITY_COUNTRY_CODES = new Set(
  NFC_IDENTITY_COUNTRIES.map((country) => country.code),
);

export function getNfcIdentityCountryProfile(code: string) {
  return NFC_IDENTITY_COUNTRIES.find((country) => country.code === code.toUpperCase());
}
