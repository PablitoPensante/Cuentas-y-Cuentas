import type ExcelJS from "exceljs";
import type {
  Account,
  Category,
  ExcelMapping,
  ExcelModel,
  NewTransaction,
  Transaction,
} from "../types/finance";
import { MAX_COP_AMOUNT } from "./money";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_ROWS = 10000;
export const MODEL_FIELDS: Array<{
  key: keyof ExcelMapping;
  label: string;
  required: boolean;
}> = [
  { key: "date", label: "Fecha", required: true },
  { key: "type", label: "Tipo", required: false },
  { key: "account", label: "Cuenta", required: false },
  { key: "category", label: "Categoría", required: false },
  { key: "description", label: "Descripción", required: false },
  { key: "amount", label: "Monto", required: true },
  { key: "note", label: "Nota", required: false },
];

export const DEFAULT_EXCEL_MODEL: ExcelModel = {
  id: "default-general-model",
  name: "Modelo general de cuentas",
  sheet_name: "MOVIMIENTOS",
  header_row: 3,
  headers: [
    "AÑO",
    "MES ",
    "DIA",
    "INGRESOS",
    "ESTATUS",
    "DETALLE",
    "EGRESOS",
    "ESTATUS DE EGRESOS",
    "DESCRIPCION EGRESOS",
    "DETALLE EGRESOS",
  ],
  mapping: {
    date: "",
    type: "",
    account: "",
    category: "ESTATUS",
    description: "DETALLE",
    amount: "INGRESOS",
    note: "",
  },
  is_active: true,
};

async function newWorkbook() {
  const module = await import("exceljs");
  return new module.default.Workbook();
}

export type ExcelRowError = { sheet: string; row: number; messages: string[] };
export type ExcelImportRow = NewTransaction & {
  source_import_id: string;
  source_row: number;
  source_sheet: string;
};
export type SheetImportSummary = {
  sheet: string;
  headerRow: number;
  mode: "standard" | "income-expense";
  imported: number;
  rejected: number;
  columns: string[];
};
export type ExcelValidationResult = {
  fileName: string;
  fileHash: string;
  totalRows: number;
  rows: ExcelImportRow[];
  errors: ExcelRowError[];
  sheets: SheetImportSummary[];
  ignoredSheets: string[];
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
    .toLocaleUpperCase("es")
    .replace(/\s+/g, " ");
}
function rawValue(cell: ExcelJS.Cell): unknown {
  const value = cell.value;
  if (value && typeof value === "object" && "result" in value)
    return value.result;
  return value;
}
function textValue(value: unknown) {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText))
      return value.richText
        .map((part) => part.text)
        .join("")
        .trim();
    if ("text" in value) return String(value.text).trim();
    return "";
  }
  return String(value).trim();
}
function numberValue(value: unknown) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const text = textValue(value).replace(/[$\s]/g, "");
  if (!text) return null;
  if (!/^-?[\d.,]+$/.test(text)) return null;
  const comma = text.lastIndexOf(","),
    dot = text.lastIndexOf(".");
  let normalized = text;
  if (comma >= 0 && dot >= 0) {
    normalized =
      comma > dot
        ? text.replace(/\./g, "").replace(",", ".")
        : text.replace(/,/g, "");
  } else {
    const separator = comma >= 0 ? "," : dot >= 0 ? "." : "";
    if (separator) {
      const parts = text.split(separator),
        grouped =
          parts.length > 1 &&
          parts.slice(1).every((part) => /^\d{3}$/.test(part));
      normalized = grouped
        ? parts.join("")
        : parts.length === 2
          ? `${parts[0]}.${parts[1]}`
          : "";
    }
  }
  if (!normalized) return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
function dateToIso(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime()))
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  if (typeof value === "number" && value > 1) {
    const epoch = new Date(Date.UTC(1899, 11, 30));
    epoch.setUTCDate(epoch.getUTCDate() + value);
    return `${epoch.getUTCFullYear()}-${String(epoch.getUTCMonth() + 1).padStart(2, "0")}-${String(epoch.getUTCDate()).padStart(2, "0")}`;
  }
  const text = textValue(value);
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (match) return validIso(match[1], match[2], match[3]);
  match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(text);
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
const months = new Map([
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
function splitDate(year: string, month: string, day: string) {
  const yearNumber = Number(year),
    monthNumber = months.get(normalize(month)) || Number(month),
    dayNumber = Number(day);
  if (!yearNumber || !monthNumber || !dayNumber) return null;
  return validIso(
    String(yearNumber),
    String(monthNumber).padStart(2, "0"),
    String(dayNumber).padStart(2, "0"),
  );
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
    throw new Error("El archivo supera el límite de 10 MB.");
  const bytes = new Uint8Array(await file.arrayBuffer()),
    workbook = await newWorkbook();
  try {
    await workbook.xlsx.load(bytes as unknown as ExcelJS.Buffer);
  } catch {
    throw new Error("El archivo no es un Excel .xlsx válido o está dañado.");
  }
  return { bytes, workbook };
}

const headerConcepts = [
  /FECHA/,
  /ANO|AÑO/,
  /^MES$/,
  /^DIA$/,
  /TIPO/,
  /CUENTA/,
  /CATEGOR|ESTATUS/,
  /DESCRIP|DETALLE/,
  /MONTO|VALOR|IMPORTE/,
  /INGRES/,
  /EGRES|GASTO/,
];
function sheetHeader(sheet: ExcelJS.Worksheet) {
  let best: {
    row: number;
    cells: Array<{ column: number; text: string; normalized: string }>;
    score: number;
  } | null = null;
  for (
    let rowNumber = 1;
    rowNumber <= Math.min(sheet.rowCount || 30, 30);
    rowNumber += 1
  ) {
    const cells: Array<{ column: number; text: string; normalized: string }> =
      [];
    for (
      let column = 1;
      column <= Math.min(sheet.actualColumnCount || 40, 40);
      column += 1
    ) {
      const text = textValue(rawValue(sheet.getRow(rowNumber).getCell(column)));
      if (text) cells.push({ column, text, normalized: normalize(text) });
    }
    const score = headerConcepts.filter((concept) =>
      cells.some((cell) => concept.test(cell.normalized)),
    ).length;
    if (score >= 3 && (!best || score > best.score))
      best = { row: rowNumber, cells, score };
  }
  return best;
}
function findColumn(
  cells: Array<{ column: number; normalized: string }>,
  patterns: RegExp[],
  excluded: RegExp[] = [],
) {
  return (
    cells.find(
      (cell) =>
        patterns.some((pattern) => pattern.test(cell.normalized)) &&
        !excluded.some((pattern) => pattern.test(cell.normalized)),
    )?.column || 0
  );
}
function standardColumns(cells: Array<{ column: number; normalized: string }>) {
  return {
    date: findColumn(cells, [/^FECHA$/, /^FECHA .*/, /FECHA.*MOV/, /^DATE$/]),
    type: findColumn(cells, [/^TIPO$/, /NATURALEZA/, /TIPO.*MOV/]),
    account: findColumn(cells, [
      /^CUENTA$/,
      /^CUENTA /,
      /CUENTA.*ORIGEN/,
      /BANCO/,
      /BOLSILLO/,
      /MEDIO.*PAGO/,
    ]),
    category: findColumn(cells, [/^CATEGORIA$/, /CLASIFICACION/, /^ESTATUS$/]),
    description: findColumn(cells, [
      /^DESCRIPCION$/,
      /^CONCEPTO$/,
      /^DETALLE$/,
    ]),
    amount: findColumn(cells, [/^MONTO$/, /^VALOR$/, /^IMPORTE$/, /^TOTAL$/]),
    note: findColumn(cells, [/^NOTA$/, /OBSERVACION/, /COMENTARIO/]),
  };
}
function splitColumns(cells: Array<{ column: number; normalized: string }>) {
  const month = findColumn(cells, [/^MES$/]);
  const explicitDay = findColumn(cells, [/^DIA$/]);
  const numericDay =
    cells.find(
      (cell) => cell.column === month + 1 && /^\d{1,2}$/.test(cell.normalized),
    )?.column || 0;
  return {
    year: findColumn(cells, [/^AÑO$/, /^ANO$/]),
    month,
    day: explicitDay || numericDay,
    date: findColumn(cells, [/^FECHA$/, /^FECHA .*/, /FECHA.*MOV/]),
    account: findColumn(cells, [
      /^CUENTA$/,
      /^CUENTA /,
      /BANCO/,
      /BOLSILLO/,
      /MEDIO.*PAGO/,
    ]),
    incomes: cells
      .filter((cell) =>
        /^(OTROS )?INGRESOS?$|^ENTRADAS?$/.test(cell.normalized),
      )
      .map((cell) => cell.column),
    expense: findColumn(cells, [/^EGRESOS?$/, /^GASTOS?$/, /^SALIDAS?$/]),
    incomeCategory: findColumn(
      cells,
      [/^ESTATUS$/, /ESTATUS.*INGRES/, /CATEGORIA.*INGRES/],
      [/EGRES/],
    ),
    incomeDescription: findColumn(
      cells,
      [/^DETALLE$/, /DESCRIPCION.*INGRES/],
      [/EGRES/],
    ),
    expenseCategory: findColumn(cells, [
      /ESTATUS.*EGRES/,
      /CATEGORIA.*EGRES/,
      /ESTATUS.*GASTO/,
    ]),
    expenseDescription: findColumn(cells, [
      /DESCRIPCION.*EGRES/,
      /DETALLE.*EGRES/,
      /^DESCRIPCION$/,
    ]),
  };
}
function suggestedMapping(headers: string[]): ExcelMapping {
  const cells = headers.map((text, index) => ({
      column: index + 1,
      normalized: normalize(text),
    })),
    columns = standardColumns(cells);
  const get = (column: number) => (column ? headers[column - 1] : "");
  return {
    date: get(columns.date),
    type: get(columns.type),
    account: get(columns.account),
    category: get(columns.category),
    description: get(columns.description),
    amount: get(columns.amount),
    note: get(columns.note),
  };
}

function modelColumns(
  cells: Array<{ column: number; normalized: string }>,
  model?: ExcelModel | null,
) {
  if (!model) return {};
  const result: Partial<Record<keyof ExcelMapping, number>> = {};
  for (const field of MODEL_FIELDS) {
    const expected = normalize(model.mapping[field.key] || "");
    if (!expected) continue;
    const match = cells.find((cell) => cell.normalized === expected);
    if (match) result[field.key] = match.column;
  }
  return result;
}
export async function inspectExcelModel(
  file: File,
): Promise<InspectedExcelModel> {
  const { workbook } = await loadFile(file);
  let best: {
    sheet: ExcelJS.Worksheet;
    header: NonNullable<ReturnType<typeof sheetHeader>>;
  } | null = null;
  for (const sheet of workbook.worksheets.filter(
    (item) => item.state === "visible",
  )) {
    const header = sheetHeader(sheet);
    if (header && (!best || header.score > best.header.score))
      best = { sheet, header };
  }
  if (!best)
    throw new Error(
      "No encontramos columnas financieras reconocibles en las hojas del archivo.",
    );
  const lastHeaderColumn = Math.max(
    ...best.header.cells.map((cell) => cell.column),
  );
  const headers = Array.from({ length: lastHeaderColumn }, (_, index) =>
    best.header.cells.find((cell) => cell.column === index + 1)?.text || "",
  );
  return {
    fileName: file.name,
    sheetName: best.sheet.name,
    headerRow: best.header.row,
    headers,
    suggestedMapping: suggestedMapping(headers),
  };
}

function resolveCategory(
  kind: "income" | "expense",
  source: string,
  sheet: string,
  categories: Category[],
) {
  const normalized = normalize(`${source} ${sheet}`);
  const exact = categories.find(
    (category) =>
      category.kind === kind && normalized.includes(normalize(category.name)),
  );
  if (exact) return exact;
  const aliases: Array<[RegExp, string]> =
    kind === "income"
      ? [[/SUELDO|CONTRATO|NOMINA|SALARIO/, "Sueldo"]]
      : [
          [/PELUDO|VETERIN|ARENA|MASCOTA|NERO|ALBUS/, "Peludos"],
          [/TRANSPORTE|INDRIVE|PASAJE|TAXI|BUS/, "Transporte"],
          [/CARRO|SPARK|GASOLINA|TANQUEO|PEAJE/, "Carro"],
          [/DEUDA|PRESTAMO|CREDITO|TC |TARJETA/, "Deudas"],
          [/JUEGO|ROBUX|SUSCRIP|CRUNCHY|NETFLIX/, "Suscripciones y juegos"],
          [/COMIDA|ALMUERZO|DESAYUNO|CENA|MERCADO/, "Comida"],
          [/SALUD|MEDIC|DROGUERIA/, "Salud"],
          [/HOGAR|CASA|SERVICIO/, "Hogar"],
          [/PERSONAL|DANIELA|ROPA|REGALO/, "Personal"],
        ];
  const alias = aliases.find(([pattern]) => pattern.test(normalized));
  const target =
    alias?.[1] || (kind === "income" ? "Otros ingresos" : "Otros gastos");
  return (
    categories.find(
      (category) =>
        category.kind === kind &&
        normalize(category.name) === normalize(target),
    ) || categories.find((category) => category.kind === kind)
  );
}
function resolveAccount(
  source: string,
  sheet: string,
  header: string,
  accounts: Account[],
) {
  const contexts = [source, header, sheet].map(normalize).filter(Boolean);
  const matches = accounts.filter((account) => {
    const name = normalize(account.name);
    return contexts.some(
      (context) =>
        context === name ||
        (name.length >= 3 &&
          new RegExp(`(^|[^A-Z0-9])${escapeRegExp(name)}([^A-Z0-9]|$)`).test(
            context,
          )),
    );
  });
  return matches.length === 1 ? matches[0] : undefined;
}
function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
function inferKind(typeSource: string, ...contextSources: string[]) {
  const explicit = normalize(typeSource);
  if (/^(INGRESO|INCOME|ENTRADA|ABONO|CREDITO)$/.test(explicit))
    return "income" as const;
  if (/^(GASTO|EGRESO|EXPENSE|SALIDA|DEBITO)$/.test(explicit))
    return "expense" as const;
  const context = normalize(contextSources.join(" "));
  const income = /INGRESO|INCOME|ENTRADA/.test(context);
  const expense = /GASTO|EGRESO|EXPENSE|SALIDA/.test(context);
  if (income === expense) return null;
  return income ? ("income" as const) : ("expense" as const);
}
function inferKindFromCategory(source: string, categories: Category[]) {
  const normalized = normalize(source);
  if (!normalized) return null;
  const matches = categories.filter(
    (category) => normalize(category.name) === normalized,
  );
  return matches.length === 1 ? matches[0].kind : null;
}
function inferredYear(fileName: string, sheetName: string) {
  const match = /(20\d{2})/.exec(`${sheetName} ${fileName}`);
  return match?.[1] || String(new Date().getFullYear());
}

export async function validateExcelWorkbook(
  file: File,
  accounts: Account[],
  categories: Category[],
  model?: ExcelModel | null,
): Promise<ExcelValidationResult> {
  if (!accounts.length)
    throw new Error("Crea al menos una cuenta antes de importar movimientos.");
  const { bytes, workbook } = await loadFile(file),
    fileHash = await sha256(bytes),
    rows: ExcelImportRow[] = [],
    errors: ExcelRowError[] = [],
    sheets: SheetImportSummary[] = [],
    ignoredSheets: string[] = [];
  let scannedRows = 0;
  for (const sheet of workbook.worksheets.filter(
    (item) => item.state === "visible",
  )) {
    const header = sheetHeader(sheet);
    if (!header) {
      ignoredSheets.push(sheet.name);
      continue;
    }
    const detected = standardColumns(header.cells),
      fromModel = modelColumns(header.cells, model),
      standard = { ...detected, ...fromModel },
      split = splitColumns(header.cells);
    const isStandard = Boolean(standard.date && standard.amount);
    const isSplit = Boolean(
      (split.date || (split.month && split.day)) &&
      (split.incomes.length || split.expense),
    );
    if (!isStandard && !isSplit) {
      ignoredSheets.push(sheet.name);
      continue;
    }
    const beforeRows = rows.length,
      beforeErrors = errors.length,
      fallbackYear = inferredYear(file.name, sheet.name);
    let carriedYear = fallbackYear,
      carriedMonth = "",
      carriedDay = "";
    for (
      let rowNumber = header.row + 1;
      rowNumber <= sheet.rowCount;
      rowNumber += 1
    ) {
      scannedRows += 1;
      if (scannedRows > MAX_ROWS)
        throw new Error(
          `El libro supera el máximo de ${MAX_ROWS} filas de datos.`,
        );
      const row = sheet.getRow(rowNumber),
        value = (column: number) =>
          column ? rawValue(row.getCell(column)) : null;
      if (isStandard) {
        const sourceAmount = numberValue(value(standard.amount));
        if (sourceAmount === null && !textValue(value(standard.description)))
          continue;
        const messages: string[] = [],
          occurredOn = dateToIso(value(standard.date)),
          amountHeader = header.cells.find(
            (cell) => cell.column === standard.amount,
          )?.text || "",
          accountHeader = header.cells.find(
            (cell) => cell.column === standard.account,
          )?.text || "",
          inferredKind = inferKind(
            textValue(value(standard.type)),
            amountHeader,
            sheet.name,
          );
        const kind =
          inferredKind ||
          inferKindFromCategory(
            textValue(value(standard.category)),
            categories,
          ) ||
          (sourceAmount !== null && sourceAmount < 0 ? "expense" : null);
        const amount = sourceAmount === null ? null : Math.abs(sourceAmount);
        const capital = accounts.find(
          (item) => normalize(item.name) === "CAPITAL",
        );
        const account = resolveAccount(
          textValue(value(standard.account)),
          sheet.name,
          accountHeader,
          accounts,
        ) || capital;
        const category = kind
          ? resolveCategory(
              kind,
              textValue(value(standard.category)),
              sheet.name,
              categories,
            )
          : undefined;
        const description =
            textValue(value(standard.description)) ||
            `${sheet.name} · fila ${rowNumber}`,
          note = textValue(value(standard.note));
        if (!occurredOn) messages.push("Fecha no válida.");
        if (!kind) messages.push("Tipo no reconocido.");
        if (
          amount === null ||
          amount <= 0 ||
          amount > MAX_COP_AMOUNT
        )
          messages.push("Monto no válido.");
        if (!account) messages.push("No encontramos la cuenta automática Capital.");
        if (!category) messages.push("No hay una categoría compatible.");
        if (messages.length) {
          errors.push({ sheet: sheet.name, row: rowNumber, messages });
          continue;
        }
        rows.push({
          kind: kind!,
          account_id: account!.id,
          category_id: category!.id,
          amount: amount!,
          description: description.slice(0, 160),
          note: note.slice(0, 500) || null,
          occurred_on: occurredOn!,
          source_import_id: `excel:${fileHash.slice(0, 24)}:${normalize(sheet.name)}:${rowNumber}:${kind}`,
          source_row: rowNumber,
          source_sheet: sheet.name,
        });
        continue;
      }
      const yearText = textValue(value(split.year));
      if (/^20\d{2}$/.test(yearText)) carriedYear = yearText;
      const monthText = textValue(value(split.month));
      if (monthText) carriedMonth = monthText;
      const dayText = textValue(value(split.day));
      if (dayText) carriedDay = dayText;
      const occurredOn = split.date
        ? dateToIso(value(split.date))
        : splitDate(carriedYear, carriedMonth, carriedDay);
      const incomeAmounts = split.incomes
        .map((column) => numberValue(value(column)))
        .filter((amount): amount is number => amount !== null);
      const records = [
        {
          kind: "income" as const,
          amount: incomeAmounts.length
            ? incomeAmounts.reduce((sum, amount) => sum + amount, 0)
            : null,
          sourceCategory: textValue(value(split.incomeCategory)),
          description: textValue(value(split.incomeDescription)),
        },
        {
          kind: "expense" as const,
          amount: numberValue(value(split.expense)),
          sourceCategory: textValue(value(split.expenseCategory)),
          description: textValue(value(split.expenseDescription)),
        },
      ].filter((record) => record.amount !== null && record.amount !== 0);
      if (!records.length) continue;
      for (const record of records) {
        const messages: string[] = [];
        if (!occurredOn)
          messages.push("No pudimos construir la fecha con año, mes y día.");
        if (record.amount! < 0 || record.amount! > MAX_COP_AMOUNT)
          messages.push("El monto debe ser positivo y estar dentro del límite permitido.");
        const accountHeader = header.cells.find(
            (cell) => cell.column === split.account,
          )?.text || "",
          account = resolveAccount(
            textValue(value(split.account)),
            sheet.name,
            accountHeader,
            accounts,
          ) || accounts.find((item) => normalize(item.name) === "CAPITAL"),
          category = resolveCategory(
            record.kind,
            record.sourceCategory,
            sheet.name,
            categories,
          );
        if (!category) messages.push("No hay una categoría compatible.");
        if (!account) messages.push("No encontramos la cuenta automática Capital.");
        if (messages.length) {
          errors.push({ sheet: sheet.name, row: rowNumber, messages });
          continue;
        }
        const description =
          record.description ||
          record.sourceCategory ||
          `${sheet.name} · fila ${rowNumber}`;
        rows.push({
          kind: record.kind,
          account_id: account!.id,
          category_id: category!.id,
          amount: record.amount!,
          description: description.slice(0, 160),
          note: `Importado de ${sheet.name}. Categoría original: ${record.sourceCategory || "sin categoría"}`.slice(
            0,
            500,
          ),
          occurred_on: occurredOn!,
          source_import_id: `excel:${fileHash.slice(0, 24)}:${normalize(sheet.name)}:${rowNumber}:${record.kind}`,
          source_row: rowNumber,
          source_sheet: sheet.name,
        });
      }
    }
    sheets.push({
      sheet: sheet.name,
      headerRow: header.row,
      mode: isStandard ? "standard" : "income-expense",
      imported: rows.length - beforeRows,
      rejected: errors.length - beforeErrors,
      columns: header.cells.map((cell) => cell.text),
    });
  }
  if (!sheets.length)
    throw new Error(
      "Ninguna hoja contiene columnas financieras compatibles. Buscamos fechas o año/mes/día junto con ingresos, egresos o monto.",
    );
  if (!rows.length && !errors.length)
    throw new Error(
      "Las hojas compatibles no contienen movimientos con valores.",
    );
  return {
    fileName: file.name,
    fileHash,
    totalRows: rows.length + errors.length,
    rows,
    errors,
    sheets,
    ignoredSheets,
  };
}


export async function exportTransactionsWithModel(
  model: ExcelModel,
  transactions: Transaction[],
  accounts: Account[],
  categories: Category[],
) {
  if (
    model.id === DEFAULT_EXCEL_MODEL.id ||
    normalize(model.name).includes("CUENTAS DAVID") ||
    normalize(model.name).includes("MODELO GENERAL")
  ) {
    const templateResponse = await fetch(`${import.meta.env.BASE_URL}modelo-cuentas-general.xlsx`);
    if (!templateResponse.ok)
      throw new Error("No pudimos cargar el modelo general de Excel.");
    const workbook = await newWorkbook();
    const templateBytes = new Uint8Array(await templateResponse.arrayBuffer());
    await workbook.xlsx.load(templateBytes as unknown as ExcelJS.Buffer);
    const sheet = workbook.getWorksheet(model.sheet_name) || workbook.worksheets[0];
    if (!sheet) throw new Error("El modelo general no contiene una hoja utilizable.");
    const header = sheetHeader(sheet);
    if (!header) throw new Error("No encontramos los encabezados del modelo general.");
    const columns = splitColumns(header.cells);
    const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
    const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
    const monthNames = [
      "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
      "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE",
    ];
    const ordered = [...transactions].sort((left, right) =>
      left.occurred_on.localeCompare(right.occurred_on) || left.created_at.localeCompare(right.created_at),
    );
    ordered.forEach((transaction, index) => {
      const row = sheet.getRow(header.row + index + 1);
      const date = toDateParts(transaction.occurred_on);
      if (columns.year) row.getCell(columns.year).value = date.year;
      if (columns.month) row.getCell(columns.month).value = monthNames[date.month - 1];
      if (columns.day) row.getCell(columns.day).value = date.day;
      const category = transaction.is_transfer
        ? "Traslado interno"
        : categoryNames.get(transaction.category_id || "") || "Sin categoría";
      const account = accountNames.get(transaction.account_id) || "Capital";
      const detail = transaction.is_transfer
        ? transaction.description
        : `${transaction.description}${account ? ` · ${account}` : ""}`;
      if (transaction.kind === "income") {
        const amountColumn = columns.incomes[0];
        if (amountColumn) {
          row.getCell(amountColumn).value = transaction.amount;
          row.getCell(amountColumn).numFmt = '"$"#,##0';
        }
        if (columns.incomeCategory) row.getCell(columns.incomeCategory).value = category;
        if (columns.incomeDescription) row.getCell(columns.incomeDescription).value = detail;
      } else {
        if (columns.expense) {
          row.getCell(columns.expense).value = transaction.amount;
          row.getCell(columns.expense).numFmt = '"$"#,##0';
        }
        if (columns.expenseCategory) row.getCell(columns.expenseCategory).value = category;
        if (columns.expenseDescription) row.getCell(columns.expenseDescription).value = detail;
      }
    });
    const bytes = await workbook.xlsx.writeBuffer();
    return {
      fileName: `Cuentas_${new Date().toISOString().slice(0, 10)}.xlsx`,
      blob: new Blob([bytes as ArrayBuffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      }),
    };
  }
  const workbook = await newWorkbook();
  const sheetName = (model.sheet_name || "MOVIMIENTOS").slice(0, 31);
  const sheet = workbook.addWorksheet(sheetName);
  const headers = model.headers.length
    ? model.headers
    : ["FECHA", "TIPO", "CUENTA", "CATEGORIA", "DESCRIPCION", "MONTO", "NOTA"];
  const headerRowNumber = Math.max(1, model.header_row || 1);
  const headerRow = sheet.getRow(headerRowNumber);
  headers.forEach((header, index) => {
    headerRow.getCell(index + 1).value = header;
  });
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF12392E" } };
  headerRow.alignment = { vertical: "middle", horizontal: "center" };
  headerRow.height = 24;

  const mapping = new Map<string, keyof ExcelMapping>();
  for (const field of MODEL_FIELDS) {
    const sourceHeader = model.mapping[field.key];
    if (sourceHeader) mapping.set(normalize(sourceHeader), field.key);
  }
  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
  const categoryNames = new Map(categories.map((category) => [category.id, category.name]));
  const ordered = [...transactions].sort((left, right) =>
    left.occurred_on.localeCompare(right.occurred_on) || left.created_at.localeCompare(right.created_at),
  );
  ordered.forEach((transaction, rowIndex) => {
    const row = sheet.getRow(headerRowNumber + rowIndex + 1);
    headers.forEach((header, columnIndex) => {
      const field = mapping.get(normalize(header));
      const cell = row.getCell(columnIndex + 1);
      switch (field) {
        case "date":
          cell.value = new Date(`${transaction.occurred_on}T12:00:00`);
          cell.numFmt = "dd/mm/yyyy";
          break;
        case "type":
          cell.value = transaction.kind === "income" ? "Ingreso" : "Gasto";
          break;
        case "account":
          cell.value = accountNames.get(transaction.account_id) || "Capital";
          break;
        case "category":
          cell.value = transaction.is_transfer
            ? "Traslado interno"
            : categoryNames.get(transaction.category_id || "") || "Sin categoría";
          break;
        case "description":
          cell.value = transaction.description;
          break;
        case "amount":
          cell.value = transaction.amount;
          cell.numFmt = '"$"#,##0';
          break;
        case "note":
          cell.value = [transaction.is_transfer ? "Traslado interno" : "", transaction.note || ""]
            .filter(Boolean)
            .join(" · ");
          break;
        default:
          cell.value = null;
      }
    });
  });
  headers.forEach((header, index) => {
    const column = sheet.getColumn(index + 1);
    const field = mapping.get(normalize(header));
    column.width = field === "description" || field === "note" ? 28 : Math.max(13, Math.min(22, header.length + 4));
  });
  sheet.views = [{ state: "frozen", ySplit: headerRowNumber }];
  sheet.autoFilter = {
    from: { row: headerRowNumber, column: 1 },
    to: { row: headerRowNumber + Math.max(ordered.length, 1), column: headers.length },
  };
  const bytes = await workbook.xlsx.writeBuffer();
  const safeName = model.name.replace(/[^a-z0-9áéíóúñ_-]+/gi, "_").replace(/^_+|_+$/g, "") || "movimientos";
  return {
    fileName: `${safeName}_${new Date().toISOString().slice(0, 10)}.xlsx`,
    blob: new Blob([bytes as ArrayBuffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
  };
}

function toDateParts(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month, day };
}
