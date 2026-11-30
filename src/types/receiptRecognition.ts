export type ReceiptProvider =
  | "nequi"
  | "daviplata"
  | "bancolombia"
  | "other";

export type ReceiptField<T> = {
  value: T | null;
  confidence: number;
  evidence: string | null;
};

export type ReceiptOcrProgress = {
  status: string;
  progress: number;
};

export type ReceiptRecognitionOptions = {
  languages?: string[];
  langPath?: string;
  maxFileSizeBytes?: number;
  signal?: AbortSignal;
  onProgress?: (progress: ReceiptOcrProgress) => void;
};

export type ReceiptFingerprint = {
  algorithm: "SHA-256";
  fileHash: string;
  semanticHash: string;
  semanticStrength: "strong" | "limited";
};

export type ReceiptRecognitionProposal = {
  status: "proposal";
  requiresHumanConfirmation: true;
  provider: ReceiptField<ReceiptProvider>;
  amountCop: ReceiptField<number>;
  occurredOn: ReceiptField<string>;
  occurredAt: ReceiptField<string>;
  reference: ReceiptField<string>;
  sender: ReceiptField<string>;
  recipient: ReceiptField<string>;
  confidence: number;
  warnings: string[];
  fingerprint: ReceiptFingerprint;
  ocr: {
    text: string;
    confidence: number;
    languages: string[];
    processedLocally: true;
  };
};
