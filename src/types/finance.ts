export type TransactionKind = "income" | "expense";
export type Account = {
  id: string;
  name: string;
  kind: "bank" | "cash" | "pocket";
  opening_balance: number;
  color: string;
  icon: string;
  is_active: boolean;
  sort_order: number;
};
/** A removed account (is_active = false). deactivated_at is null if removed before it was tracked. */
export type ArchivedAccount = Account & {
  deactivated_at: string | null;
};
export type Category = {
  id: string;
  name: string;
  kind: TransactionKind;
  color: string;
  icon: string;
};
export type UserProfile = {
  id: string;
  display_name: string;
  role: "owner" | "member";
  phone?: string | null;
};
export type ManagedProfile = {
  id: string;
  email: string;
  display_name: string;
  role: "member";
  created_at: string;
};
export type ExcelMapping = {
  date: string;
  type: string;
  account: string;
  category: string;
  description: string;
  amount: string;
  note: string;
};
export type ExcelModel = {
  id: string;
  name: string;
  sheet_name: string;
  header_row: number;
  headers: string[];
  mapping: ExcelMapping;
  is_active: boolean;
  created_at?: string;
};
export type GoalKind =
  | "installment"
  | "savings"
  | "purchase_installments"
  | "loan_receivable"
  | "debt_payable"
  | "custom";
export type FinancialPlanStatus =
  | "active"
  | "paused"
  | "completed"
  | "cancelled";
export type FinancialContact = {
  id: string;
  linked_profile_id: string | null;
  name: string;
  email: string | null;
  created_at: string;
  updated_at: string;
};
export type FinancialGoal = {
  id: string;
  name: string;
  kind: GoalKind;
  target_amount: number;
  planned_amount: number;
  linked_account_id?: string | null;
  counterparty_contact_id?: string | null;
  principal_amount?: number | null;
  due_date?: string | null;
  status?: FinancialPlanStatus;
  metadata?: Record<string, unknown>;
  color: string;
  is_active: boolean;
};
export type GoalEntry = {
  id: string;
  goal_id: string;
  amount: number;
  occurred_on: string;
  note: string | null;
  created_at: string;
};
export type SavingsAdjustment = {
  goal_id: string;
  total_amount: number;
  occurred_on: string;
};
export type Transaction = {
  id: string;
  account_id: string;
  category_id: string | null;
  kind: TransactionKind;
  amount: number;
  description: string;
  note: string | null;
  occurred_on: string;
  created_at: string;
  source_import_id?: string | null;
  is_transfer?: boolean;
  transfer_group_id?: string | null;
};
export type TransactionReceipt = {
  id: string;
  user_id: string;
  transaction_id: string;
  storage_path: string;
  original_name: string;
  mime_type: "image/jpeg" | "image/png" | "image/webp";
  size_bytes: number;
  created_at: string;
};
export type SharedSplitMethod = "equal" | "percentage" | "shares" | "fixed";
export type SharedExpenseGroup = {
  id: string;
  created_by: string;
  name: string;
  description: string | null;
  currency: string;
  created_at: string;
  updated_at: string;
};
export type SharedGroupMember = {
  id: string;
  group_id: string;
  profile_id: string | null;
  contact_id: string | null;
  display_name: string;
  role: "admin" | "member";
  status: "invited" | "active" | "left";
  created_at: string;
};
export type SharedExpense = {
  id: string;
  group_id: string;
  created_by: string;
  title: string;
  description: string | null;
  amount: number;
  occurred_on: string;
  split_method: SharedSplitMethod;
  status: "open" | "settled" | "void";
  metadata: Record<string, unknown>;
  created_at: string;
  updated_at: string;
};
export type SharedExpenseSplit = {
  id: string;
  expense_id: string;
  member_id: string;
  allocation_value: number;
  amount_due: number;
  calculated_at: string | null;
  created_at: string;
};
export type SharedExpensePayment = {
  id: string;
  expense_id: string;
  member_id: string;
  amount: number;
  paid_on: string;
  note: string | null;
  created_by: string;
  created_at: string;
};
export type SharedSettlement = {
  id: string;
  group_id: string;
  expense_id: string | null;
  from_member_id: string;
  to_member_id: string;
  amount: number;
  settled_on: string;
  note: string | null;
  created_by: string;
  created_at: string;
};
export type NewTransaction = Omit<Transaction, "id" | "created_at">;
