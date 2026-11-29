import { supabase } from "../lib/supabase";
import { MAX_COP_AMOUNT } from "../lib/money";
import type {
  Account,
  Category,
  ExcelMapping,
  ExcelModel,
  FinancialGoal,
  GoalEntry,
  NewTransaction,
  SavingsAdjustment,
  Transaction,
  TransactionReceipt,
  UserProfile,
} from "../types/finance";

const RECEIPT_BUCKET = "transaction-receipts";
const MAX_RECEIPT_SIZE_BYTES = 5 * 1024 * 1024;
const RECEIPT_EXTENSIONS = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
} as const;
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const starterAccounts = [
  { name: "Nequi", kind: "bank", color: "#9b59d0", icon: "wallet" },
  { name: "Efectivo", kind: "cash", color: "#d99b35", icon: "wallet" },
  { name: "Davivienda", kind: "bank", color: "#25b17b", icon: "wallet" },
  { name: "Daviplata", kind: "bank", color: "#e65f68", icon: "wallet" },
];

const starterCategories = [
  ["Sueldo", "income", "#15966b", "income"],
  ["Otros ingresos", "income", "#5e8eca", "income"],
  ["Comida", "expense", "#e09b57", "expense"],
  ["Transporte", "expense", "#5889c7", "expense"],
  ["Peludos", "expense", "#9b70c3", "paw"],
  ["Carro", "expense", "#4f9d88", "expense"],
  ["Personal", "expense", "#d66f77", "expense"],
  ["Suscripciones y juegos", "expense", "#7581c5", "expense"],
  ["Deudas", "expense", "#c25d61", "expense"],
  ["Salud", "expense", "#4ca1a3", "expense"],
  ["Hogar", "expense", "#b3894d", "expense"],
  ["Otros gastos", "expense", "#87918d", "expense"],
].map(([name, kind, color, icon]) => ({ name, kind, color, icon }));

function client() {
  if (!supabase) throw new Error("Supabase no está configurado");
  return supabase;
}

async function currentUserId() {
  const { data } = await client().auth.getUser();
  if (!data.user?.id) throw new Error("No hay una sesión activa");
  return data.user.id;
}

export async function ensureStarterData() {
  const api = client();
  const userId = await currentUserId();
  const [{ count: accountCount }, { count: categoryCount }] = await Promise.all(
    [
      api.from("accounts").select("*", { count: "exact", head: true }),
      api.from("categories").select("*", { count: "exact", head: true }),
    ],
  );
  if (accountCount === 0)
    await api
      .from("accounts")
      .insert(starterAccounts.map((item) => ({ ...item, user_id: userId })));
  if (categoryCount === 0)
    await api
      .from("categories")
      .insert(starterCategories.map((item) => ({ ...item, user_id: userId })));
}

export async function loadProfile(): Promise<UserProfile> {
  const { data, error } = await client()
    .from("profiles")
    .select("id,display_name,role")
    .single();
  if (error) throw error;
  return data as UserProfile;
}

export async function loadActiveExcelModel(): Promise<ExcelModel | null> {
  const { data, error } = await client()
    .from("excel_models")
    .select(
      "id,name,sheet_name,header_row,headers,mapping,is_active,created_at",
    )
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw error;
  return data as ExcelModel | null;
}

export async function saveExcelModel(input: {
  name: string;
  sheet_name: string;
  header_row: number;
  headers: string[];
  mapping: ExcelMapping;
}): Promise<ExcelModel> {
  const api = client();
  const userId = await currentUserId();
  const disable = await api
    .from("excel_models")
    .update({ is_active: false })
    .eq("is_active", true);
  if (disable.error) throw disable.error;
  const { data, error } = await api
    .from("excel_models")
    .insert({ ...input, created_by: userId, is_active: true })
    .select(
      "id,name,sheet_name,header_row,headers,mapping,is_active,created_at",
    )
    .single();
  if (error) throw error;
  return data as ExcelModel;
}

export async function loadFinanceData(): Promise<{
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  goals: FinancialGoal[];
  goalEntries: GoalEntry[];
}> {
  const api = client();
  const [
    accountResult,
    categoryResult,
    transactionResult,
    goalResult,
    goalEntryResult,
  ] = await Promise.all([
    api
      .from("accounts")
      .select("id,name,kind,opening_balance,color,icon,is_active")
      .eq("is_active", true)
      .order("created_at"),
    api.from("categories").select("id,name,kind,color,icon").order("name"),
    api
      .from("transactions")
      .select(
        "id,account_id,category_id,kind,amount,description,note,occurred_on,created_at,source_import_id",
      )
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500),
    api
      .from("financial_goals")
      .select("id,name,kind,target_amount,planned_amount,color,is_active")
      .eq("is_active", true)
      .order("created_at"),
    api
      .from("goal_entries")
      .select("id,goal_id,amount,occurred_on,note,created_at")
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false }),
  ]);
  const error =
    accountResult.error ||
    categoryResult.error ||
    transactionResult.error ||
    goalResult.error ||
    goalEntryResult.error;
  if (error) throw error;
  return {
    accounts: (accountResult.data || []).map((item) => ({
      ...item,
      opening_balance: Number(item.opening_balance),
    })) as Account[],
    categories: (categoryResult.data || []) as Category[],
    transactions: (transactionResult.data || []).map((item) => ({
      ...item,
      amount: Number(item.amount),
    })) as Transaction[],
    goals: (goalResult.data || []).map((item) => ({
      ...item,
      target_amount: Number(item.target_amount),
      planned_amount: Number(item.planned_amount),
    })) as FinancialGoal[],
    goalEntries: (goalEntryResult.data || []).map((item) => ({
      ...item,
      amount: Number(item.amount),
    })) as GoalEntry[],
  };
}

export async function updateFinancialGoal(
  id: string,
  input: Pick<
    FinancialGoal,
    "name" | "target_amount" | "planned_amount" | "color"
  >,
): Promise<FinancialGoal> {
  const { data, error } = await client()
    .from("financial_goals")
    .update(input)
    .eq("id", id)
    .select("id,name,kind,target_amount,planned_amount,color,is_active")
    .single();
  if (error) throw error;
  return {
    ...data,
    target_amount: Number(data.target_amount),
    planned_amount: Number(data.planned_amount),
  } as FinancialGoal;
}

export async function addGoalEntry(
  input: Pick<GoalEntry, "goal_id" | "amount" | "occurred_on" | "note">,
): Promise<GoalEntry> {
  if (
    !Number.isSafeInteger(input.amount) ||
    input.amount <= 0 ||
    input.amount > MAX_COP_AMOUNT
  )
    throw new Error("El aporte debe ser un valor entero mayor que cero");
  const { data, error } = await client()
    .from("goal_entries")
    .insert({ ...input, user_id: await currentUserId() })
    .select("id,goal_id,amount,occurred_on,note,created_at")
    .single();
  if (error) throw error;
  return { ...data, amount: Number(data.amount) } as GoalEntry;
}

export async function setSavingsGoalTotal(
  input: SavingsAdjustment,
): Promise<GoalEntry | null> {
  if (
    !Number.isSafeInteger(input.total_amount) ||
    input.total_amount < 0 ||
    input.total_amount > MAX_COP_AMOUNT
  )
    throw new Error("El total ahorrado debe ser un valor entero válido");
  const { data, error } = await client().rpc("set_savings_goal_total", {
    p_goal_id: input.goal_id,
    p_total: input.total_amount,
    p_occurred_on: input.occurred_on,
  });
  if (error) throw error;
  const entry = Array.isArray(data) ? data[0] : data;
  if (!entry) return null;
  return { ...entry, amount: Number(entry.amount) } as GoalEntry;
}

export async function createAccount(
  input: Pick<Account, "name" | "kind" | "opening_balance" | "color" | "icon">,
): Promise<Account> {
  const { data, error } = await client()
    .from("accounts")
    .insert({ ...input, user_id: await currentUserId() })
    .select("id,name,kind,opening_balance,color,icon,is_active")
    .single();
  if (error) throw error;
  return { ...data, opening_balance: Number(data.opening_balance) } as Account;
}

export async function updateAccount(
  id: string,
  input: Pick<Account, "name" | "kind" | "opening_balance" | "color">,
): Promise<Account> {
  const { data, error } = await client()
    .from("accounts")
    .update(input)
    .eq("id", id)
    .select("id,name,kind,opening_balance,color,icon,is_active")
    .single();
  if (error) throw error;
  return { ...data, opening_balance: Number(data.opening_balance) } as Account;
}

export async function deactivateAccount(id: string) {
  const { error } = await client()
    .from("accounts")
    .update({ is_active: false })
    .eq("id", id);
  if (error) throw error;
}

export async function addTransaction(
  input: NewTransaction,
): Promise<Transaction> {
  const { data, error } = await client()
    .from("transactions")
    .insert({ ...input, user_id: await currentUserId() })
    .select(
      "id,account_id,category_id,kind,amount,description,note,occurred_on,created_at,source_import_id",
    )
    .single();
  if (error) throw error;
  return { ...data, amount: Number(data.amount) } as Transaction;
}

export async function uploadTransactionReceipt(
  transactionId: string,
  file: File,
): Promise<TransactionReceipt> {
  const extension =
    RECEIPT_EXTENSIONS[file.type as keyof typeof RECEIPT_EXTENSIONS];
  if (!extension)
    throw new Error("El comprobante debe ser una imagen JPG, PNG o WebP");
  if (file.size <= 0 || file.size > MAX_RECEIPT_SIZE_BYTES)
    throw new Error("El comprobante debe pesar máximo 5 MB");
  if (!file.name || file.name.length > 255)
    throw new Error("El nombre del comprobante no es válido");
  if (!UUID_PATTERN.test(transactionId))
    throw new Error("La transacción indicada no es válida");

  const api = client();
  const userId = await currentUserId();
  const storagePath = `${userId}/${transactionId}/${crypto.randomUUID()}.${extension}`;
  const upload = await api.storage.from(RECEIPT_BUCKET).upload(storagePath, file, {
    cacheControl: "3600",
    contentType: file.type,
    upsert: false,
  });
  if (upload.error) throw upload.error;

  const { data, error } = await api
    .from("transaction_receipts")
    .insert({
      user_id: userId,
      transaction_id: transactionId,
      storage_path: upload.data.path,
      original_name: file.name,
      mime_type: file.type,
      size_bytes: file.size,
    })
    .select(
      "id,user_id,transaction_id,storage_path,original_name,mime_type,size_bytes,created_at",
    )
    .single();

  if (error) {
    const cleanup = await api.storage
      .from(RECEIPT_BUCKET)
      .remove([upload.data.path]);
    if (cleanup.error)
      throw new Error(
        `No se pudo registrar el comprobante ni limpiar el archivo: ${cleanup.error.message}`,
        { cause: error },
      );
    throw error;
  }

  return { ...data, size_bytes: Number(data.size_bytes) } as TransactionReceipt;
}

export async function createSignedReceiptUrl(
  storagePath: string,
  expiresInSeconds = 300,
): Promise<string> {
  const userId = await currentUserId();
  if (!storagePath.startsWith(`${userId}/`))
    throw new Error("El comprobante no pertenece al usuario activo");
  if (
    !Number.isSafeInteger(expiresInSeconds) ||
    expiresInSeconds < 60 ||
    expiresInSeconds > 3600
  )
    throw new Error("La vigencia de la URL debe estar entre 60 y 3600 segundos");

  const { data, error } = await client()
    .storage.from(RECEIPT_BUCKET)
    .createSignedUrl(storagePath, expiresInSeconds);
  if (error) throw error;
  return data.signedUrl;
}

export async function listTransactionReceipts(
  transactionIds: string[],
): Promise<TransactionReceipt[]> {
  const uniqueIds = [...new Set(transactionIds)];
  if (uniqueIds.length === 0) return [];
  if (uniqueIds.some((id) => !UUID_PATTERN.test(id)))
    throw new Error("Una de las transacciones indicadas no es válida");

  const { data, error } = await client()
    .from("transaction_receipts")
    .select(
      "id,user_id,transaction_id,storage_path,original_name,mime_type,size_bytes,created_at",
    )
    .in("transaction_id", uniqueIds)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map((item) => ({
    ...item,
    size_bytes: Number(item.size_bytes),
  })) as TransactionReceipt[];
}

export async function addTransactions(
  inputs: Array<NewTransaction & { source_import_id: string }>,
): Promise<Transaction[]> {
  const api = client();
  const userId = await currentUserId();
  const payload = inputs.map((item) => ({
    user_id: userId,
    account_id: item.account_id,
    category_id: item.category_id,
    kind: item.kind,
    amount: item.amount,
    description: item.description,
    note: item.note,
    occurred_on: item.occurred_on,
    source_import_id: item.source_import_id,
  }));
  const { data, error } = await api
    .from("transactions")
    .upsert(payload, {
      onConflict: "user_id,source_import_id",
      ignoreDuplicates: true,
    })
    .select(
      "id,account_id,category_id,kind,amount,description,note,occurred_on,created_at,source_import_id",
    );
  if (error) throw error;
  return (data || []).map((item) => ({
    ...item,
    amount: Number(item.amount),
  })) as Transaction[];
}
