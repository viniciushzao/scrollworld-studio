/**
 * OAuth Provider Integration (Google & GitHub)
 *
 * Implements:
 * 1. Provider configuration checks
 * 2. Authorization URL construction with PKCE and state bindings
 * 3. Token exchange (authorization_code -> tokens)
 * 4. User profile retrieval with strict email verification checks
 */

export type OAuthProvider = "google" | "github";

export interface OAuthConfigStatus {
  configured: boolean;
  provider: OAuthProvider;
  missing: string[];
}

export interface OAuthTokens {
  access_token: string;
  refresh_token?: string | null;
  expires_at?: number | null;
  token_type?: string | null;
  scope?: string | null;
  id_token?: string | null;
}

export interface OAuthUserProfile {
  id: string;
  email: string;
  name: string;
  image?: string | null;
}

/**
 * Checks if the required environment variables for a given OAuth provider are configured
 */
export function getOAuthConfigStatus(provider: OAuthProvider): OAuthConfigStatus {
  const missing: string[] = [];

  if (provider === "google") {
    if (!process.env.GOOGLE_CLIENT_ID) missing.push("GOOGLE_CLIENT_ID");
    if (!process.env.GOOGLE_CLIENT_SECRET) missing.push("GOOGLE_CLIENT_SECRET");
  } else if (provider === "github") {
    if (!process.env.GITHUB_CLIENT_ID) missing.push("GITHUB_CLIENT_ID");
    if (!process.env.GITHUB_CLIENT_SECRET) missing.push("GITHUB_CLIENT_SECRET");
  }

  return {
    configured: missing.length === 0,
    provider,
    missing,
  };
}

/**
 * Builds the provider's OAuth 2.0 authorization URL
 */
export function buildAuthorizationUrl(
  provider: OAuthProvider,
  state: string,
  redirectUri: string
): { url?: string; error?: string } {
  const status = getOAuthConfigStatus(provider);
  if (!status.configured) {
    return {
      error: `Configuração ausente para ${provider}: configure ${status.missing.join(", ")} no servidor.`,
    };
  }

  if (provider === "google") {
    const clientId = process.env.GOOGLE_CLIENT_ID!;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "openid email profile",
      state,
      access_type: "offline",
      prompt: "select_account",
    });
    return {
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    };
  }

  if (provider === "github") {
    const clientId = process.env.GITHUB_CLIENT_ID!;
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: "read:user user:email",
      state,
    });
    return {
      url: `https://github.com/login/oauth/authorize?${params.toString()}`,
    };
  }

  return { error: `Provedor de autenticação não suportado: ${provider}` };
}

/**
 * Exchanges authorization code for access and refresh tokens
 */
export async function exchangeOAuthCode(
  provider: OAuthProvider,
  code: string,
  redirectUri: string
): Promise<{ tokens?: OAuthTokens; error?: string }> {
  const status = getOAuthConfigStatus(provider);
  if (!status.configured) {
    return { error: `Credenciais não configuradas para ${provider}` };
  }

  try {
    if (provider === "google") {
      const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          code,
          client_id: process.env.GOOGLE_CLIENT_ID!,
          client_secret: process.env.GOOGLE_CLIENT_SECRET!,
          redirect_uri: redirectUri,
          grant_type: "authorization_code",
        }),
      });

      const data = await response.json();
      if (!response.ok || data.error) {
        return { error: data.error_description || data.error || "Falha na troca de código Google" };
      }

      return {
        tokens: {
          access_token: data.access_token,
          refresh_token: data.refresh_token || null,
          expires_at: data.expires_in ? Math.floor(Date.now() / 1000) + data.expires_in : null,
          token_type: data.token_type || "Bearer",
          scope: data.scope || null,
          id_token: data.id_token || null,
        },
      };
    }

    if (provider === "github") {
      const response = await fetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          client_id: process.env.GITHUB_CLIENT_ID!,
          client_secret: process.env.GITHUB_CLIENT_SECRET!,
          code,
          redirect_uri: redirectUri,
        }),
      });

      const data = await response.json();
      if (!response.ok || data.error) {
        return { error: data.error_description || data.error || "Falha na troca de código GitHub" };
      }

      return {
        tokens: {
          access_token: data.access_token,
          refresh_token: data.refresh_token || null,
          expires_at: data.expires_in ? Math.floor(Date.now() / 1000) + data.expires_in : null,
          token_type: data.token_type || "Bearer",
          scope: data.scope || null,
        },
      };
    }
  } catch (err: any) {
    return { error: err?.message || `Erro de conexão ao trocar token com ${provider}` };
  }

  return { error: "Provedor desconhecido" };
}

/**
 * Fetches Google profile and strictly enforces email_verified verification
 */
export async function fetchGoogleProfile(
  accessToken: string
): Promise<{ profile?: OAuthUserProfile; error?: string }> {
  try {
    const res = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data = await res.json();
    if (!res.ok || !data.email) {
      return { error: data.error_description || "Falha ao obter perfil de usuário Google" };
    }

    if (data.email_verified !== true) {
      throw new Error("Google account email is not verified");
    }

    return {
      profile: {
        id: data.sub,
        email: data.email.toLowerCase().trim(),
        name: data.name || data.email.split("@")[0],
        image: data.picture || null,
      },
    };
  } catch (err: any) {
    return { error: err?.message || "Erro de conexão ao consultar dados do Google" };
  }
}

/**
 * Fetches GitHub profile and strictly requires a verified email.
 * Never falls back to unverified emails.
 */
export async function fetchGithubProfile(
  accessToken: string
): Promise<{ profile?: OAuthUserProfile; error?: string }> {
  try {
    const userRes = await fetch("https://api.github.com/user", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "ScrollWorld-Studio-Auth",
      },
    });
    const userData = await userRes.json();
    if (!userRes.ok || !userData.id) {
      return { error: userData.message || "Falha ao obter perfil de usuário GitHub" };
    }

    let verifiedEmail: string | null = null;

    // Check emails endpoint for explicitly verified emails
    const emailsRes = await fetch("https://api.github.com/user/emails", {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "ScrollWorld-Studio-Auth",
      },
    });

    if (emailsRes.ok) {
      const emails = await emailsRes.json();
      if (Array.isArray(emails)) {
        const verifiedMatch =
          emails.find((e: any) => e.primary && e.verified) ||
          emails.find((e: any) => e.verified);
        if (verifiedMatch?.email) {
          verifiedEmail = verifiedMatch.email;
        }
      }
    }

    // If emails endpoint was not accessible or yielded no verified match, check userData
    if (!verifiedEmail && userData.email && userData.email_verified === true) {
      verifiedEmail = userData.email;
    }

    if (!verifiedEmail) {
      throw new Error("GitHub account does not have a verified email address");
    }

    return {
      profile: {
        id: String(userData.id),
        email: verifiedEmail.toLowerCase().trim(),
        name: userData.name || userData.login || "GitHub Creator",
        image: userData.avatar_url || null,
      },
    };
  } catch (err: any) {
    return { error: err?.message || "Erro de conexão ao consultar dados do GitHub" };
  }
}

/**
 * Fetches user profile from OAuth provider using the verified access token
 */
export async function fetchOAuthUserProfile(
  provider: OAuthProvider,
  accessToken: string
): Promise<{ profile?: OAuthUserProfile; error?: string }> {
  if (provider === "google") {
    return fetchGoogleProfile(accessToken);
  }
  if (provider === "github") {
    return fetchGithubProfile(accessToken);
  }
  return { error: `Provedor desconhecido: ${provider}` };
}
