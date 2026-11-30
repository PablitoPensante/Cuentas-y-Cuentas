import type {
  ReceiptField,
  ReceiptProvider,
  ReceiptRecognitionOptions,
  ReceiptRecognitionProposal,
} from "../types/receiptRecognition";

const DEFAULT_MAX_FILE_SIZE = 12 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

const PROVIDER_RULES: Record<
  Exclude<ReceiptProvider, "other">,
  Array<{ pattern: RegExp; weight: number }>
> = {
  nequi: [
    { pattern: /\bNEQUI\b/g, weight: 8 },
    { pattern: /MOVIMIENTO NEQUI|COMPROBANTE NEQUI/g, weight: 4 },
    { pattern: /ENVIASTE|RECIBISTE/g, weight: 1 },
  ],
  daviplata: [
    { pattern: /\bDAVI\s*PLATA\b/g, weight: 8 },
    { pattern: /COMPROBANTE DAVI\s*PLATA/g, weight: 4 },
    { pattern: /TRANSACCION EXITOSA/g, weight: 1 },
  ],
  bancolombia: [
    { pattern: /\bBANCOLOMBIA\b/g, weight: 8 },
    { pattern: /BANCOLOMBIA A LA MANO|BANCOLOMBIA APP/g, weight: 4 },
    { pattern: /COMPROBANTE DE TRANSFERENCIA/g, weight: 1 },
  ],
};

const MONTHS = new Map([
  ["ENERO", 1],
  ["FEBRERO", 2],
  ["MARZO", 3],
  ["ABRIL", 4],
  ["MAYO", 5],
  ["JUNIO", 6],
  ["JULIO", 7],
  ["AGOSTO", 8],
  ["SEPTIEMBRE", 9],
  ["SETIEMBRE", 9],
  ["OCTUBRE", 10],
  ["NOVIEMBRE", 11],
  ["DICIEMBRE", 12],
]);

/**
 * Runs OCR in the client and returns an editable proposal. This function does
 * not persist the image or the extracted fields and does not upload the image.
 */
export async function recognizeTransferReceipt(
  image: File,
  options: ReceiptRecognitionOptions = {},
): Promise<ReceiptRecognitionProposal> {
  validateImage(image, options.maxFileSizeBytes ?? DEFAULT_MAX_FILE_SIZE);
  throwIfAborted(options.signal);

  const languages = options.languages?.length ? options.languages : ["spa", "eng"];
  const [{ createWorker, OEM, PSM }, fileHash] = await Promise.all([
    import("tesseract.js"),
    sha256Bytes(new Uint8Array(await image.arrayBuffer())),
  ]);
  throwIfAborted(options.signal);

  const worker = await createWorker(languages, OEM.LSTM_ONLY, {
    ...(options.langPath ? { langPath: options.langPath } : {}),
    logger: (message) =>
      options.onProgress?.({
        status: message.status,
        progress: clamp01(message.progress),
      }),
  });
  const abortWorker = () => void worker.terminate();
  options.signal?.addEventListener("abort", abortWorker, { once: true });

  try {
    throwIfAborted(options.signal);
    await worker.setParameters({
      tessedit_pageseg_mode: PSM.SPARSE_TEXT,
      preserve_interword_spaces: "1",
      user_defined_dpi: "300",
    });
    const result = await worker.recognize(image, { rotateAuto: true });
    throwIfAborted(options.signal);

    return buildReceiptProposal(
      result.data.text,
      clamp01(result.data.confidence / 100),
      languages,
      fileHash,
    );
  } finally {
    options.signal?.removeEventListener("abort", abortWorker);
    await worker.terminate().catch(() => undefined);
  }
}

export async function buildReceiptProposal(
  rawText: string,
  ocrConfidence: number,
  languages: string[] = ["spa", "eng"],
  fileHash = "",
): Promise<ReceiptRecognitionProposal> {
  const text = cleanOcrText(rawText);
  const provider = extractProvider(text);
  const amountCop = extractAmount(text);
  const occurredOn = extractDate(text);
  const occurredAt = extractTime(text);
  const reference = extractLabeledValue(text, [
    "REFERENCIA",
    "NUMERO DE REFERENCIA",
    "NRO DE REFERENCIA",
    "NUMERO DE COMPROBANTE",
    "NRO DE COMPROBANTE",
    "ID DE TRANSACCION",
    "NUMERO DE TRANSACCION",
    "CODIGO DE TRANSACCION",
  ]);
  const sender = extractPerson(text, [
    "REMITENTE",
    "ENVIADO POR",
    "QUIEN ENVIA",
    "DESDE",
    "ORIGEN",
    "DE",
  ]);
  const recipient = extractPerson(text, [
    "DESTINATARIO",
    "ENVIADO A",
    "QUIEN RECIBE",
    "PARA",
    "HACIA",
  ]);
  const semanticSource = [
    provider.value,
    amountCop.value,
    occurredOn.value,
    reference.value,
    normalizeFingerprintText(sender.value),
    normalizeFingerprintText(recipient.value),
  ]
    .filter((value) => value !== null && value !== "")
    .join("|");
  const fallbackFingerprintSource = normalizeFingerprintText(text).slice(0, 2000);
  const semanticHash = await sha256Text(semanticSource || fallbackFingerprintSource);
  const strongFingerprintFields = [
    amountCop.value,
    occurredOn.value,
    reference.value,
  ].filter(Boolean).length;

  const warnings: string[] = [];
  if (ocrConfidence < 0.65)
    warnings.push("El OCR tuvo baja confianza; compara todos los campos con la imagen.");
  if (provider.value === "other")
    warnings.push("No se pudo identificar con seguridad la entidad del comprobante.");
  if (amountCop.value === null)
    warnings.push("No se encontró un monto COP confiable.");
  if (occurredOn.value === null)
    warnings.push("No se encontró una fecha válida.");
  if (reference.value === null)
    warnings.push("No se encontró una referencia de transacción.");
  if (sender.value === null || recipient.value === null)
    warnings.push("Remitente o destinatario incompletos; confírmalos manualmente.");
  if (strongFingerprintFields < 2)
    warnings.push("La huella semántica es débil; usa también el hash exacto del archivo para deduplicar.");

  const coreFields = [provider, amountCop, occurredOn, reference];
  const availableFields = coreFields.filter((field) => field.value !== null);
  const fieldConfidence = availableFields.length
    ? availableFields.reduce((sum, field) => sum + field.confidence, 0) /
      availableFields.length
    : 0;

  return {
    status: "proposal",
    requiresHumanConfirmation: true,
    provider,
    amountCop,
    occurredOn,
    occurredAt,
    reference,
    sender,
    recipient,
    confidence: roundConfidence(ocrConfidence * 0.45 + fieldConfidence * 0.55),
    warnings,
    fingerprint: {
      algorithm: "SHA-256",
      fileHash,
      semanticHash,
      semanticStrength: strongFingerprintFields >= 2 ? "strong" : "limited",
    },
    ocr: {
      text,
      confidence: roundConfidence(ocrConfidence),
      languages,
      processedLocally: true,
    },
  };
}

function extractProvider(text: string): ReceiptField<ReceiptProvider> {
  const normalized = normalize(text);
  const scores = Object.entries(PROVIDER_RULES).map(([provider, rules]) => ({
    provider: provider as Exclude<ReceiptProvider, "other">,
    score: rules.reduce((score, rule) => {
      const matches = normalized.match(rule.pattern)?.length ?? 0;
      return score + matches * rule.weight;
    }, 0),
  }));
  scores.sort((left, right) => right.score - left.score);
  const best = scores[0];
  const runnerUp = scores[1];
  if (!best || best.score < 4 || best.score === runnerUp?.score)
    return field("other", best?.score ? 0.35 : 0.2, null);
  return field(
    best.provider,
    Math.min(0.99, 0.62 + best.score * 0.035),
    best.provider,
  );
}

function extractAmount(text: string): ReceiptField<number> {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  const candidates: Array<{ value: number; score: number; evidence: string }> = [];
  for (const line of lines) {
    const normalized = normalize(line);
    const labeled = /MONTO|VALOR|TOTAL|ENVIASTE|TRANSFERISTE|RECIBISTE/.test(
      normalized,
    );
    const currency = /\$|\bCOP\b/.test(normalized);
    if (!labeled && !currency) continue;
    for (const match of line.matchAll(/(?:COP\s*)?\$?\s*(\d[\d.,\s]{0,18}\d|\d)/gi)) {
      const value = parseCopAmount(match[1]);
      if (value === null || value <= 0 || value > 99_999_999_999) continue;
      candidates.push({
        value,
        score: (labeled ? 0.58 : 0.32) + (currency ? 0.25 : 0),
        evidence: line,
      });
    }
  }
  candidates.sort((left, right) => right.score - left.score);
  const best = candidates[0];
  return best
    ? field(best.value, Math.min(0.98, best.score), best.evidence)
    : field<number>(null, 0, null);
}

function parseCopAmount(source: string) {
  const compact = source.replace(/\s/g, "").replace(/[^\d.,]/g, "");
  if (!compact) return null;
  const lastComma = compact.lastIndexOf(",");
  const lastDot = compact.lastIndexOf(".");
  const separator = Math.max(lastComma, lastDot);
  let normalized = compact;
  if (separator >= 0) {
    const decimals = compact.length - separator - 1;
    if (decimals === 2) {
      normalized = `${compact.slice(0, separator).replace(/[.,]/g, "")}.${compact.slice(separator + 1)}`;
    } else {
      normalized = compact.replace(/[.,]/g, "");
    }
  }
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function extractDate(text: string): ReceiptField<string> {
  const normalized = normalize(text);
  const numericPatterns = [
    /\b(20\d{2})[/-](0?[1-9]|1[0-2])[/-]([0-2]?\d|3[01])\b/g,
    /\b([0-2]?\d|3[01])[/-](0?[1-9]|1[0-2])[/-](20\d{2})\b/g,
  ];
  for (const [index, pattern] of numericPatterns.entries()) {
    const match = pattern.exec(normalized);
    if (!match) continue;
    const [year, month, day] =
      index === 0 ? [match[1], match[2], match[3]] : [match[3], match[2], match[1]];
    const iso = validIsoDate(Number(year), Number(month), Number(day));
    if (iso) return field(iso, 0.9, match[0]);
  }
  const words = /\b([0-2]?\d|3[01])\s+(?:DE\s+)?([A-Z]+)\s+(?:DE\s+)?(20\d{2})\b/.exec(
    normalized,
  );
  if (words) {
    const month = MONTHS.get(words[2]);
    const iso = month
      ? validIsoDate(Number(words[3]), month, Number(words[1]))
      : null;
    if (iso) return field(iso, 0.88, words[0]);
  }
  return field<string>(null, 0, null);
}

function extractTime(text: string): ReceiptField<string> {
  const normalized = normalize(text);
  const match = /\b([01]?\d|2[0-3]):([0-5]\d)(?:\s*(AM|PM))?\b/.exec(normalized);
  if (!match) return field<string>(null, 0, null);
  let hour = Number(match[1]);
  if (match[3] === "PM" && hour < 12) hour += 12;
  if (match[3] === "AM" && hour === 12) hour = 0;
  return field(`${String(hour).padStart(2, "0")}:${match[2]}`, 0.86, match[0]);
}

function extractLabeledValue(text: string, labels: string[]): ReceiptField<string> {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  for (let index = 0; index < lines.length; index += 1) {
    const normalized = normalize(lines[index]);
    const label = labels.find((candidate) =>
      new RegExp(`^${escapeRegExp(candidate)}(?:\\s|:|-|$)`).test(normalized),
    );
    if (!label) continue;
    const inline = lines[index].slice(label.length).replace(/^\s*[:#-]?\s*/, "").trim();
    const value = inline || lines[index + 1]?.trim() || "";
    const cleaned = value.replace(/[^\p{L}\p{N}._-]/gu, "").slice(0, 64);
    if (cleaned.length >= 4 && /\d/.test(cleaned))
      return field(cleaned, inline ? 0.88 : 0.72, lines[index]);
  }
  return field<string>(null, 0, null);
}

function extractPerson(text: string, labels: string[]): ReceiptField<string> {
  const lines = text.split("\n").map((line) => line.trim()).filter(Boolean);
  for (let index = 0; index < lines.length; index += 1) {
    const normalized = normalize(lines[index]);
    const label = labels.find((candidate) =>
      new RegExp(`^${escapeRegExp(candidate)}(?:\\s|:|-|$)`).test(normalized),
    );
    if (!label) continue;
    const inline = lines[index].slice(label.length).replace(/^\s*[:#-]?\s*/, "").trim();
    const value = inline || lines[index + 1]?.trim() || "";
    if (!value || /CUENTA|AHORROS|CORRIENTE|PRODUCTO/i.test(value)) continue;
    const cleaned = value.replace(/\s+/g, " ").slice(0, 100);
    if (cleaned.length >= 3) return field(cleaned, inline ? 0.78 : 0.65, lines[index]);
  }
  return field<string>(null, 0, null);
}

function cleanOcrText(value: string) {
  return value
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n")
    .trim();
}

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleUpperCase("es")
    .replace(/\s+/g, " ");
}

function normalizeFingerprintText(value: string | null) {
  return value ? normalize(value).replace(/[^A-Z0-9]/g, "") : "";
}

function field<T>(
  value: T | null,
  confidence: number,
  evidence: string | null,
): ReceiptField<T> {
  return { value, confidence: roundConfidence(confidence), evidence };
}

function validIsoDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  )
    return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function validateImage(image: File, maxFileSizeBytes: number) {
  if (!ACCEPTED_IMAGE_TYPES.has(image.type))
    throw new Error("El comprobante debe ser una imagen JPG, PNG o WebP.");
  if (!image.size) throw new Error("La imagen está vacía.");
  if (image.size > maxFileSizeBytes)
    throw new Error(
      `La imagen supera el límite de ${Math.round(maxFileSizeBytes / 1024 / 1024)} MB.`,
    );
}

function throwIfAborted(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("OCR cancelado.", "AbortError");
}

async function sha256Text(value: string) {
  return sha256Bytes(new TextEncoder().encode(value));
}

async function sha256Bytes(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function clamp01(value: number) {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));
}

function roundConfidence(value: number) {
  return Math.round(clamp01(value) * 1000) / 1000;
}
