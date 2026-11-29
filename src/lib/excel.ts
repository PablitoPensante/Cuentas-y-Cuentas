import type ExcelJS from "exceljs";
import type {
  Account,
  Category,
  ExcelMapping,
  NewTransaction,
} from "../types/finance";

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_ROWS = 10000;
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
  const normalized =
    text.includes(",") && text.includes(".")
      ? text.replace(/\./g, "").replace(",", ".")
      : text.replace(/,/g, "");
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
    rowNumber <= Math.min(sheet.actualRowCount || 30, 30);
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
    date: findColumn(cells, [/^FECHA$/, /^DATE$/]),
    type: findColumn(cells, [/^TIPO$/, /NATURALEZA/]),
    account: findColumn(cells, [/^CUENTA$/, /BANCO/, /BOLSILLO/]),
    category: findColumn(cells, [/^CATEGORIA$/, /CLASIFICACION/]),
    description: findColumn(cells, [
      /^DESCRIPCION$/,
      /^CONCEPTO$/,
      /^DETALLE$/,
    ]),
    amount: findColumn(cells, [/^MONTO$/, /^VALOR$/, /^IMPORTE$/]),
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
    date: findColumn(cells, [/^FECHA$/]),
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
  const headers = best.header.cells.map((cell) => cell.text);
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
  accounts: Account[],
  defaultAccountId: string,
) {
  const normalized = normalize(source);
  return (
    accounts.find(
      (account) => normalized && normalized.includes(normalize(account.name)),
    ) ||
    accounts.find((account) => account.id === defaultAccountId) ||
    accounts[0]
  );
}
function inferredYear(fileName: string, sheetName: string) {
  const match = /(20\d{2})/.exec(`${sheetName} ${fileName}`);
  return match?.[1] || String(new Date().getFullYear());
}

export async function validateExcelWorkbook(
  file: File,
  accounts: Account[],
  categories: Category[],
  defaultAccountId: string,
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
    const standard = standardColumns(header.cells),
      split = splitColumns(header.cells);
    const isStandard = Boolean(
      standard.date && standard.type && standard.amount,
    );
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
      rowNumber <= sheet.actualRowCount;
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
        const amount = numberValue(value(standard.amount));
        if (amount === null && !textValue(value(standard.description)))
          continue;
        const messages: string[] = [],
          occurredOn = dateToIso(value(standard.date)),
          type = normalize(textValue(value(standard.type)));
        const kind = /INGRESO|INCOME|ENTRADA/.test(type)
          ? "income"
          : /GASTO|EGRESO|EXPENSE|SALIDA/.test(type)
            ? "expense"
            : null;
        const account = resolveAccount(
          textValue(value(standard.account)),
          accounts,
          defaultAccountId,
        );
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
        if (amount === null || amount <= 0) messages.push("Monto no válido.");
        if (!category) messages.push("No hay una categoría compatible.");
        if (messages.length) {
          errors.push({ sheet: sheet.name, row: rowNumber, messages });
          continue;
        }
        rows.push({
          kind: kind!,
          account_id: account.id,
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
        if (record.amount! < 0)
          messages.push("El monto no puede ser negativo.");
        const account = resolveAccount("", accounts, defaultAccountId),
          category = resolveCategory(
            record.kind,
            record.sourceCategory,
            sheet.name,
            categories,
          );
        if (!category) messages.push("No hay una categoría compatible.");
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
          account_id: account.id,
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
