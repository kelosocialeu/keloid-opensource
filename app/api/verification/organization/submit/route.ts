import crypto from "crypto";
import { NextResponse } from "next/server";

import { getSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase";
import { reviewOrganizationWithGroq } from "@/lib/groq-organization-review";
import {
  calculateOrganizationScore,
  isOrganizationVerificationType,
} from "@/lib/organization-verification";

export const runtime = "nodejs";

function clean(value: unknown, max = 300): string {
  return typeof value === "string"
    ? value.trim().slice(0, max)
    : "";
}

function createCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(12);
  const raw = Array.from(
    bytes,
    (byte) => alphabet[byte % alphabet.length]
  ).join("");

  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}

function safePublicUrl(value: string): URL {
  let url: URL;

  try {
    url = new URL(value);
  } catch {
    throw new Error("Une URL fournie est invalide.");
  }

  if (url.protocol !== "https:") {
    throw new Error("Les liens doivent utiliser HTTPS.");
  }

  const host = url.hostname.toLowerCase();

  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host === "::1" ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  ) {
    throw new Error("Adresse privée ou locale interdite.");
  }

  return url;
}

async function fetchPublicText(url: URL): Promise<string> {
  try {
    const response = await fetch(url.toString(), {
      headers: {
        Accept: "text/html,text/plain,application/json",
        "User-Agent": "KeloID-Organization-Verification/1.0",
      },
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });

    if (!response.ok) {
      return `Page inaccessible (${response.status}).`;
    }

    const contentType = response.headers.get("content-type") || "";

    if (
      !contentType.includes("text/") &&
      !contentType.includes("json")
    ) {
      return "Contenu non textuel.";
    }

    return (await response.text())
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 18_000);
  } catch {
    return "Page inaccessible ou délai dépassé.";
  }
}

export async function POST(request: Request) {
  const session = getSession();

  if (!session) {
    return NextResponse.json(
      { error: "Connexion requise." },
      { status: 401 }
    );
  }

  try {
    const body = await request.json();
    const organizationType = body?.organizationType;
    const legalName = clean(body?.legalName, 200);
    const publicName = clean(body?.publicName, 200);
    const registrationNumber = clean(
      body?.registrationNumber,
      120
    );
    const country = clean(body?.country, 100);
    const websiteUrl = clean(body?.websiteUrl, 500);
    const professionalEmail = clean(
      body?.professionalEmail,
      254
    ).toLowerCase();
    const representativeName = clean(
      body?.representativeName,
      160
    );
    const representativeRole = clean(
      body?.representativeRole,
      160
    );
    const officialRegistryUrl = clean(
      body?.officialRegistryUrl,
      500
    );

    if (
      !isOrganizationVerificationType(organizationType) ||
      !legalName ||
      !publicName ||
      !registrationNumber ||
      !country ||
      !websiteUrl ||
      !professionalEmail ||
      !representativeName ||
      !representativeRole ||
      !officialRegistryUrl ||
      body?.consent !== "yes"
    ) {
      return NextResponse.json(
        { error: "Informations obligatoires manquantes." },
        { status: 400 }
      );
    }

    const website = safePublicUrl(websiteUrl);
    const registry = safePublicUrl(officialRegistryUrl);
    const emailDomain = professionalEmail.split("@")[1] || "";

    if (!emailDomain) {
      return NextResponse.json(
        { error: "Adresse e-mail professionnelle invalide." },
        { status: 400 }
      );
    }

    const [websiteText, registryText] = await Promise.all([
      fetchPublicText(website),
      fetchPublicText(registry),
    ]);

    const evidence = await reviewOrganizationWithGroq({
      organizationType,
      legalName,
      publicName,
      registrationNumber,
      country,
      websiteUrl: website.toString(),
      professionalEmail,
      representativeName,
      representativeRole,
      officialRegistryUrl: registry.toString(),
      websiteText:
        `Domaine e-mail: ${emailDomain}. Domaine du site: ${website.hostname}. ` +
        websiteText,
      registryText,
    });

    const scoreResult = calculateOrganizationScore(evidence);
    const now = new Date().toISOString();
    const status = scoreResult.autoApproved
      ? "approved"
      : "pending";
    const supabase = getSupabaseAdmin();

    const { data: existingProfile, error: profileReadError } =
      await supabase
        .from("kelo_id_profiles")
        .select("verification_status")
        .eq("did", session.did)
        .maybeSingle();

    if (profileReadError) {
      throw profileReadError;
    }

    if (
      ["pending", "approved"].includes(
        existingProfile?.verification_status || ""
      )
    ) {
      return NextResponse.json(
        {
          error:
            "Une vérification est déjà active pour ce compte.",
        },
        { status: 409 }
      );
    }

    const { error: profileUpsertError } = await supabase
      .from("kelo_id_profiles")
      .upsert(
        {
          did: session.did,
          handle: session.handle,
          verification_status: status,
          verification_type: organizationType,
          verified_at: scoreResult.autoApproved ? now : null,
        },
        { onConflict: "did" }
      );

    if (profileUpsertError) {
      throw profileUpsertError;
    }

    const { data: organizationRequest, error: insertError } =
      await supabase
        .from("kelo_id_organization_requests")
        .insert({
          subject_did: session.did,
          subject_handle: session.handle,
          organization_type: organizationType,
          status,
          legal_name: legalName,
          public_name: publicName,
          registration_number: registrationNumber,
          country,
          website_url: website.toString(),
          professional_email: professionalEmail,
          representative_name: representativeName,
          representative_role: representativeRole,
          official_registry_url: registry.toString(),
          ai_provider: "groq",
          ai_model:
            process.env.GROQ_MODEL ||
            "llama-3.3-70b-versatile",
          ai_score: scoreResult.score,
          ai_auto_approved: scoreResult.autoApproved,
          ai_report: {
            evidence,
            breakdown: scoreResult.breakdown,
          },
          reviewed_at: scoreResult.autoApproved ? now : null,
          reviewed_by_did: scoreResult.autoApproved
            ? "system:groq-score"
            : null,
        })
        .select("id")
        .single();

    if (insertError) {
      throw insertError;
    }

    if (scoreResult.autoApproved) {
      await supabase
        .from("kelo_id_link_tokens")
        .delete()
        .eq("subject_did", session.did)
        .is("used_at", null);

      await supabase.from("kelo_id_link_tokens").insert({
        subject_did: session.did,
        code: createCode(),
        purpose: "kelo_social_verification",
        expires_at: new Date(
          Date.now() + 30 * 24 * 60 * 60 * 1000
        ).toISOString(),
      });
    }

    await supabase.from("kelo_id_audit_logs").insert({
      actor_did: session.did,
      action: scoreResult.autoApproved
        ? "organization_auto_approved"
        : "organization_review_required",
      target_did: session.did,
      metadata: {
        organization_request_id: organizationRequest.id,
        organization_type: organizationType,
        score: scoreResult.score,
      },
    });

    return NextResponse.json({
      success: true,
      requestId: organizationRequest.id,
      score: scoreResult.score,
      autoApproved: scoreResult.autoApproved,
      status,
    });
  } catch (error) {
    console.error("[organization/submit]", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Analyse impossible.",
      },
      { status: 500 }
    );
  }
}
