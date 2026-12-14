export const ORGANIZATION_TYPES = [
  "enterprise",
  "media",
  "university",
  "association",
  "institution",
  "political_party",
] as const;

export type OrganizationVerificationType =
  (typeof ORGANIZATION_TYPES)[number];

export const ORGANIZATION_TYPE_LABELS: Record<
  OrganizationVerificationType,
  string
> = {
  enterprise: "Entreprise",
  media: "Média",
  university: "Université",
  association: "Association",
  institution: "Institution",
  political_party: "Parti politique",
};

export interface OrganizationEvidence {
  legalNameMatch: boolean;
  registrationNumberMatch: boolean;
  officialWebsiteMatch: boolean;
  officialEmailMatch: boolean;
  representativeMatch: boolean;
  activeStatusConfirmed: boolean;
  criticalContradictions: string[];
  summary: string;
}

export interface OrganizationScoreResult {
  score: number;
  autoApproved: boolean;
  breakdown: {
    legalRegistry: number;
    websiteControl: number;
    legalIdentity: number;
    representative: number;
    professionalEmail: number;
    publicPresence: number;
  };
}

export function isOrganizationVerificationType(
  value: unknown
): value is OrganizationVerificationType {
  return ORGANIZATION_TYPES.includes(
    value as OrganizationVerificationType
  );
}

export function calculateOrganizationScore(
  evidence: OrganizationEvidence
): OrganizationScoreResult {
  const breakdown = {
    legalRegistry:
      evidence.activeStatusConfirmed &&
      evidence.registrationNumberMatch
        ? 30
        : 0,
    websiteControl: evidence.officialWebsiteMatch ? 20 : 0,
    legalIdentity: evidence.legalNameMatch ? 15 : 0,
    representative: evidence.representativeMatch ? 15 : 0,
    professionalEmail: evidence.officialEmailMatch ? 10 : 0,
    publicPresence:
      evidence.officialWebsiteMatch &&
      evidence.legalNameMatch
        ? 10
        : 0,
  };

  const score = Object.values(breakdown).reduce(
    (total, value) => total + value,
    0
  );

  return {
    score,
    autoApproved:
      score >= 80 &&
      evidence.criticalContradictions.length === 0,
    breakdown,
  };
}
