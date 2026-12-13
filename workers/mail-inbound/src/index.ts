import PostalMime from "postal-mime";

interface Env {
  WEBHOOK_URL: string;
  MAIL_INBOUND_SECRET: string;
}

interface ForwardableEmailMessage {
  readonly from: string;
  readonly to: string;
  readonly headers: Headers;
  readonly raw: ReadableStream<Uint8Array>;
  readonly rawSize: number;
  setReject(reason: string): void;
  forward(rcptTo: string, headers?: Headers): Promise<void>;
}

const MAX_BODY_CHARS = 450_000;

async function signPayload(
  rawBody: string,
  timestampSec: number,
  secret: string
): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign(
    "HMAC",
    key,
    encoder.encode(`${timestampSec}.${rawBody}`)
  );
  return Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function truncateText(value: string | undefined): string {
  if (!value) return "";
  if (value.length <= MAX_BODY_CHARS) return value;
  return `${value.slice(0, MAX_BODY_CHARS)}\n\n[Truncated due to size limit]`;
}

function parseReferencesHeader(rawRefs: string | null): string[] {
  if (!rawRefs) return [];
  const matches = rawRefs.match(/<[^>\s]+>/g);
  return matches ? matches.slice(0, 30) : [];
}

const worker = {
  async email(message: ForwardableEmailMessage, env: Env): Promise<void> {
    if (!env.WEBHOOK_URL || !env.MAIL_INBOUND_SECRET) {
      message.setReject("Mail inbound webhook not configured.");
      return;
    }

    const rawBuffer = await new Response(message.raw).arrayBuffer();
    const parsed = await PostalMime.parse(rawBuffer);

    const payload = {
      to: message.to,
      from: message.from,
      fromName: parsed.from?.name || null,
      subject: parsed.subject || message.headers.get("subject") || "(Sem assunto)",
      textBody: truncateText(parsed.text || ""),
      htmlBody: parsed.html ? truncateText(parsed.html) : null,
      rfcMessageId: parsed.messageId || message.headers.get("message-id") || null,
      inReplyTo: parsed.inReplyTo || message.headers.get("in-reply-to") || null,
      references: parseReferencesHeader(message.headers.get("references")),
      receivedAtIso: new Date().toISOString(),
    };

    const rawBody = JSON.stringify(payload);
    const timestampSec = Math.floor(Date.now() / 1000);
    const signature = await signPayload(rawBody, timestampSec, env.MAIL_INBOUND_SECRET);

    const response = await fetch(env.WEBHOOK_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-mail-timestamp": String(timestampSec),
        "x-mail-signature": signature,
      },
      body: rawBody,
    });

    if (response.status === 404) {
      message.setReject("Mailbox does not exist at orbitflow.space");
      return;
    }

    if (!response.ok) {
      throw new Error(`Inbound webhook failed with HTTP ${response.status}`);
    }
  },
};

export default worker;
