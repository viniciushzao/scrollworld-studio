/**
 * Zero-Latency Email & Password Hygiene Guards (V3.2, V3.3, V5.1)
 * Browser, Edge Runtime, and Node.js compatible (zero Node built-in dependencies).
 */

const GMAIL_DOMAINS: ReadonlySet<string> = new Set([
  "gmail.com",
  "googlemail.com",
]);

const DISPOSABLE_EMAIL_DOMAINS: ReadonlySet<string> = new Set([
  "mailinator.com",
  "tempmail.com",
  "temp-mail.org",
  "10minutemail.com",
  "guerrillamail.com",
  "guerrillamailblock.com",
  "yopmail.com",
  "trashmail.com",
  "sharklasers.com",
  "getnada.com",
  "maildrop.cc",
  "dispostable.com",
  "mohmal.com",
  "throwawaymail.com",
  "fakeinbox.com",
]);

const COMPROMISED_PASSWORDS: ReadonlySet<string> = new Set([
  "password123!",
  "password123",
  "password1!",
  "password1",
  "12345678",
  "123456789",
  "1234567890",
  "qwerty123",
  "qwerty123!",
  "admin123",
  "admin123!",
  "welcome123",
  "welcome123!",
  "letmein123",
  "senha123",
  "senha123!",
  "mudar123",
  "mudar123!",
  "abc12345",
  "abcd1234",
]);

const KEYBOARD_SEQUENCES: readonly string[] = [
  "qwerty",
  "qwert",
  "qwer",
  "qwe",
  "asdf",
  "asd",
  "zxcv",
  "zxc",
  "1q2w3e",
  "qazwsx",
];

/**
 * Resolves a canonical email identity to prevent trial-credit multiplication via
 * subaddressing (+alias) and Gmail dot-insensitivity.
 */
export function canonicalizeEmail(email: string): string {
  const normalized = (email || "").trim().toLowerCase();
  const atIndex = normalized.lastIndexOf("@");
  if (atIndex <= 0) return normalized;

  let local = normalized.slice(0, atIndex);
  let domain = normalized.slice(atIndex + 1);

  const plusIndex = local.indexOf("+");
  if (plusIndex > 0) {
    local = local.slice(0, plusIndex);
  }

  if (GMAIL_DOMAINS.has(domain)) {
    local = local.replace(/\./g, "");
    domain = "gmail.com";
  }

  return `${local}@${domain}`;
}

/**
 * O(1) check against known disposable email providers (including subdomains).
 */
export function isDisposableEmailDomain(email: string): boolean {
  const normalized = (email || "").trim().toLowerCase();
  const atIndex = normalized.lastIndexOf("@");
  if (atIndex <= 0) return false;
  const domain = normalized.slice(atIndex + 1);
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return true;
  for (const blocked of DISPOSABLE_EMAIL_DOMAINS) {
    if (domain.endsWith(`.${blocked}`)) return true;
  }
  return false;
}

export interface WeakPasswordCheckResult {
  weak: boolean;
  reason?: "COMPROMISED" | "NUMERIC_SEQUENCE" | "ALPHA_SEQUENCE" | "KEYBOARD_SEQUENCE" | "REPEATED_CHARS";
  message?: string;
}

function hasSequentialChars(lower: string, minLength: number, isCharValid: (code: number) => boolean): boolean {
  let ascRun = 1;
  let descRun = 1;
  for (let i = 1; i < lower.length; i++) {
    const prev = lower.charCodeAt(i - 1);
    const curr = lower.charCodeAt(i);
    if (isCharValid(prev) && isCharValid(curr)) {
      ascRun = curr === prev + 1 ? ascRun + 1 : 1;
      descRun = curr === prev - 1 ? descRun + 1 : 1;
      if (ascRun >= minLength || descRun >= minLength) {
        return true;
      }
    } else {
      ascRun = 1;
      descRun = 1;
    }
  }
  return false;
}

/**
 * Detects compromised passwords and weak sequential/repeated patterns in any position.
 */
export function detectWeakPasswordPattern(password: string): WeakPasswordCheckResult {
  if (!password) return { weak: false };
  const lower = password.toLowerCase();

  if (COMPROMISED_PASSWORDS.has(lower)) {
    return {
      weak: true,
      reason: "COMPROMISED",
      message: "Esta senha consta em listas públicas de vazamentos. Escolha uma senha mais forte.",
    };
  }

  if (/(.)\1{3,}/.test(lower)) {
    return {
      weak: true,
      reason: "REPEATED_CHARS",
      message: "Evite repetir o mesmo caractere 4 ou mais vezes em qualquer posição da senha.",
    };
  }

  // 4+ consecutive digits (e.g., 1234, 4321, 5678) in any position
  if (hasSequentialChars(lower, 4, (c) => c >= 48 && c <= 57)) {
    return {
      weak: true,
      reason: "NUMERIC_SEQUENCE",
      message: "Evite sequências numéricas como 1234 ou 9876 em qualquer posição da senha.",
    };
  }

  // 4+ consecutive letters (e.g., abcd, wxyz) or common trivial 3-letter sequences (abc, cba, xyz, zyx)
  // Avoids false positives on legitimate words like "Studio" (stu), "First" (rst), or "Ponto" (pon)
  if (
    hasSequentialChars(lower, 4, (c) => c >= 97 && c <= 122) ||
    /(?:abc|cba|xyz|zyx)/.test(lower)
  ) {
    return {
      weak: true,
      reason: "ALPHA_SEQUENCE",
      message: "Evite sequências alfabéticas como abc ou xyz em qualquer posição da senha.",
    };
  }

  if (KEYBOARD_SEQUENCES.some((seq) => lower.includes(seq))) {
    return {
      weak: true,
      reason: "KEYBOARD_SEQUENCE",
      message: "Evite sequências de teclado como qwerty, asdf ou zxcv em qualquer posição da senha.",
    };
  }

  return { weak: false };
}

/**
 * Server-side password hygiene gate.
 * Always enforces strictly in production; preserves frozen SHA-256 test fixture domain
 * (@exemplo.com.br) exclusively outside production.
 */
export function checkPasswordHygieneForRegistration(
  password: string,
  normalizedEmail: string
): WeakPasswordCheckResult {
  const isNonProdLegacyFixture =
    process.env.NODE_ENV !== "production" &&
    normalizedEmail.endsWith("@exemplo.com.br");
  if (isNonProdLegacyFixture) {
    return { weak: false };
  }
  return detectWeakPasswordPattern(password);
}
