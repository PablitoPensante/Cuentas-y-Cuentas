import { supabase } from "../lib/supabase";
import type {
  Account,
  Category,
  ExcelMapping,
  ExcelModel,
  FinancialGoal,
  GoalEntry,
  NewTransaction,
  Transaction,
  UserProfile,
} from "../types/finance";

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
  const { data, error } = await client()
    .from("goal_entries")
    .insert({ ...input, user_id: await currentUserId() })
    .select("id,goal_id,amount,occurred_on,note,created_at")
    .single();
  if (error) throw error;
  return { ...data, amount: Number(data.amount) } as GoalEntry;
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
