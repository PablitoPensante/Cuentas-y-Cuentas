export type TransactionKind = "income" | "expense";
export type Account = {
  id: string;
  name: string;
  kind: "bank" | "cash" | "pocket";
  opening_balance: number;
  color: string;
  icon: string;
  is_active: boolean;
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
export type GoalKind = "installment" | "savings";
export type FinancialGoal = {
  id: string;
  name: string;
  kind: GoalKind;
  target_amount: number;
  planned_amount: number;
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
export type NewTransaction = Omit<Transaction, "id" | "created_at">;
