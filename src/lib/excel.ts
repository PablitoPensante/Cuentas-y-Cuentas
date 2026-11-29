import type ExcelJS from "exceljs";
import type {
  Account,
  Category,
  ExcelMapping,
  ExcelModel,
  NewTransaction,
} from "../types/finance";

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_ROWS = 5000;
export const MODEL_FIELDS: Array<{
  key: keyof ExcelMapping;
  label: string;
  required: boolean;
}> = [
  { key: "date", label: "Fecha", required: true },
  { key: "type", label: "Tipo", required: true },
  { key: "account", label: "Cuenta", required: true },
  { key: "category", label: "Categoría", required: true },
  { key: "description", label: "Descripción", required: true },
  { key: "amount", label: "Monto", required: true },
  { key: "note", label: "Nota", required: false },
];

async function newWorkbook() {
  const module = await import("exceljs");
  return new module.default.Workbook();
}

export type ExcelRowError = { row: number; messages: string[] };
export type ExcelImportRow = NewTransaction & {
  source_import_id: string;
  source_row: number;
};
export type ExcelValidationResult = {
  fileName: string;
  fileHash: string;
  totalRows: number;
  rows: ExcelImportRow[];
  errors: ExcelRowError[];
};
export type InspectedExcelModel = {
  fileName: string;
  sheetName: string;
  headerRow: number;
  headers: string[];
  suggestedMapping: ExcelMapping;
};

function normalize(value: string) {
  return value
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleUpperCase("es");
}

function textValue(value: unknown) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return "";
  return String(value).trim();
}

function hasFormula(value: unknown) {
  return Boolean(value && typeof value === "object" && "formula" in value);
}

function dateToIso(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const year = value.getFullYear(),
      month = String(value.getMonth() + 1).padStart(2, "0"),
      day = String(value.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }
  if (typeof value !== "string") return null;
  const text = value.trim();
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match) return validIso(match[1], match[2], match[3]);
  match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  return match
    ? validIso(match[3], match[2].padStart(2, "0"), match[1].padStart(2, "0"))
    : null;
}

function validIso(year: string, month: string, day: string) {
  const candidate = new Date(`${year}-${month}-${day}T12:00:00`);
  if (
    Number.isNaN(candidate.getTime()) ||
    candidate.getFullYear() !== Number(year) ||
    candidate.getMonth() + 1 !== Number(month) ||
    candidate.getDate() !== Number(day)
  )
    return null;
  return `${year}-${month}-${day}`;
}

async function sha256(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256", bytes as BufferSource);
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

async function loadFile(file: File) {
  if (!file.name.toLocaleLowerCase("es").endsWith(".xlsx"))
    throw new Error("Solo se aceptan archivos con extensión .xlsx.");
  if (file.size > MAX_FILE_SIZE)
    throw new Error("El archivo supera el límite de 5 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const workbook = await newWorkbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  } catch {
    throw new Error("El archivo no es un Excel .xlsx válido o está dañado.");
  }
  return { bytes, workbook };
}

function detectHeader(sheet: ExcelJS.Worksheet) {
  let best = { row: 1, headers: [] as string[], score: -1 };
  const last = Math.min(sheet.actualRowCount || 20, 25);
  for (let rowNumber = 1; rowNumber <= last; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const headers: string[] = [];
    for (let column = 1; column <= Math.min(row.cellCount, 40); column += 1) {
      const text = row.getCell(column).text.trim();
      if (text) headers.push(text);
    }
    const unique = new Set(headers.map(normalize)).size;
    const score =
      unique * 3 +
      headers.filter((value) =>
        /fecha|tipo|cuenta|categor|descrip|monto|ingreso|egreso|nota/i.test(
          value,
        ),
      ).length *
        4;
    if (headers.length >= 2 && score > best.score)
      best = { row: rowNumber, headers, score };
  }
  if (!best.headers.length)
    throw new Error("No encontramos una fila de encabezados utilizable.");
  if (new Set(best.headers.map(normalize)).size !== best.headers.length)
    throw new Error("La fila detectada contiene encabezados repetidos.");
  return best;
}

function suggestMapping(headers: string[]): ExcelMapping {
  const find = (...patterns: RegExp[]) =>
    headers.find((header) =>
      patterns.some((pattern) => pattern.test(normalize(header))),
    ) || "";
  return {
    date: find(/^FECHA$/, /^DATE$/, /DIA/),
    type: find(/^TIPO$/, /TIPO.*MOV/, /NATURALEZA/),
    account: find(/^CUENTA$/, /BANCO/, /BOLSILLO/),
    category: find(/^CATEGORIA$/, /ESTATUS.*EGRES/, /CLASIFICACION/),
    description: find(
      /^DESCRIPCION$/,
      /CONCEPTO/,
      /DETALLE.*EGRES/,
      /^DETALLE$/,
    ),
    amount: find(
      /^MONTO$/,
      /^VALOR$/,
      /^IMPORTE$/,
      /^EGRESOS?$/,
      /^INGRESOS?$/,
    ),
    note: find(/^NOTA$/, /OBSERVACION/, /COMENTARIO/),
  };
}

export async function inspectExcelModel(
  file: File,
): Promise<InspectedExcelModel> {
  const { workbook } = await loadFile(file);
  let best: {
    sheet: ExcelJS.Worksheet;
    row: number;
    headers: string[];
    score: number;
  } | null = null;
  for (const sheet of workbook.worksheets.filter(
    (item) => item.state === "visible",
  )) {
    const detected = detectHeader(sheet);
    const score = detected.headers.length;
    if (!best || score > best.score) best = { sheet, ...detected, score };
  }
  if (!best)
    throw new Error("El archivo no contiene hojas visibles con encabezados.");
  return {
    fileName: file.name,
    sheetName: best.sheet.name,
    headerRow: best.row,
    headers: best.headers,
    suggestedMapping: suggestMapping(best.headers),
  };
}

export async function validateExcelWithModel(
  file: File,
  model: ExcelModel,
  accounts: Account[],
  categories: Category[],
): Promise<ExcelValidationResult> {
  const { bytes, workbook } = await loadFile(file);
  const fileHash = await sha256(bytes);
  const sheet = workbook.getWorksheet(model.sheet_name);
  if (!sheet)
    throw new Error(
      `Falta la hoja ${model.sheet_name}, definida por el modelo activo.`,
    );
  const actualHeaders = model.headers.map((_, index) =>
    sheet
      .getRow(model.header_row)
      .getCell(index + 1)
      .text.trim(),
  );
  if (
    actualHeaders.some(
      (value, index) => normalize(value) !== normalize(model.headers[index]),
    )
  )
    throw new Error("Las columnas no coinciden con el modelo activo.");
  const indexes = Object.fromEntries(
    Object.entries(model.mapping).map(([key, header]) => [
      key,
      header
        ? model.headers.findIndex(
            (item) => normalize(item) === normalize(header),
          ) + 1
        : 0,
    ]),
  ) as Record<keyof ExcelMapping, number>;
  const accountMap = new Map(
    accounts.map((item) => [normalize(item.name), item]),
  );
  const categoryMap = new Map(
    categories.map((item) => [`${item.kind}:${normalize(item.name)}`, item]),
  );
  const rows: ExcelImportRow[] = [],
    errors: ExcelRowError[] = [];
  const dataRows = sheet.actualRowCount - model.header_row;
  if (dataRows > MAX_ROWS)
    throw new Error(`El archivo supera el máximo de ${MAX_ROWS} movimientos.`);
  for (
    let rowNumber = model.header_row + 1;
    rowNumber <= sheet.actualRowCount;
    rowNumber += 1
  ) {
    const row = sheet.getRow(rowNumber);
    const mappedValues = Object.fromEntries(
      Object.entries(indexes).map(([key, index]) => [
        key,
        index ? row.getCell(index).value : null,
      ]),
    ) as Record<keyof ExcelMapping, unknown>;
    if (
      Object.values(mappedValues).every(
        (value) =>
          value === null || value === undefined || textValue(value) === "",
      )
    )
      continue;
    const messages: string[] = [];
    if (Object.values(mappedValues).some(hasFormula))
      messages.push("No se permiten fórmulas en las columnas mapeadas.");
    const occurredOn = dateToIso(mappedValues.date);
    if (!occurredOn) messages.push("La fecha no es válida.");
    const typeText = normalize(textValue(mappedValues.type));
    const kind = /^(INGRESO|INCOME|ENTRADA)$/.test(typeText)
      ? "income"
      : /^(GASTO|EGRESO|EXPENSE|SALIDA)$/.test(typeText)
        ? "expense"
        : null;
    if (!kind) messages.push("El tipo debe indicar INGRESO o GASTO.");
    const account = accountMap.get(normalize(textValue(mappedValues.account)));
    if (!account) messages.push("La cuenta no existe en este usuario.");
    const category = kind
      ? categoryMap.get(
          `${kind}:${normalize(textValue(mappedValues.category))}`,
        )
      : undefined;
    if (!category)
      messages.push("La categoría no existe o no corresponde al tipo.");
    const description = textValue(mappedValues.description);
    if (!description || description.length > 160)
      messages.push(
        "La descripción es obligatoria y admite máximo 160 caracteres.",
      );
    const amount =
      typeof mappedValues.amount === "number"
        ? mappedValues.amount
        : Number(textValue(mappedValues.amount));
    if (!Number.isFinite(amount) || amount <= 0)
      messages.push("El monto debe ser un número mayor que cero.");
    const note = textValue(mappedValues.note);
    if (note.length > 500)
      messages.push("La nota admite máximo 500 caracteres.");
    if (messages.length) {
      errors.push({ row: rowNumber, messages });
      continue;
    }
    rows.push({
      kind: kind!,
      account_id: account!.id,
      category_id: category!.id,
      amount,
      description,
      occurred_on: occurredOn!,
      note: note || null,
      source_import_id: `excel:${fileHash.slice(0, 32)}:${rowNumber}`,
      source_row: rowNumber,
    });
  }
  if (!rows.length && !errors.length)
    throw new Error("El archivo no contiene movimientos para importar.");
  return {
    fileName: file.name,
    fileHash,
    totalRows: rows.length + errors.length,
    rows,
    errors,
  };
}
