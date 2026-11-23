import { StudioClient } from "./studio-client";

export interface ZipDownloadResult {
  ok: boolean;
  status?: number;
  code?: string;
  retryAfterSeconds?: number;
  error?: string;
}

export interface DownloadProjectZipOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

interface InFlightDownloadEntry {
  promise: Promise<ZipDownloadResult>;
  controller: AbortController;
  activeWaiters: number;
}

const inFlightDownloads = new Map<string, InFlightDownloadEntry>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseFilenameFromHeader(header: string | null, fallbackId: string): string {
  const safeId = fallbackId.replace(/[^a-zA-Z0-9_-]/g, "") || "world";
  const fallback = `orbitflow-${safeId}-starter-kit.zip`;
  if (!header) return fallback;

  const utfMatch = header.match(/filename\*=UTF-8''([^;\s]+)/i);
  const stdMatch = header.match(/filename="?([^";\n]+)"?/i);
  let candidate = utfMatch?.[1] || stdMatch?.[1] || "";
  if (utfMatch?.[1]) {
    try {
      candidate = decodeURIComponent(candidate);
    } catch {
      candidate = "";
    }
  }
  const clean = candidate.replace(/[\\/:*?"<>|\x00-\x1f]/g, "").trim();
  return clean && clean.toLowerCase().endsWith(".zip") ? clean : fallback;
}

async function executeZipDownload(
  cleanId: string,
  timeoutMs: number,
  controller: AbortController
): Promise<ZipDownloadResult & { blob?: Blob; filename?: string }> {
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort(new Error("TIMEOUT"));
  }, timeoutMs);

  try {
    await StudioClient.flushAutosave().catch(() => {});
    if (controller.signal.aborted) {
      return { ok: false, error: timedOut ? "Tempo limite excedido ao baixar o pacote .ZIP." : "Download cancelado." };
    }
    const res = await fetch(`/api/projects/${encodeURIComponent(cleanId)}/export`, {
      credentials: "include",
      cache: "no-store",
      signal: controller.signal,
    });

    if (!res.ok) {
      let jsonBody: Record<string, unknown> | null = null;
      try {
        const parsed: unknown = await res.json();
        if (isRecord(parsed)) jsonBody = parsed;
      } catch {}

      const code = typeof jsonBody?.code === "string" ? jsonBody.code : typeof jsonBody?.error === "string" ? jsonBody.error : undefined;
      const serverMsg = typeof jsonBody?.message === "string" ? jsonBody.message : undefined;

      if (res.status === 401) {
        return { ok: false, status: 401, code, error: "Sessão expirada. Faça login novamente para exportar o pacote .ZIP." };
      }
      if (res.status === 409) {
        return { ok: false, status: 409, code, error: serverMsg || "Este mundo ainda não está pronto para exportação (.ZIP)." };
      }
      if (res.status === 429) {
        const rawRetry = res.headers.get("retry-after");
        const retrySec = rawRetry && /^\d+$/.test(rawRetry.trim()) ? Number(rawRetry.trim()) : undefined;
        return {
          ok: false,
          status: 429,
          code,
          retryAfterSeconds: retrySec,
          error: retrySec
            ? `Muitas exportações seguidas. Aguarde ${retrySec}s e tente novamente.`
            : "Limite temporário de exportações atingido. Aguarde alguns instantes.",
        };
      }
      if (res.status >= 500) {
        return { ok: false, status: res.status, code, error: "Erro no servidor ao gerar o pacote .ZIP. Tente novamente em instantes." };
      }
      return { ok: false, status: res.status, code, error: serverMsg || "Não foi possível exportar o pacote .ZIP deste mundo." };
    }

    const contentType = (res.headers.get("content-type") || "").toLowerCase();
    if (contentType && (contentType.includes("text/html") || contentType.includes("application/json") || (!contentType.includes("zip") && !contentType.includes("octet-stream")))) {
      await res.body?.cancel().catch(() => {});
      return { ok: false, error: "Resposta inválida recebida ao baixar o pacote .ZIP." };
    }

    const blob = await res.blob();
    if (blob.size < 22) {
      return { ok: false, error: "O arquivo .ZIP retornado está vazio ou corrompido." };
    }

    const filename = parseFilenameFromHeader(res.headers.get("content-disposition"), cleanId);
    return { ok: true, status: res.status, blob, filename };
  } catch (err: unknown) {
    if (timedOut) {
      return { ok: false, error: "Tempo limite excedido ao baixar o pacote .ZIP." };
    }
    if (controller.signal.aborted) {
      return { ok: false, error: "Download cancelado." };
    }
    if (err instanceof TypeError) {
      return { ok: false, error: "Falha de conexão ao baixar o pacote .ZIP. Verifique sua rede." };
    }
    return { ok: false, error: "Não foi possível baixar o pacote .ZIP deste mundo." };
  } finally {
    clearTimeout(timer);
  }
}

function triggerBrowserBlobDownload(blob: Blob, filename: string): void {
  if (typeof window === "undefined" || typeof document === "undefined") return;
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  let clicked = false;
  try {
    document.body.appendChild(link);
    link.click();
    clicked = true;
  } finally {
    if (link.parentNode) link.parentNode.removeChild(link);
    if (!clicked) {
      URL.revokeObjectURL(objectUrl);
    } else {
      setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
    }
  }
}

export async function downloadProjectZip(
  projectId: string,
  options?: DownloadProjectZipOptions
): Promise<ZipDownloadResult> {
  const cleanId = typeof projectId === "string" ? projectId.trim() : "";
  if (!cleanId) {
    return { ok: false, error: "Identificador de projeto inválido." };
  }
  if (options?.signal?.aborted) {
    return { ok: false, error: "Download cancelado." };
  }

  let entry = inFlightDownloads.get(cleanId);
  if (!entry) {
    const controller = new AbortController();
    const created: InFlightDownloadEntry = {
      controller,
      activeWaiters: 0,
      promise: Promise.resolve({ ok: false }),
    };
    created.promise = executeZipDownload(cleanId, options?.timeoutMs ?? 120_000, controller)
      .then((res) => {
        if (res.ok && res.blob && res.filename && created.activeWaiters > 0) {
          triggerBrowserBlobDownload(res.blob, res.filename);
        }
        return {
          ok: res.ok,
          status: res.status,
          code: res.code,
          retryAfterSeconds: res.retryAfterSeconds,
          error: res.error,
        };
      })
      .finally(() => {
        if (inFlightDownloads.get(cleanId) === created) {
          inFlightDownloads.delete(cleanId);
        }
      });
    inFlightDownloads.set(cleanId, created);
    entry = created;
  }

  entry.activeWaiters += 1;
  const externalSignal = options?.signal;
  if (!externalSignal) {
    try {
      return await entry.promise;
    } finally {
      entry.activeWaiters = Math.max(0, entry.activeWaiters - 1);
    }
  }

  return await new Promise<ZipDownloadResult>((resolve) => {
    let settled = false;
    const onAbort = () => {
      if (settled) return;
      settled = true;
      externalSignal.removeEventListener("abort", onAbort);
      entry.activeWaiters = Math.max(0, entry.activeWaiters - 1);
      if (entry.activeWaiters <= 0) {
        try { entry.controller.abort(); } catch {}
      }
      resolve({ ok: false, error: "Download cancelado." });
    };

    if (externalSignal.aborted) {
      onAbort();
      return;
    }

    externalSignal.addEventListener("abort", onAbort, { once: true });
    entry.promise.then((res) => {
      if (settled) return;
      settled = true;
      externalSignal.removeEventListener("abort", onAbort);
      entry.activeWaiters = Math.max(0, entry.activeWaiters - 1);
      resolve(res);
    });
  });
}
