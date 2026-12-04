import { supabase } from "../lib/supabase";
import { MAX_COP_AMOUNT } from "../lib/money";
import type {
  Account,
  ArchivedAccount,
  Category,
  ExcelMapping,
  ExcelModel,
  FinancialContact,
  FinancialGoal,
  GoalEntry,
  ManagedProfile,
  NewTransaction,
  SavingsAdjustment,
  SharedExpense,
  SharedExpenseGroup,
  SharedExpensePayment,
  SharedExpenseSplit,
  SharedGroupMember,
  SharedSettlement,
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
// Selecting every available column keeps the client compatible while the
// optional financial-plan migration is being rolled out in Supabase.
const FINANCIAL_PLAN_SELECT = "*";

function isLegacyFinancialPlanSchema(error: unknown) {
  const value = error as { code?: string; message?: string } | null;
  return (
    value?.code === "42703" ||
    value?.code === "PGRST204" ||
    /counterparty_contact_id|principal_amount|due_date|metadata|financial_plan_status/i.test(
      value?.message || "",
    )
  );
}

function legacyFinancialPlanPayload(
  input: Partial<FinancialGoal>,
): Partial<FinancialGoal> {
  const payload: Partial<FinancialGoal> = {};
  for (const key of [
    "name",
    "kind",
    "target_amount",
    "planned_amount",
    "color",
    "is_active",
  ] as const) {
    if (input[key] !== undefined) Object.assign(payload, { [key]: input[key] });
  }
  return payload;
}

function mapFinancialPlan(item: Record<string, unknown>): FinancialGoal {
  return {
    ...item,
    target_amount: Number(item.target_amount),
    planned_amount: Number(item.planned_amount),
    linked_account_id: item.linked_account_id ?? null,
    counterparty_contact_id: item.counterparty_contact_id ?? null,
    principal_amount:
      item.principal_amount == null ? null : Number(item.principal_amount),
    due_date: item.due_date ?? null,
    status: item.status ?? "active",
    metadata: item.metadata ?? {},
  } as FinancialGoal;
}

function mapSharedExpense(item: Record<string, unknown>): SharedExpense {
  return { ...item, amount: Number(item.amount) } as SharedExpense;
}

const capitalAccount = {
  name: "Capital",
  kind: "pocket",
  opening_balance: 0,
  color: "#3ce28b",
  icon: "wallet",
};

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
  const { data, error } = await client().auth.getUser();
  if (error) throw error;
  if (!data.user?.id) throw new Error("No hay una sesión activa");
  return data.user.id;
}

export async function ensureStarterData() {
  const api = client();
  const userId = await currentUserId();
  const [accountsResult, categoriesResult] = await Promise.all(
    [
      api.from("accounts").select("id,name"),
      api.from("categories").select("*", { count: "exact", head: true }),
    ],
  );
  if (accountsResult.error) throw accountsResult.error;
  if (categoriesResult.error) throw categoriesResult.error;
  const hasCapital = (accountsResult.data || []).some(
    (account) => account.name.trim().toLocaleLowerCase("es") === "capital",
  );
  if (!hasCapital) {
    const { error } = await api
      .from("accounts")
      .insert({ ...capitalAccount, user_id: userId });
    if (error) throw error;
  }
  if (categoriesResult.count === 0) {
    const { error } = await api
      .from("categories")
      .insert(starterCategories.map((item) => ({ ...item, user_id: userId })));
    if (error) throw error;
  }
}

export async function loadProfile(): Promise<UserProfile> {
  const userId = await currentUserId();
  const withPhone = await client()
    .from("profiles")
    .select("id,display_name,role,phone")
    .eq("id", userId)
    .single();
  if (!withPhone.error) return withPhone.data as UserProfile;
  // 42703: the phone column does not exist yet (migration pending).
  if (withPhone.error.code !== "42703") throw withPhone.error;
  const { data, error } = await client()
    .from("profiles")
    .select("id,display_name,role")
    .eq("id", userId)
    .single();
  if (error) throw error;
  return { ...(data as UserProfile), phone: null };
}

export async function updateOwnProfile(input: {
  display_name: string;
  phone: string | null;
}): Promise<UserProfile> {
  const userId = await currentUserId();
  const { data, error } = await client()
    .from("profiles")
    .update({ display_name: input.display_name, phone: input.phone })
    .eq("id", userId)
    .select("id,display_name,role,phone")
    .single();
  if (error) throw error;
  return data as UserProfile;
}

/** Starts an email change; Supabase sends confirmation links before applying it. */
export async function requestEmailChange(email: string): Promise<void> {
  const { error } = await client().auth.updateUser(
    { email },
    { emailRedirectTo: window.location.origin },
  );
  if (error) throw error;
}

export async function changeOwnPassword(password: string): Promise<void> {
  const { error } = await client().auth.updateUser({ password });
  if (error) throw error;
}

export async function listManagedProfiles(): Promise<ManagedProfile[]> {
  const { data, error } = await client()
    .from("managed_profiles")
    .select("created_at,profile:profiles!managed_profiles_profile_id_fkey(id,email,display_name,role,created_at)")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data || [])
    .map((item) => item.profile)
    .filter(Boolean) as unknown as ManagedProfile[];
}

export async function createManagedProfile(input: {
  displayName: string;
  email: string;
  password: string;
}): Promise<{ profile: ManagedProfile; contact: FinancialContact }> {
  const { data, error } = await client().functions.invoke(
    "create-managed-profile",
    { body: input },
  );
  if (error) {
    let message = "No pudimos crear el perfil.";
    const context = (error as { context?: Response }).context;
    if (context) {
      try {
        const response = await context.clone().json();
        if (typeof response?.error === "string") message = response.error;
      } catch {
        // The generic message remains when the Edge Function returns no JSON.
      }
    }
    throw new Error(message);
  }
  if (!data?.profile || !data?.contact)
    throw new Error(data?.error || "No pudimos crear el perfil.");
  return {
    profile: data.profile as ManagedProfile,
    contact: data.contact as FinancialContact,
  };
}

export async function deleteManagedProfile(profileId: string): Promise<void> {
  const { data, error } = await client().functions.invoke(
    "delete-managed-profile",
    { body: { profileId } },
  );
  if (error) {
    let message = "No pudimos eliminar el perfil.";
    const context = (error as { context?: Response }).context;
    if (context) {
      try {
        const response = await context.clone().json();
        if (typeof response?.error === "string") message = response.error;
      } catch {
        // The generic message remains when the Edge Function returns no JSON.
      }
    }
    throw new Error(message);
  }
  if (data?.deletedProfileId !== profileId)
    throw new Error(data?.error || "No pudimos confirmar la eliminación del perfil.");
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
      .select("id,name,kind,opening_balance,color,icon,is_active,sort_order")
      .eq("is_active", true)
      .order("sort_order")
      .order("created_at"),
    api.from("categories").select("id,name,kind,color,icon").order("name"),
    api
      .from("transactions")
      .select(
        "id,account_id,category_id,kind,amount,description,note,occurred_on,created_at,source_import_id,is_transfer,transfer_group_id",
      )
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500),
    api
      .from("financial_goals")
      .select(FINANCIAL_PLAN_SELECT)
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
      sort_order: Number(item.sort_order),
    })) as Account[],
    categories: (categoryResult.data || []) as Category[],
    transactions: (transactionResult.data || []).map((item) => ({
      ...item,
      amount: Number(item.amount),
    })) as Transaction[],
    goals: (goalResult.data || []).map(mapFinancialPlan),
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
    .select(FINANCIAL_PLAN_SELECT)
    .single();
  if (error) throw error;
  return mapFinancialPlan(data);
}

export async function createFinancialGoal(
  input: Pick<
    FinancialGoal,
    "name" | "kind" | "target_amount" | "planned_amount" | "color"
  >,
): Promise<FinancialGoal> {
  const name = input.name.trim();
  if (!name || name.length > 80)
    throw new Error("El nombre del plan debe tener entre 1 y 80 caracteres");
  if (
    !Number.isSafeInteger(input.target_amount) ||
    input.target_amount <= 0 ||
    input.target_amount > MAX_COP_AMOUNT
  )
    throw new Error("El valor total del plan no es válido");
  if (
    !Number.isSafeInteger(input.planned_amount) ||
    input.planned_amount < 0 ||
    input.planned_amount > MAX_COP_AMOUNT
  )
    throw new Error("El valor planeado no es válido");

  const { data, error } = await client()
    .from("financial_goals")
    .insert({ ...input, name, user_id: await currentUserId() })
    .select(FINANCIAL_PLAN_SELECT)
    .single();
  if (error) throw error;
  return mapFinancialPlan(data);
}

export async function listFinancialContacts(): Promise<FinancialContact[]> {
  const { data, error } = await client()
    .from("financial_contacts")
    .select("id,linked_profile_id,name,email,created_at,updated_at")
    .order("name");
  if (error) throw error;
  return (data || []) as FinancialContact[];
}

export async function createFinancialContact(input: {
  name: string;
  email?: string | null;
  linked_profile_id?: string | null;
}): Promise<FinancialContact> {
  const name = input.name.trim();
  if (!name || name.length > 100)
    throw new Error("El nombre del contacto no es válido");
  const email = input.email?.trim() || null;
  if (email && (email.length < 3 || email.length > 320))
    throw new Error("El correo del contacto no es válido");

  const { data, error } = await client()
    .from("financial_contacts")
    .insert({
      owner_user_id: await currentUserId(),
      name,
      email,
      linked_profile_id: input.linked_profile_id || null,
    })
    .select("id,linked_profile_id,name,email,created_at,updated_at")
    .single();
  if (error) throw error;
  return data as FinancialContact;
}

export async function updateFinancialContact(
  id: string,
  input: Pick<FinancialContact, "name" | "email" | "linked_profile_id">,
): Promise<FinancialContact> {
  const name = input.name.trim();
  if (!name || name.length > 100)
    throw new Error("El nombre del contacto no es válido");
  const { data, error } = await client()
    .from("financial_contacts")
    .update({ ...input, name, email: input.email?.trim() || null })
    .eq("id", id)
    .select("id,linked_profile_id,name,email,created_at,updated_at")
    .single();
  if (error) throw error;
  return data as FinancialContact;
}

export async function deleteFinancialContact(id: string): Promise<void> {
  const { error } = await client().from("financial_contacts").delete().eq("id", id);
  if (error) throw error;
}

export async function createFinancialPlan(
  input: Pick<
    FinancialGoal,
    "name" | "kind" | "target_amount" | "planned_amount" | "color"
  > &
    Partial<
      Pick<
        FinancialGoal,
        | "counterparty_contact_id"
        | "principal_amount"
        | "due_date"
        | "status"
        | "metadata"
      >
    >,
): Promise<FinancialGoal> {
  const name = input.name.trim();
  if (!name || name.length > 80)
    throw new Error("El nombre del plan no es válido");
  if (
    !Number.isSafeInteger(input.target_amount) ||
    input.target_amount <= 0 ||
    input.target_amount > MAX_COP_AMOUNT
  )
    throw new Error("El valor objetivo del plan no es válido");
  if (
    input.principal_amount != null &&
    (!Number.isSafeInteger(input.principal_amount) ||
      input.principal_amount < 0 ||
      input.principal_amount > MAX_COP_AMOUNT)
  )
    throw new Error("El valor principal del plan no es válido");

  const userId = await currentUserId();
  if (input.kind === "savings") {
    const { data, error } = await client().rpc("create_savings_plan_with_pocket", {
      p_name: name,
      p_target_amount: input.target_amount,
      p_planned_amount: input.planned_amount,
      p_color: input.color,
      p_counterparty_contact_id: input.counterparty_contact_id ?? null,
      p_principal_amount: input.principal_amount ?? null,
      p_due_date: input.due_date ?? null,
      p_status: input.status ?? "active",
    });
    if (error) throw error;
    return mapFinancialPlan(data as Record<string, unknown>);
  }
  let { data, error } = await client()
    .from("financial_goals")
    .insert({ ...input, name, user_id: userId })
    .select(FINANCIAL_PLAN_SELECT)
    .single();
  if (error && isLegacyFinancialPlanSchema(error)) {
    if (input.kind !== "installment")
      throw new Error(
        "Este tipo de plan requiere aplicar la actualización pendiente de Supabase.",
      );
    const retry = await client()
      .from("financial_goals")
      .insert({
        ...legacyFinancialPlanPayload({ ...input, name }),
        user_id: userId,
      })
      .select(FINANCIAL_PLAN_SELECT)
      .single();
    data = retry.data;
    error = retry.error;
  }
  if (error) throw error;
  return mapFinancialPlan(data);
}

export async function updateFinancialPlan(
  id: string,
  input: Partial<
    Pick<
      FinancialGoal,
      | "name"
      | "target_amount"
      | "planned_amount"
      | "counterparty_contact_id"
      | "principal_amount"
      | "due_date"
      | "status"
      | "metadata"
      | "color"
      | "is_active"
    >
  >,
): Promise<FinancialGoal> {
  const payload = {
    ...input,
    ...(input.name == null ? {} : { name: input.name.trim() }),
  };
  let { data, error } = await client()
    .from("financial_goals")
    .update(payload)
    .eq("id", id)
    .select(FINANCIAL_PLAN_SELECT)
    .single();
  if (error && isLegacyFinancialPlanSchema(error)) {
    const retry = await client()
      .from("financial_goals")
      .update(legacyFinancialPlanPayload(payload))
      .eq("id", id)
      .select(FINANCIAL_PLAN_SELECT)
      .single();
    data = retry.data;
    error = retry.error;
  }
  if (error) throw error;
  return mapFinancialPlan(data);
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

export async function moveSavingsFunds(input: {
  goal_id: string;
  other_account_id: string;
  amount: number;
  direction: "deposit" | "withdraw";
  occurred_on: string;
  note: string | null;
}): Promise<GoalEntry> {
  if (!UUID_PATTERN.test(input.goal_id) || !UUID_PATTERN.test(input.other_account_id))
    throw new Error("El ahorro o la cuenta seleccionada no son válidos");
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > MAX_COP_AMOUNT)
    throw new Error("El monto debe ser un valor entero mayor que cero");
  const { data, error } = await client().rpc("move_savings_funds", {
    p_goal_id: input.goal_id,
    p_other_account_id: input.other_account_id,
    p_amount: input.amount,
    p_direction: input.direction,
    p_occurred_on: input.occurred_on,
    p_note: input.note,
  });
  if (error) throw error;
  return { ...(data as GoalEntry), amount: Number((data as GoalEntry).amount) };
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
    .select("id,name,kind,opening_balance,color,icon,is_active,sort_order")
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
    .select("id,name,kind,opening_balance,color,icon,is_active,sort_order")
    .single();
  if (error) throw error;
  return { ...data, opening_balance: Number(data.opening_balance) } as Account;
}

export async function createCategory(
  input: Pick<Category, "name" | "kind" | "color" | "icon">,
): Promise<Category> {
  const name = input.name.trim();
  if (!name || name.length > 60)
    throw new Error("El nombre de la categoría no es válido");
  const { data, error } = await client()
    .from("categories")
    .insert({ ...input, name, user_id: await currentUserId() })
    .select("id,name,kind,color,icon")
    .single();
  if (error) throw error;
  return data as Category;
}

export async function updateCategory(
  id: string,
  input: Pick<Category, "name" | "color">,
): Promise<Category> {
  const name = input.name.trim();
  if (!name || name.length > 60)
    throw new Error("El nombre de la categoría no es válido");
  const { data, error } = await client()
    .from("categories")
    .update({ name, color: input.color })
    .eq("id", id)
    .select("id,name,kind,color,icon")
    .single();
  if (error) throw error;
  return data as Category;
}

const ACCOUNT_COLUMNS = "id,name,kind,opening_balance,color,icon,is_active,sort_order";

function mapAccountRow<T extends { opening_balance: unknown; sort_order: unknown }>(row: T) {
  return {
    ...row,
    opening_balance: Number(row.opening_balance),
    sort_order: Number(row.sort_order),
  };
}

/** Soft delete. The accounts_track_deactivation trigger stamps deactivated_at = now(). */
export async function deactivateAccount(id: string) {
  const { error } = await client()
    .from("accounts")
    .update({ is_active: false })
    .eq("id", id);
  if (error) throw error;
}

/** The user's removed accounts, most recently removed first. */
export async function listArchivedAccounts(): Promise<ArchivedAccount[]> {
  const userId = await currentUserId();
  const result = await client()
    .from("accounts")
    .select(`${ACCOUNT_COLUMNS},deactivated_at`)
    .eq("user_id", userId)
    .eq("is_active", false)
    .order("deactivated_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (!result.error)
    return (result.data || []).map(mapAccountRow) as ArchivedAccount[];
  // 42703: deactivated_at does not exist yet (migration pending).
  if (result.error.code !== "42703") throw result.error;
  const { data, error } = await client()
    .from("accounts")
    .select(ACCOUNT_COLUMNS)
    .eq("user_id", userId)
    .eq("is_active", false)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map((row) => ({
    ...mapAccountRow(row),
    deactivated_at: null,
  })) as ArchivedAccount[];
}

/** Reactivates a removed account and places it last (sort_order = max + 1). */
export async function restoreAccount(id: string): Promise<Account> {
  const { data, error } = await client()
    .rpc("restore_account", { p_account_id: id })
    .select(ACCOUNT_COLUMNS)
    .single();
  if (error) throw error;
  return mapAccountRow(data as Record<string, unknown> & {
    opening_balance: unknown;
    sort_order: unknown;
  }) as unknown as Account;
}

export async function reorderAccounts(accountIds: string[]): Promise<void> {
  const { error } = await client().rpc("reorder_accounts", {
    p_account_ids: accountIds,
  });
  if (error) throw error;
}

export async function addTransaction(
  input: NewTransaction,
): Promise<Transaction> {
  const { data, error } = await client()
    .from("transactions")
    .insert({ ...input, user_id: await currentUserId() })
    .select(
      "id,account_id,category_id,kind,amount,description,note,occurred_on,created_at,source_import_id,is_transfer,transfer_group_id",
    )
    .single();
  if (error) throw error;
  return { ...data, amount: Number(data.amount) } as Transaction;
}

export async function updateTransaction(
  id: string,
  input: Pick<
    NewTransaction,
    "account_id" | "category_id" | "kind" | "amount" | "description" | "note" | "occurred_on"
  >,
): Promise<Transaction> {
  if (!UUID_PATTERN.test(id)) throw new Error("El movimiento no es válido");
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > MAX_COP_AMOUNT)
    throw new Error("El monto debe ser un valor entero mayor que cero");
  const description = input.description.trim();
  if (!description || description.length > 160)
    throw new Error("La descripción no es válida");
  const { data, error } = await client()
    .from("transactions")
    .update({ ...input, description })
    .eq("id", id)
    .eq("is_transfer", false)
    .select(
      "id,account_id,category_id,kind,amount,description,note,occurred_on,created_at,source_import_id,is_transfer,transfer_group_id",
    )
    .single();
  if (error) throw error;
  return { ...data, amount: Number(data.amount) } as Transaction;
}

export async function deleteTransaction(transaction: Transaction): Promise<string[]> {
  if (!UUID_PATTERN.test(transaction.id)) throw new Error("El movimiento no es válido");
  const api = client();
  let transactionIds = [transaction.id];
  if (transaction.transfer_group_id) {
    const { data, error } = await api
      .from("transactions")
      .select("id")
      .eq("transfer_group_id", transaction.transfer_group_id);
    if (error) throw error;
    transactionIds = (data || []).map((item) => item.id);
  }
  const { data: receiptRows, error: receiptError } = await api
    .from("transaction_receipts")
    .select("storage_path")
    .in("transaction_id", transactionIds);
  if (receiptError) throw receiptError;
  const storagePaths = (receiptRows || []).map((item) => item.storage_path);
  if (storagePaths.length) {
    const { error } = await api.storage.from("transaction-receipts").remove(storagePaths);
    if (error) throw error;
  }
  const deletion = transaction.transfer_group_id
    ? api.from("transactions").delete().eq("transfer_group_id", transaction.transfer_group_id)
    : api.from("transactions").delete().eq("id", transaction.id);
  const { error } = await deletion;
  if (error) throw error;
  return transactionIds;
}

export async function transferBetweenAccounts(input: {
  from_account_id: string;
  to_account_id: string;
  amount: number;
  occurred_on: string;
  note?: string | null;
}): Promise<Transaction[]> {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > MAX_COP_AMOUNT)
    throw new Error("El monto del traslado no es válido");
  const { data, error } = await client().rpc("transfer_between_accounts", {
    p_from_account_id: input.from_account_id,
    p_to_account_id: input.to_account_id,
    p_amount: input.amount,
    p_occurred_on: input.occurred_on,
    p_note: input.note || null,
  });
  if (error) throw error;
  return (data || []).map((item: Record<string, unknown>) => ({
    ...item,
    amount: Number(item.amount),
  })) as Transaction[];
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

export async function createSharedExpenseGroup(input: {
  name: string;
  description?: string | null;
  currency?: string;
}): Promise<SharedExpenseGroup> {
  const { data, error } = await client()
    .rpc("create_shared_expense_group", {
      p_name: input.name,
      p_description: input.description || null,
      p_currency: input.currency || "COP",
    })
    .single();
  if (error) throw error;
  return data as SharedExpenseGroup;
}

export async function listSharedExpenseGroups(): Promise<SharedExpenseGroup[]> {
  const { data, error } = await client()
    .from("shared_expense_groups")
    .select("id,created_by,name,description,currency,created_at,updated_at")
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []) as SharedExpenseGroup[];
}

export async function deleteSharedExpenseGroup(groupId: string): Promise<void> {
  if (!UUID_PATTERN.test(groupId)) throw new Error("El grupo no es válido");
  const { error } = await client().rpc("delete_shared_expense_group", {
    p_group_id: groupId,
  });
  if (error) throw error;
}

export async function listSharedGroupMembers(
  groupId: string,
): Promise<SharedGroupMember[]> {
  const { data, error } = await client()
    .from("shared_group_members")
    .select(
      "id,group_id,profile_id,contact_id,display_name,role,status,created_at",
    )
    .eq("group_id", groupId)
    .order("created_at");
  if (error) throw error;
  return (data || []) as SharedGroupMember[];
}

export async function addSharedGroupMember(input: {
  group_id: string;
  display_name: string;
  profile_id?: string | null;
  contact_id?: string | null;
  role?: SharedGroupMember["role"];
  status?: SharedGroupMember["status"];
}): Promise<SharedGroupMember> {
  if (!input.profile_id && !input.contact_id)
    throw new Error("El participante debe tener un perfil o contacto asociado");
  const { data, error } = await client()
    .from("shared_group_members")
    .insert({
      ...input,
      display_name: input.display_name.trim(),
      role: input.role || "member",
      status: input.status || (input.profile_id ? "active" : "invited"),
    })
    .select(
      "id,group_id,profile_id,contact_id,display_name,role,status,created_at",
    )
    .single();
  if (error) throw error;
  return data as SharedGroupMember;
}

export async function createSharedExpense(
  input: Pick<
    SharedExpense,
    | "group_id"
    | "title"
    | "description"
    | "amount"
    | "occurred_on"
    | "split_method"
    | "metadata"
  >,
): Promise<SharedExpense> {
  if (
    !Number.isSafeInteger(input.amount) ||
    input.amount <= 0 ||
    input.amount > MAX_COP_AMOUNT
  )
    throw new Error("El total del gasto compartido no es válido");
  const { data, error } = await client()
    .from("shared_expenses")
    .insert({ ...input, title: input.title.trim(), created_by: await currentUserId() })
    .select(
      "id,group_id,created_by,title,description,amount,occurred_on,split_method,status,metadata,created_at,updated_at",
    )
    .single();
  if (error) throw error;
  return mapSharedExpense(data);
}

export async function linkSharedExpenseReceipt(
  expenseId: string,
  receiptId: string,
): Promise<void> {
  const { error } = await client().from("shared_expense_receipts").insert({
    expense_id: expenseId,
    receipt_id: receiptId,
    linked_by: await currentUserId(),
  });
  if (error) throw error;
}

export async function listSharedExpenses(
  groupId: string,
): Promise<SharedExpense[]> {
  const { data, error } = await client()
    .from("shared_expenses")
    .select(
      "id,group_id,created_by,title,description,amount,occurred_on,split_method,status,metadata,created_at,updated_at",
    )
    .eq("group_id", groupId)
    .order("occurred_on", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(mapSharedExpense);
}

export async function deleteSharedExpense(expenseId: string): Promise<void> {
  if (!UUID_PATTERN.test(expenseId)) throw new Error("El gasto no es válido");
  const { error } = await client()
    .from("shared_expenses")
    .delete()
    .eq("id", expenseId);
  if (error) throw error;
}

export async function upsertSharedExpenseSplits(
  expenseId: string,
  splits: Array<Pick<SharedExpenseSplit, "member_id" | "allocation_value">>,
): Promise<SharedExpenseSplit[]> {
  if (splits.length === 0) throw new Error("El gasto debe tener participantes");
  if (splits.some((split) => split.allocation_value < 0))
    throw new Error("Los valores de reparto no pueden ser negativos");

  const api = client();
  const { error: upsertError } = await api.from("shared_expense_splits").upsert(
    splits.map((split) => ({ ...split, expense_id: expenseId })),
    { onConflict: "expense_id,member_id" },
  );
  if (upsertError) throw upsertError;

  const { data, error } = await api.rpc("recalculate_shared_expense_splits", {
    p_expense_id: expenseId,
  });
  if (error) throw error;
  return (data || []).map((item: Record<string, unknown>) => ({
    ...item,
    allocation_value: Number(item.allocation_value),
    amount_due: Number(item.amount_due),
  })) as SharedExpenseSplit[];
}

export async function addSharedExpensePayment(
  input: Pick<
    SharedExpensePayment,
    "expense_id" | "member_id" | "amount" | "paid_on" | "note"
  >,
): Promise<SharedExpensePayment> {
  if (
    !Number.isSafeInteger(input.amount) ||
    input.amount <= 0 ||
    input.amount > MAX_COP_AMOUNT
  )
    throw new Error("El pago real no es válido");
  const { data, error } = await client()
    .from("shared_expense_payments")
    .insert({ ...input, created_by: await currentUserId() })
    .select(
      "id,expense_id,member_id,amount,paid_on,note,created_by,created_at",
    )
    .single();
  if (error) throw error;
  return { ...data, amount: Number(data.amount) } as SharedExpensePayment;
}

export async function updateSharedExpensePayment(
  paymentId: string,
  input: Pick<SharedExpensePayment, "expense_id" | "member_id" | "amount" | "paid_on" | "note">,
): Promise<SharedExpensePayment> {
  if (!UUID_PATTERN.test(paymentId)) throw new Error("El aporte no es válido");
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0 || input.amount > MAX_COP_AMOUNT)
    throw new Error("El pago real no es válido");
  const { data, error } = await client()
    .from("shared_expense_payments")
    .update(input)
    .eq("id", paymentId)
    .select("id,expense_id,member_id,amount,paid_on,note,created_by,created_at")
    .single();
  if (error) throw error;
  return { ...data, amount: Number(data.amount) } as SharedExpensePayment;
}

export async function addSharedSettlement(
  input: Pick<
    SharedSettlement,
    | "group_id"
    | "expense_id"
    | "from_member_id"
    | "to_member_id"
    | "amount"
    | "settled_on"
    | "note"
  >,
): Promise<SharedSettlement> {
  if (
    !Number.isSafeInteger(input.amount) ||
    input.amount <= 0 ||
    input.amount > MAX_COP_AMOUNT
  )
    throw new Error("El valor de la liquidación no es válido");
  if (input.from_member_id === input.to_member_id)
    throw new Error("Una liquidación requiere dos participantes distintos");
  const { data, error } = await client()
    .from("shared_settlements")
    .insert({ ...input, created_by: await currentUserId() })
    .select(
      "id,group_id,expense_id,from_member_id,to_member_id,amount,settled_on,note,created_by,created_at",
    )
    .single();
  if (error) throw error;
  return { ...data, amount: Number(data.amount) } as SharedSettlement;
}

export async function loadSharedExpenseLedger(groupId: string): Promise<{
  members: SharedGroupMember[];
  expenses: SharedExpense[];
  splits: SharedExpenseSplit[];
  payments: SharedExpensePayment[];
  settlements: SharedSettlement[];
}> {
  const api = client();
  const [members, expenses, splits, payments, settlements] = await Promise.all([
    api
      .from("shared_group_members")
      .select("id,group_id,profile_id,contact_id,display_name,role,status,created_at")
      .eq("group_id", groupId),
    api
      .from("shared_expenses")
      .select(
        "id,group_id,created_by,title,description,amount,occurred_on,split_method,status,metadata,created_at,updated_at",
      )
      .eq("group_id", groupId),
    api
      .from("shared_expense_splits")
      .select("id,expense_id,member_id,allocation_value,amount_due,calculated_at,created_at"),
    api
      .from("shared_expense_payments")
      .select("id,expense_id,member_id,amount,paid_on,note,created_by,created_at"),
    api
      .from("shared_settlements")
      .select(
        "id,group_id,expense_id,from_member_id,to_member_id,amount,settled_on,note,created_by,created_at",
      )
      .eq("group_id", groupId),
  ]);
  const error =
    members.error || expenses.error || splits.error || payments.error || settlements.error;
  if (error) throw error;
  const expenseIds = new Set((expenses.data || []).map((item) => item.id));
  return {
    members: (members.data || []) as SharedGroupMember[],
    expenses: (expenses.data || []).map(mapSharedExpense),
    splits: (splits.data || [])
      .filter((item) => expenseIds.has(item.expense_id))
      .map((item) => ({
        ...item,
        allocation_value: Number(item.allocation_value),
        amount_due: Number(item.amount_due),
      })) as SharedExpenseSplit[],
    payments: (payments.data || [])
      .filter((item) => expenseIds.has(item.expense_id))
      .map((item) => ({ ...item, amount: Number(item.amount) })) as SharedExpensePayment[],
    settlements: (settlements.data || []).map((item) => ({
      ...item,
      amount: Number(item.amount),
    })) as SharedSettlement[],
  };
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
      "id,account_id,category_id,kind,amount,description,note,occurred_on,created_at,source_import_id,is_transfer,transfer_group_id",
    );
  if (error) throw error;
  return (data || []).map((item) => ({
    ...item,
    amount: Number(item.amount),
  })) as Transaction[];
}
