import type { KeloIdSession } from "@/lib/session";

export interface KeloSocialAppPassword {
  name: string;
  password: string;
  createdAt: string;
  privileged?: boolean;
}

interface ListedAppPassword {
  name?: string;
  createdAt?: string;
  privileged?: boolean;
}

const PDS_REQUEST_TIMEOUT_MS = 10_000;

function normalizePdsUrl(value: string): string {
  return value.trim().replace(/\/$/, "");
}

function pdsRequestSignal(): AbortSignal {
  return AbortSignal.timeout(PDS_REQUEST_TIMEOUT_MS);
}

function isTimeoutError(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === "TimeoutError" || error.name === "AbortError")
  );
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.message === "string" && data.message.trim()) {
      return data.message.trim();
    }
    if (typeof data?.error === "string" && data.error.trim()) {
      return data.error.trim();
    }
  } catch {
    // Le message générique de l'appelant sera utilisé.
  }

  return "";
}

function buildAppPasswordName(): string {
  return `Kelo Social ${Date.now().toString(36)}`.slice(0, 32);
}

async function cleanupStaleKeloSocialPasswords(
  pdsUrl: string,
  accessJwt: string
): Promise<void> {
  const baseUrl = normalizePdsUrl(pdsUrl);

  try {
    const listResponse = await fetch(
      `${baseUrl}/xrpc/com.atproto.server.listAppPasswords`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessJwt}`,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: pdsRequestSignal(),
      }
    );

    if (!listResponse.ok) {
      console.warn(
        "[kelo-social-app-password:list]",
        listResponse.status,
        await readErrorMessage(listResponse)
      );
      return;
    }

    const data = (await listResponse.json()) as {
      passwords?: ListedAppPassword[];
    };

    const staleNames = (data.passwords || [])
      .map((entry) => String(entry?.name || "").trim())
      .filter((name) => /^Kelo Social(?:\s|$)/i.test(name));

    for (const name of staleNames) {
      try {
        const revokeResponse = await fetch(
          `${baseUrl}/xrpc/com.atproto.server.revokeAppPassword`,
          {
            method: "POST",
            headers: {
              Authorization: `Bearer ${accessJwt}`,
              Accept: "application/json",
              "Content-Type": "application/json",
            },
            body: JSON.stringify({ name }),
            cache: "no-store",
            signal: pdsRequestSignal(),
          }
        );

        if (!revokeResponse.ok) {
          console.warn(
            "[kelo-social-app-password:revoke]",
            name,
            revokeResponse.status,
            await readErrorMessage(revokeResponse)
          );
        }
      } catch (error) {
        console.warn("[kelo-social-app-password:revoke]", name, error);
      }
    }
  } catch (error) {
    console.warn("[kelo-social-app-password:cleanup]", error);
  }
}

async function requestAppPassword(
  pdsUrl: string,
  accessJwt: string,
  privileged: boolean,
  name: string
): Promise<KeloSocialAppPassword> {
  let response: Response;

  try {
    response = await fetch(
      `${normalizePdsUrl(pdsUrl)}/xrpc/com.atproto.server.createAppPassword`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessJwt}`,
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name,
          privileged,
        }),
        cache: "no-store",
        signal: pdsRequestSignal(),
      }
    );
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new Error(
        "Le PDS met trop de temps à préparer l’accès Kelo Social. La connexion Kelo ID reste disponible."
      );
    }
    throw error;
  }

  if (!response.ok) {
    const detail = await readErrorMessage(response);
    const error = new Error(
      detail ||
        `Le PDS a refusé la création de l’accès Kelo Social (${response.status}).`
    );
    Object.assign(error, { status: response.status });
    throw error;
  }

  const data = (await response.json()) as Partial<KeloSocialAppPassword>;

  if (!data.password || !data.name) {
    throw new Error(
      "Le PDS a retourné un accès Kelo Social incomplet."
    );
  }

  return {
    name: data.name,
    password: data.password,
    createdAt: data.createdAt || new Date().toISOString(),
    privileged: data.privileged ?? privileged,
  };
}

export async function createKeloSocialAppPassword(
  pdsUrl: string,
  accessJwt: string
): Promise<KeloSocialAppPassword> {
  await cleanupStaleKeloSocialPasswords(pdsUrl, accessJwt);

  const name = buildAppPasswordName();

  try {
    return await requestAppPassword(pdsUrl, accessJwt, true, name);
  } catch (privilegedError) {
    console.warn(
      "[kelo-social-app-password:privileged-fallback]",
      privilegedError
    );

    try {
      return await requestAppPassword(
        pdsUrl,
        accessJwt,
        false,
        buildAppPasswordName()
      );
    } catch (standardError) {
      console.error(
        "[kelo-social-app-password:standard]",
        standardError
      );

      throw new Error(
        standardError instanceof Error && standardError.message
          ? standardError.message
          : privilegedError instanceof Error && privilegedError.message
            ? privilegedError.message
            : "Votre PDS n’a pas pu préparer l’accès sécurisé Kelo Social."
      );
    }
  }
}

export async function createKeloSocialSession(
  pdsUrl: string,
  identifier: string,
  appPassword: string
): Promise<KeloIdSession> {
  let response: Response;

  try {
    response = await fetch(
      `${normalizePdsUrl(pdsUrl)}/xrpc/com.atproto.server.createSession`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          identifier,
          password: appPassword,
        }),
        cache: "no-store",
        signal: pdsRequestSignal(),
      }
    );
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new Error(
        "Le PDS met trop de temps à confirmer l’accès Kelo Social."
      );
    }
    throw error;
  }

  if (!response.ok) {
    const detail = await readErrorMessage(response);
    throw new Error(
      detail ||
        "L’accès Kelo Social enregistré dans Kelo ID n’est plus valide. Reconnectez-vous une fois à Kelo ID pour le recréer."
    );
  }

  const data = (await response.json()) as {
    accessJwt?: string;
    refreshJwt?: string;
    handle?: string;
    did?: string;
  };

  if (
    !data.accessJwt ||
    !data.refreshJwt ||
    !data.handle ||
    !data.did
  ) {
    throw new Error(
      "Le PDS a retourné une session Kelo Social incomplète."
    );
  }

  return {
    did: data.did,
    handle: data.handle,
    accessJwt: data.accessJwt,
    refreshJwt: data.refreshJwt,
    pdsUrl: normalizePdsUrl(pdsUrl),
  };
}
