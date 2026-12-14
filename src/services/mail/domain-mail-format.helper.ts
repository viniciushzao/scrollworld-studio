import {
  assertSafeHeaderValue,
  isValidEmailFormat,
  normalizeEmailAddress,
} from "@/services/mail/mail-security.service";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildHtmlFromText(text: string): string {
  const safe = escapeHtml(text).replace(/\r?\n/g, "<br/>");
  return `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 14px; line-height: 1.55; color: #1d1d1f;">${safe}</div>`;
}

export function buildBrandSignatureHtml(mailboxAddress: string): string {
  const siteUrl = (
    process.env.NEXT_PUBLIC_APP_URL ||
    process.env.APP_URL ||
    "https://orbitflow.space"
  ).replace(/\/$/, "");
  const src = `${siteUrl}/api/mail/signature?email=${encodeURIComponent(mailboxAddress)}`;
  return `<div style="margin-top:24px;padding-top:16px;border-top:1px solid #e5e5ea;"><img src="${src}" alt="Equipe Orbit Flow Studios" width="420" height="105" style="display:block;border:0;max-width:100%;height:auto;border-radius:12px;" /></div>`;
}

export function normalizeRecipientList(list?: string[]): {
  ok: boolean;
  emails: string[];
  code?: "HEADER_INJECTION" | "INVALID_RECIPIENT";
} {
  if (!list || list.length === 0) return { ok: true, emails: [] };
  const emails: string[] = [];
  for (const raw of list) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (!assertSafeHeaderValue(trimmed)) {
      return { ok: false, emails: [], code: "HEADER_INJECTION" };
    }
    if (!isValidEmailFormat(trimmed)) {
      return { ok: false, emails: [], code: "INVALID_RECIPIENT" };
    }
    emails.push(normalizeEmailAddress(trimmed));
  }
  return { ok: true, emails: [...new Set(emails)] };
}
