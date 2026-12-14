import {
  OrganizationEvidence,
  OrganizationVerificationType,
} from "@/lib/organization-verification";

interface ReviewInput {
  organizationType: OrganizationVerificationType;
  legalName: string;
  publicName: string;
  registrationNumber: string;
  country: string;
  websiteUrl: string;
  professionalEmail: string;
  representativeName: string;
  representativeRole: string;
  officialRegistryUrl: string;
  websiteText: string;
  registryText: string;
}

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();

  if (!value) {
    throw new Error(`Variable ${name} manquante.`);
  }

  return value;
}

function asBoolean(value: unknown): boolean {
  return value === true;
}

function asStringArray(value: unknown): string[] {
  return Array.isArray(value)
    ? value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean)
        .slice(0, 10)
    : [];
}

export async function reviewOrganizationWithGroq(
  input: ReviewInput
): Promise<OrganizationEvidence> {
  const apiKey = requiredEnv("GROQ_API_KEY");
  const model =
    process.env.GROQ_MODEL?.trim() ||
    "llama-3.3-70b-versatile";

  const response = await fetch(
    "https://api.groq.com/openai/v1/chat/completions",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        store: false,
        response_format: {
          type: "json_object",
        },
        messages: [
          {
            role: "system",
            content:
              "Tu analyses un dossier de vérification d'organisation pour Kelo ID. Tu dois uniquement comparer les informations et extraits fournis. N'invente jamais de donnée absente. Une correspondance n'est vraie que si les preuves fournies la soutiennent clairement. Pour un parti politique, traite comme preuves officielles pertinentes le registre officiel des partis, une autorité électorale compétente, une publication administrative ou toute autre source publique officielle équivalente. Vérifie notamment l'existence légale du parti, son nom officiel, son identifiant ou numéro d'enregistrement lorsqu'il existe, son site officiel, son statut actif, et la cohérence avec son représentant. Ne juge jamais ses opinions, son programme, son idéologie ou ses chances électorales : seule l'authenticité et l'existence de l'organisation doivent être évaluées. Retourne uniquement un objet JSON avec legalNameMatch, registrationNumberMatch, officialWebsiteMatch, officialEmailMatch, representativeMatch, activeStatusConfirmed, criticalContradictions et summary.",
          },
          {
            role: "user",
            content: JSON.stringify(input),
          },
        ],
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(30_000),
    }
  );

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(
      `Analyse Groq impossible (${response.status})${
        text ? ` : ${text.slice(0, 300)}` : ""
      }`
    );
  }

  const data = await response.json();
  const raw = data?.choices?.[0]?.message?.content;

  if (typeof raw !== "string") {
    throw new Error("Groq n'a retourné aucun rapport exploitable.");
  }

  let parsed: any;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Le rapport Groq n'est pas un JSON valide.");
  }

  return {
    legalNameMatch: asBoolean(parsed.legalNameMatch),
    registrationNumberMatch: asBoolean(
      parsed.registrationNumberMatch
    ),
    officialWebsiteMatch: asBoolean(
      parsed.officialWebsiteMatch
    ),
    officialEmailMatch: asBoolean(
      parsed.officialEmailMatch
    ),
    representativeMatch: asBoolean(
      parsed.representativeMatch
    ),
    activeStatusConfirmed: asBoolean(
      parsed.activeStatusConfirmed
    ),
    criticalContradictions: asStringArray(
      parsed.criticalContradictions
    ),
    summary:
      typeof parsed.summary === "string"
        ? parsed.summary.trim().slice(0, 2_000)
        : "Analyse terminée.",
  };
}
