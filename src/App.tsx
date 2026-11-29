import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Bell,
  CarFront,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Gamepad2,
  Image,
  Landmark,
  LockKeyhole,
  LogOut,
  PawPrint,
  Pencil,
  Plus,
  Search,
  Settings,
  Moon,
  Sun,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
  WalletCards,
  X,
} from "lucide-react";
import "./App.css";
import { supabase, supabaseConfigured } from "./lib/supabase";
import { demoAccounts, demoCategories, demoTransactions } from "./data/demo";
import type {
  Account,
  Category,
  ExcelModel,
  FinancialGoal,
  GoalEntry,
  NewTransaction,
  Transaction,
  TransactionReceipt,
  TransactionKind,
  UserProfile,
} from "./types/finance";
import {
  addTransaction,
  addTransactions,
  addGoalEntry,
  createAccount,
  createSignedReceiptUrl,
  deactivateAccount,
  ensureStarterData,
  loadActiveExcelModel,
  loadFinanceData,
  loadProfile,
  listTransactionReceipts,
  setSavingsGoalTotal,
  uploadTransactionReceipt,
  updateAccount,
  updateFinancialGoal,
} from "./services/financeService";
import { validateExcelWorkbook } from "./lib/excel";
import type { ExcelImportRow, ExcelValidationResult } from "./lib/excel";
import { MoneyInput } from "./components/MoneyInput";
import { MAX_COP_AMOUNT } from "./lib/money";
import {
  useDailyReminder,
  type DailyReminderController,
} from "./hooks/useDailyReminder";

type Screen = "inicio" | "movimientos" | "cuentas" | "excel" | "ajustes";
type Theme = "light" | "dark";
type TransactionModalPreset = {
  accountId?: string;
  kind?: TransactionKind;
  action?: "add" | "withdraw";
};
const THEME_STORAGE_KEY = "mis-cuentas-theme";
const MAX_RECEIPT_SIZE_BYTES = 5 * 1024 * 1024;
const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp"];

function getInitialTheme(): Theme {
  const savedTheme = localStorage.getItem(THEME_STORAGE_KEY);
  if (savedTheme === "light" || savedTheme === "dark") return savedTheme;
  return window.matchMedia("(prefers-color-scheme: light)").matches
    ? "light"
    : "dark";
}
const money = new Intl.NumberFormat("es-CO", {
  style: "currency",
  currency: "COP",
  maximumFractionDigits: 0,
});
const shortDate = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "short",
});
const goalEntryDate = new Intl.DateTimeFormat("es-CO", {
  day: "2-digit",
  month: "short",
  year: "numeric",
});
const appToday = new Date();
const todayIso = appToday.toISOString().slice(0, 10);
const headerDate = new Intl.DateTimeFormat("es-CO", {
  weekday: "long",
  day: "numeric",
  month: "long",
})
  .format(appToday)
  .toLocaleUpperCase("es");
const toDate = (value: string) => new Date(`${value}T12:00:00`);
const demoModel: ExcelModel = {
  id: "demo-model",
  name: "Modelo principal",
  sheet_name: "MOVIMIENTOS",
  header_row: 1,
  headers: [
    "FECHA",
    "TIPO",
    "CUENTA",
    "CATEGORIA",
    "DESCRIPCION",
    "MONTO",
    "NOTA",
  ],
  mapping: {
    date: "FECHA",
    type: "TIPO",
    account: "CUENTA",
    category: "CATEGORIA",
    description: "DESCRIPCION",
    amount: "MONTO",
    note: "NOTA",
  },
  is_active: true,
};
const demoGoals: FinancialGoal[] = [
  {
    id: "goal-car",
    name: "Carro",
    kind: "installment",
    target_amount: 35000000,
    planned_amount: 800000,
    color: "#53dca0",
    is_active: true,
  },
  {
    id: "goal-console",
    name: "Consola",
    kind: "savings",
    target_amount: 3000000,
    planned_amount: 300000,
    color: "#8d7cf4",
    is_active: true,
  },
];

function Login({
  onDemo,
  theme,
  onToggleTheme,
}: {
  onDemo: () => void;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMessage("");
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    setBusy(false);
    if (error)
      setMessage(
        "No pudimos iniciar sesión. Revisa el correo y la contraseña.",
      );
  }
  return (
    <main className="login-page">
      <section className="login-brand" aria-label="Presentación">
        <div className="brand-mark">
          <WalletCards size={28} />
        </div>
        <div>
          <p className="eyebrow">TU DINERO, SIN ENREDOS</p>
          <h1>
            Todo lo que tienes.
            <br />
            Todo lo que mueves.
          </h1>
          <p className="login-copy">
            Tus cuentas, bolsillos y movimientos en un espacio privado.
          </p>
        </div>
        <div className="login-pills">
          <span>Saldo al día</span>
          <span>Datos separados</span>
          <span>Acceso seguro</span>
        </div>
      </section>
      <section className="login-panel">
        <ThemeButton theme={theme} onToggle={onToggleTheme} />
        <div className="login-card">
          <div className="mobile-logo">
            <WalletCards size={24} /> Mis cuentas
          </div>
          <p className="eyebrow">BIENVENIDO</p>
          <h2>Entra a tus cuentas</h2>
          <p className="muted">
            Cada usuario tiene su propio espacio y no puede ver los datos de los
            demás.
          </p>
          <form onSubmit={submit}>
            <label>
              Correo
              <input
                autoComplete="username"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="correo@ejemplo.com"
                required
              />
            </label>
            <label>
              Contraseña
              <span className="password-field">
                <input
                  autoComplete="current-password"
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="Tu contraseña"
                  required
                />
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label="Mostrar contraseña"
                >
                  {showPassword ? <EyeOff size={19} /> : <Eye size={19} />}
                </button>
              </span>
            </label>
            {message && <p className="form-error">{message}</p>}
            <button
              className="primary-button"
              disabled={busy || !supabaseConfigured}
            >
              {busy ? "Entrando…" : "Entrar"}
            </button>
          </form>
          {!supabaseConfigured && (
            <div className="demo-box">
              <p>
                Supabase aún no está conectado. Puedes probar toda la interfaz
                en modo local.
              </p>
              <button className="secondary-button" onClick={onDemo}>
                Abrir vista demo
              </button>
            </div>
          )}
          <p className="security-note">
            <LockKeyhole size={14} /> La contraseña se valida en Supabase y no
            se guarda en esta aplicación.
          </p>
        </div>
      </section>
    </main>
  );
}

function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [authenticated, setAuthenticated] = useState(false),
    [authUserId, setAuthUserId] = useState<string | null>(null),
    [demoMode, setDemoMode] = useState(false),
    [screen, setScreen] = useState<Screen>("inicio");
  const [accounts, setAccounts] = useState<Account[]>([]),
    [categories, setCategories] = useState<Category[]>([]),
    [transactions, setTransactions] = useState<Transaction[]>([]);
  const [receipts, setReceipts] = useState<TransactionReceipt[]>([]),
    [globalNotice, setGlobalNotice] = useState("");
  const [profile, setProfile] = useState<UserProfile | null>(null),
    [excelModel, setExcelModel] = useState<ExcelModel | null>(null);
  const [goals, setGoals] = useState<FinancialGoal[]>([]),
    [goalEntries, setGoalEntries] = useState<GoalEntry[]>([]);
  const [loading, setLoading] = useState(Boolean(supabase)),
    [showBalance, setShowBalance] = useState(true),
    [query, setQuery] = useState("");
  const [transactionModal, setTransactionModal] =
      useState<TransactionModalPreset | null>(null),
    [accountModal, setAccountModal] = useState<Account | "new" | null>(null);
  const [goalEntryModal, setGoalEntryModal] = useState<FinancialGoal | null>(
      null,
    ),
    [goalEditModal, setGoalEditModal] = useState<FinancialGoal | null>(null),
    [savingsAdjustModal, setSavingsAdjustModal] =
      useState<FinancialGoal | null>(null),
    [goalHistoryModal, setGoalHistoryModal] =
      useState<FinancialGoal | null>(null);
  const dailyReminder = useDailyReminder(profile?.id ?? null);
  const authUserIdRef = useRef<string | null>(null);
  const receiptLoadRequestRef = useRef(0);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);
  useEffect(() => {
    const authClient = supabase;
    if (!authClient) return;

    let active = true;
    let receivedAuthEvent = false;

    function clearPrivateData() {
      setAccounts([]);
      setCategories([]);
      setTransactions([]);
      setReceipts([]);
      setGoals([]);
      setGoalEntries([]);
      setProfile(null);
      setExcelModel(null);
    }

    function applySession(userId: string | null) {
      if (!active) return;

      const userChanged = authUserIdRef.current !== userId;
      authUserIdRef.current = userId;
      setAuthenticated(Boolean(userId));

      if (!userId) {
        setAuthUserId(null);
        clearPrivateData();
        setLoading(false);
        return;
      }

      if (userChanged) {
        clearPrivateData();
        setLoading(true);
        setAuthUserId(userId);
      }
    }

    const { data: listener } = authClient.auth.onAuthStateChange(
      (_event, session) => {
        receivedAuthEvent = true;
        applySession(session?.user.id ?? null);
      },
    );

    const restoreTimeout = window.setTimeout(() => {
      if (!active || receivedAuthEvent) return;

      setLoading(false);
      void authClient.auth
        .getSession()
        .then(({ data, error }) => {
          if (error) throw error;
          applySession(data.session?.user.id ?? null);
        })
        .catch((error: unknown) => {
          console.error("No se pudo restaurar la sesión de Supabase", error);
          applySession(null);
        });
    }, 5000);

    return () => {
      active = false;
      window.clearTimeout(restoreTimeout);
      listener.subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    if (!authUserId) return;

    let active = true;
    ensureStarterData()
      .then(async () => {
        const [finance, userProfile, model] = await Promise.all([
          loadFinanceData(),
          loadProfile(),
          loadActiveExcelModel(),
        ]);
        if (!active || authUserIdRef.current !== authUserId) return;
        setAccounts(finance.accounts);
        setCategories(finance.categories);
        setTransactions(finance.transactions);
        setGoals(finance.goals);
        setGoalEntries(finance.goalEntries);
        setProfile(userProfile);
        setExcelModel(model);
      })
      .catch((error: unknown) => {
        console.error("No se pudieron cargar las cuentas", error);
      })
      .finally(() => {
        if (active && authUserIdRef.current === authUserId) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [authUserId]);
  useEffect(() => {
    if (!authUserId || demoMode) return;
    let active = true;
    const requestId = ++receiptLoadRequestRef.current;
    listTransactionReceipts(transactions.map((item) => item.id))
      .then((items) => {
        if (
          active &&
          requestId === receiptLoadRequestRef.current &&
          authUserIdRef.current === authUserId
        )
          setReceipts(items);
      })
      .catch((error: unknown) => {
        console.error("No se pudieron cargar los comprobantes", error);
      });
    return () => {
      active = false;
    };
  }, [authUserId, demoMode, transactions]);
  const totals = useMemo(() => {
    const income = transactions
      .filter((item) => item.kind === "income")
      .reduce((sum, item) => sum + item.amount, 0);
    const expense = transactions
      .filter((item) => item.kind === "expense")
      .reduce((sum, item) => sum + item.amount, 0);
    return {
      income,
      expense,
      balance:
        accounts.reduce((sum, item) => sum + item.opening_balance, 0) +
        income -
        expense,
    };
  }, [accounts, transactions]);
  const filteredTransactions = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("es");
    if (!term) return transactions;
    return transactions.filter((item) =>
      `${item.description} ${categories.find((value) => value.id === item.category_id)?.name || ""}`
        .toLocaleLowerCase("es")
        .includes(term),
    );
  }, [query, transactions, categories]);
  async function saveTransaction(input: NewTransaction, receiptFile?: File) {
    if (demoMode) {
      setTransactions((current) => [
        {
          ...input,
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
        },
        ...current,
      ]);
      setTransactionModal(null);
      return;
    }

    const created = await addTransaction(input);
    setTransactions((current) => [created, ...current]);
    if (!receiptFile) {
      setTransactionModal(null);
      return;
    }

    try {
      const uploadedReceipt = await uploadTransactionReceipt(
        created.id,
        receiptFile,
      );
      receiptLoadRequestRef.current += 1;
      setReceipts((current) => [
        uploadedReceipt,
        ...current.filter((item) => item.id !== uploadedReceipt.id),
      ]);
      try {
        const requestId = ++receiptLoadRequestRef.current;
        const updatedReceipts = await listTransactionReceipts([
          ...transactions.map((item) => item.id),
          created.id,
        ]);
        if (requestId === receiptLoadRequestRef.current)
          setReceipts(updatedReceipts);
      } catch (metadataError) {
        console.error(
          "El comprobante se subió, pero no se pudo refrescar su metadata",
          metadataError,
        );
      }
    } catch (error) {
      console.error("No se pudo subir el comprobante", error);
      setGlobalNotice(
        "Movimiento guardado, pero el comprobante no pudo subirse",
      );
    } finally {
      setTransactionModal(null);
    }
  }
  async function importExcelRows(rows: ExcelImportRow[]) {
    const inputs = rows.map(({ source_row: _sourceRow, ...item }) => item);
    if (demoMode) {
      const existing = new Set(
        transactions.map((item) => item.source_import_id).filter(Boolean),
      );
      const fresh = inputs
        .filter((item) => !existing.has(item.source_import_id))
        .map((item) => ({
          ...item,
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
        }));
      setTransactions((current) => [...fresh, ...current]);
      return fresh.length;
    }
    const created = await addTransactions(inputs);
    const refreshed = await loadFinanceData();
    setAccounts(refreshed.accounts);
    setCategories(refreshed.categories);
    setTransactions(refreshed.transactions);
    setGoals(refreshed.goals);
    setGoalEntries(refreshed.goalEntries);
    return created.length;
  }
  async function saveAccount(
    input: Pick<Account, "name" | "kind" | "opening_balance" | "color">,
    existing?: Account,
  ) {
    if (demoMode) {
      if (existing)
        setAccounts((current) =>
          current.map((item) =>
            item.id === existing.id ? { ...item, ...input } : item,
          ),
        );
      else
        setAccounts((current) => [
          ...current,
          {
            ...input,
            id: crypto.randomUUID(),
            icon: "wallet",
            is_active: true,
          },
        ]);
    } else if (existing) {
      const saved = await updateAccount(existing.id, input);
      setAccounts((current) =>
        current.map((item) => (item.id === existing.id ? saved : item)),
      );
    } else {
      const saved = await createAccount({ ...input, icon: "wallet" });
      setAccounts((current) => [...current, saved]);
    }
    setAccountModal(null);
  }
  async function removeAccount(account: Account) {
    if (demoMode)
      setAccounts((current) =>
        current.filter((item) => item.id !== account.id),
      );
    else {
      await deactivateAccount(account.id);
      setAccounts((current) =>
        current.filter((item) => item.id !== account.id),
      );
    }
  }
  async function saveGoalEntry(
    input: Pick<GoalEntry, "goal_id" | "amount" | "occurred_on" | "note">,
  ) {
    const created = demoMode
      ? {
          ...input,
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
        }
      : await addGoalEntry(input);
    setGoalEntries((current) => [created, ...current]);
    setGoalEntryModal(null);
  }
  async function saveSavingsTotal(
    goal: FinancialGoal,
    totalAmount: number,
    occurredOn: string,
  ) {
    if (goal.kind !== "savings")
      throw new Error("Solo se puede ajustar una meta de ahorro");
    if (
      !Number.isSafeInteger(totalAmount) ||
      totalAmount < 0 ||
      totalAmount > MAX_COP_AMOUNT
    )
      throw new Error("El total ahorrado no es válido");

    const currentTotal = goalEntries
      .filter((entry) => entry.goal_id === goal.id)
      .reduce((sum, entry) => sum + entry.amount, 0);
    const difference = totalAmount - currentTotal;
    const created = demoMode
      ? difference === 0
        ? null
        : {
            id: crypto.randomUUID(),
            goal_id: goal.id,
            amount: difference,
            occurred_on: occurredOn,
            note: `Ajuste automático de ahorro: total anterior ${currentTotal}, nuevo total ${totalAmount}`,
            created_at: new Date().toISOString(),
          }
      : await setSavingsGoalTotal({
          goal_id: goal.id,
          total_amount: totalAmount,
          occurred_on: occurredOn,
        });
    if (created) setGoalEntries((current) => [created, ...current]);
    setSavingsAdjustModal(null);
  }
  async function saveGoalConfig(
    goal: FinancialGoal,
    input: Pick<
      FinancialGoal,
      "name" | "target_amount" | "planned_amount" | "color"
    >,
  ) {
    const saved = demoMode
      ? { ...goal, ...input }
      : await updateFinancialGoal(goal.id, input);
    setGoals((current) =>
      current.map((item) => (item.id === goal.id ? saved : item)),
    );
    setGoalEditModal(null);
  }
  async function signOut() {
    if (demoMode) {
      setDemoMode(false);
      setAccounts([]);
      setCategories([]);
      setTransactions([]);
      setGoals([]);
      setGoalEntries([]);
      setProfile(null);
      setExcelModel(null);
      return;
    }
    await supabase?.auth.signOut();
  }
  function enterDemo() {
    setAccounts(demoAccounts);
    setCategories(demoCategories);
    setTransactions(demoTransactions);
    setGoals(demoGoals);
    setGoalEntries([]);
    setProfile({ id: "demo-owner", display_name: "Pablo", role: "owner" });
    setExcelModel(demoModel);
    setDemoMode(true);
  }
  if (loading)
    return (
      <div className="loading-screen">
        <div className="brand-mark">
          <WalletCards />
        </div>
        <p>Preparando tus cuentas…</p>
      </div>
    );
  if (!authenticated && !demoMode)
    return (
      <Login
        onDemo={enterDemo}
        theme={theme}
        onToggleTheme={() =>
          setTheme((current) => (current === "dark" ? "light" : "dark"))
        }
      />
    );
  const title =
    screen === "inicio"
      ? `Hola, ${profile?.display_name || "bienvenido"}`
      : screen[0].toUpperCase() + screen.slice(1);
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-logo">
          <div className="brand-mark small">
            <WalletCards />
          </div>
          <span>Mis cuentas</span>
        </div>
        <nav>
          <NavButton
            active={screen === "inicio"}
            onClick={() => setScreen("inicio")}
            icon={<BarChart3 />}
            label="Inicio"
          />
          <NavButton
            active={screen === "movimientos"}
            onClick={() => setScreen("movimientos")}
            icon={<ArrowDownLeft />}
            label="Movimientos"
          />
          <NavButton
            active={screen === "cuentas"}
            onClick={() => setScreen("cuentas")}
            icon={<WalletCards />}
            label="Cuentas"
          />
          <NavButton
            active={screen === "excel"}
            onClick={() => setScreen("excel")}
            icon={<FileSpreadsheet />}
            label="Excel"
          />
          <NavButton
            active={screen === "ajustes"}
            onClick={() => setScreen("ajustes")}
            icon={<Settings />}
            label="Ajustes"
          />
        </nav>
        <button className="signout-button" onClick={signOut}>
          <LogOut size={18} /> Salir
        </button>
      </aside>
      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">{headerDate}</p>
            <h2>{title}</h2>
          </div>
          <div className="profile-chip">
            <span>{profile?.role === "owner" ? "Propietario" : "Usuario"}</span>
            <ThemeButton
              theme={theme}
              onToggle={() =>
                setTheme((current) =>
                  current === "dark" ? "light" : "dark",
                )
              }
            />
            <button className="avatar" aria-label="Perfil">
              <UserRound size={20} />
            </button>
          </div>
        </header>
        {demoMode && (
          <div className="demo-banner">
            <Sparkles size={17} /> Modo local de prueba. Conecta Supabase para
            activar los dos accesos privados.
          </div>
        )}
        {globalNotice && (
          <div className="global-notice" role="status">
            <AlertTriangle size={18} />
            <span>{globalNotice}</span>
            <button
              type="button"
              className="icon-button"
              onClick={() => setGlobalNotice("")}
              aria-label="Cerrar aviso"
            >
              <X size={17} />
            </button>
          </div>
        )}
        {dailyReminder.notice && (
          <div className="global-notice reminder-notice" role="status">
            <Bell size={18} />
            <span>{dailyReminder.notice}</span>
            <button
              type="button"
              className="icon-button"
              onClick={dailyReminder.dismissNotice}
              aria-label="Cerrar recordatorio"
            >
              <X size={17} />
            </button>
          </div>
        )}
        {screen === "inicio" && (
          <Dashboard
            totals={totals}
            showBalance={showBalance}
            onToggleBalance={() => setShowBalance(!showBalance)}
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            receipts={receipts}
            goals={goals}
            goalEntries={goalEntries}
            onAdd={() => setTransactionModal({})}
            onGoalEntry={setGoalEntryModal}
            onGoalEdit={setGoalEditModal}
            onSavingsAdjust={setSavingsAdjustModal}
            onGoalHistory={setGoalHistoryModal}
            onSeeAll={() => setScreen("movimientos")}
          />
        )}
        {screen === "movimientos" && (
          <Movements
            transactions={filteredTransactions}
            receipts={receipts}
            categories={categories}
            query={query}
            onQuery={setQuery}
            onAdd={() => setTransactionModal({})}
          />
        )}
        {screen === "cuentas" && (
          <Accounts
            accounts={accounts}
            transactions={transactions}
            onAdd={() => setAccountModal("new")}
            onEdit={setAccountModal}
            onRemove={removeAccount}
            onTransaction={(account, kind) =>
              setTransactionModal({
                accountId: account.id,
                kind,
                action: kind === "income" ? "add" : "withdraw",
              })
            }
          />
        )}
        {screen === "excel" && (
          <ExcelModule
            accounts={accounts}
            categories={categories}
            onImport={importExcelRows}
          />
        )}
        {screen === "ajustes" && (
          <SettingsScreen
            demoMode={demoMode}
            profile={profile}
            model={excelModel}
            reminder={dailyReminder}
          />
        )}
      </main>
      <nav className="bottom-nav">
        <NavButton
          active={screen === "inicio"}
          onClick={() => setScreen("inicio")}
          icon={<BarChart3 />}
          label="Inicio"
        />
        <NavButton
          active={screen === "movimientos"}
          onClick={() => setScreen("movimientos")}
          icon={<ArrowDownLeft />}
          label="Movimientos"
        />
        <button
          className="floating-add"
          onClick={() => setTransactionModal({})}
          aria-label="Añadir movimiento"
        >
          <Plus />
        </button>
        <NavButton
          active={screen === "cuentas"}
          onClick={() => setScreen("cuentas")}
          icon={<WalletCards />}
          label="Cuentas"
        />
        <NavButton
          active={screen === "excel"}
          onClick={() => setScreen("excel")}
          icon={<FileSpreadsheet />}
          label="Excel"
        />
      </nav>
      {transactionModal && (
        <TransactionModal
          accounts={accounts}
          categories={categories}
          initialAccountId={transactionModal.accountId}
          initialKind={transactionModal.kind}
          action={transactionModal.action}
          onClose={() => setTransactionModal(null)}
          onSave={saveTransaction}
        />
      )}
      {accountModal && (
        <AccountModal
          account={accountModal === "new" ? undefined : accountModal}
          onClose={() => setAccountModal(null)}
          onSave={saveAccount}
        />
      )}
      {goalEntryModal && (
        <GoalEntryModal
          goal={goalEntryModal}
          onClose={() => setGoalEntryModal(null)}
          onSave={saveGoalEntry}
        />
      )}
      {goalEditModal && (
        <GoalEditModal
          goal={goalEditModal}
          onClose={() => setGoalEditModal(null)}
          onSave={saveGoalConfig}
        />
      )}
      {savingsAdjustModal && (
        <SavingsAdjustModal
          goal={savingsAdjustModal}
          currentTotal={goalEntries
            .filter((entry) => entry.goal_id === savingsAdjustModal.id)
            .reduce((sum, entry) => sum + entry.amount, 0)}
          onClose={() => setSavingsAdjustModal(null)}
          onSave={saveSavingsTotal}
        />
      )}
      {goalHistoryModal && (
        <GoalHistoryModal
          goal={goalHistoryModal}
          entries={goalEntries.filter(
            (entry) => entry.goal_id === goalHistoryModal.id,
          )}
          onClose={() => setGoalHistoryModal(null)}
        />
      )}
    </div>
  );
}

function ThemeButton({
  theme,
  onToggle,
}: {
  theme: Theme;
  onToggle: () => void;
}) {
  const nextTheme = theme === "dark" ? "claro" : "oscuro";
  return (
    <button
      type="button"
      className="theme-toggle"
      onClick={onToggle}
      aria-label={`Cambiar a tema ${nextTheme}`}
      title={`Cambiar a tema ${nextTheme}`}
    >
      {theme === "dark" ? <Sun size={19} /> : <Moon size={19} />}
      <span>{theme === "dark" ? "Claro" : "Oscuro"}</span>
    </button>
  );
}

function useModalBehavior(onClose: () => void) {
  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);
}

function NavButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      className={`nav-button ${active ? "active" : ""}`}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
function accountBalance(account: Account, transactions: Transaction[]) {
  return (
    account.opening_balance +
    transactions
      .filter((item) => item.account_id === account.id)
      .reduce(
        (sum, item) =>
          sum + (item.kind === "income" ? item.amount : -item.amount),
        0,
      )
  );
}

function Dashboard({
  totals,
  showBalance,
  onToggleBalance,
  accounts,
  categories,
  transactions,
  receipts,
  goals,
  goalEntries,
  onAdd,
  onGoalEntry,
  onGoalEdit,
  onSavingsAdjust,
  onGoalHistory,
  onSeeAll,
}: {
  totals: { income: number; expense: number; balance: number };
  showBalance: boolean;
  onToggleBalance: () => void;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  receipts: TransactionReceipt[];
  goals: FinancialGoal[];
  goalEntries: GoalEntry[];
  onAdd: () => void;
  onGoalEntry: (goal: FinancialGoal) => void;
  onGoalEdit: (goal: FinancialGoal) => void;
  onSavingsAdjust: (goal: FinancialGoal) => void;
  onGoalHistory: (goal: FinancialGoal) => void;
  onSeeAll: () => void;
}) {
  const recent = transactions.slice(0, 5);
  const expenseByCategory = categories
    .filter((category) => category.kind === "expense")
    .map((category) => ({
      ...category,
      total: transactions
        .filter(
          (item) => item.kind === "expense" && item.category_id === category.id,
        )
        .reduce((sum, item) => sum + item.amount, 0),
    }))
    .filter((item) => item.total > 0)
    .sort((a, b) => b.total - a.total)
    .slice(0, 4);
  const maxExpense = Math.max(
    ...expenseByCategory.map((item) => item.total),
    1,
  );
  return (
    <div className="page-grid">
      <section className="balance-card">
        <div className="balance-orbit orbit-one" />
        <div className="balance-orbit orbit-two" />
        <div className="balance-top">
          <span>
            <WalletCards size={16} /> Capital disponible
          </span>
          <button className="icon-button pale" onClick={onToggleBalance}>
            {showBalance ? <Eye size={20} /> : <EyeOff size={20} />}
          </button>
        </div>
        <strong>
          {showBalance ? money.format(totals.balance) : "••••••••"}
        </strong>
        <p>Saldo consolidado de tus cuentas activas</p>
        <div className="balance-stats">
          <div>
            <span className="stat-icon income">
              <ArrowUpRight />
            </span>
            <span>Entró</span>
            <b>{money.format(totals.income)}</b>
          </div>
          <div>
            <span className="stat-icon expense">
              <ArrowDownLeft />
            </span>
            <span>Salió</span>
            <b>{money.format(totals.expense)}</b>
          </div>
        </div>
      </section>
      <button className="register-card" onClick={onAdd}>
        <span className="register-glow" />
        <div className="register-icon">
          <Plus />
        </div>
        <div>
          <small>ACCIÓN RÁPIDA</small>
          <h3>Registrar movimiento</h3>
          <p>Agrega un ingreso o gasto y actualiza tu saldo al instante.</p>
        </div>
        <b>
          Continuar <ArrowUpRight size={17} />
        </b>
      </button>
      <section className="card accounts-preview">
        <div className="section-heading">
          <div>
            <p className="eyebrow">TUS BOLSILLOS</p>
            <h3>Cuentas</h3>
          </div>
          <button onClick={onSeeAll}>Ver movimientos</button>
        </div>
        <div className="account-row-list">
          {accounts.slice(0, 4).map((account) => (
            <AccountRow
              key={account.id}
              account={account}
              transactions={transactions}
            />
          ))}
        </div>
      </section>
      <section className="card category-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">RESUMEN</p>
            <h3>¿En qué se fue?</h3>
          </div>
        </div>
        {expenseByCategory.length ? (
          expenseByCategory.map((category) => (
            <div className="category-bar" key={category.id}>
              <div>
                <span>{category.name}</span>
                <b>{money.format(category.total)}</b>
              </div>
              <i>
                <em
                  style={{
                    width: `${Math.max(8, (category.total / maxExpense) * 100)}%`,
                    background: category.color,
                  }}
                />
              </i>
            </div>
          ))
        ) : (
          <EmptyState text="Todavía no hay gastos para mostrar." />
        )}
      </section>
      <GoalsPanel
        goals={goals}
        entries={goalEntries}
        onEntry={onGoalEntry}
        onEdit={onGoalEdit}
        onSavingsAdjust={onSavingsAdjust}
        onHistory={onGoalHistory}
      />
      <section className="card recent-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">ACTIVIDAD RECIENTE</p>
            <h3>Últimos movimientos</h3>
          </div>
          <button onClick={onSeeAll}>Ver todos</button>
        </div>
        <TransactionList
          transactions={recent}
          categories={categories}
          receipts={receipts}
        />
      </section>
    </div>
  );
}

function GoalsPanel({
  goals,
  entries,
  onEntry,
  onEdit,
  onSavingsAdjust,
  onHistory,
}: {
  goals: FinancialGoal[];
  entries: GoalEntry[];
  onEntry: (goal: FinancialGoal) => void;
  onEdit: (goal: FinancialGoal) => void;
  onSavingsAdjust: (goal: FinancialGoal) => void;
  onHistory: (goal: FinancialGoal) => void;
}) {
  return (
    <section className="goals-panel">
      <div className="goals-heading">
        <div>
          <p className="eyebrow">PLAN FINANCIERO</p>
          <h3>Cuotas y ahorro</h3>
        </div>
        <p>Dos objetivos distintos, un progreso claro.</p>
      </div>
      <div className="goals-grid">
        {goals.map((goal) => {
          const paid = entries
            .filter((entry) => entry.goal_id === goal.id)
            .reduce((sum, entry) => sum + entry.amount, 0);
          const percentage = Math.max(
            0,
            Math.min(100, (paid / goal.target_amount) * 100),
          );
          const isInstallment = goal.kind === "installment";
          return (
            <article
              className={`goal-card ${goal.kind}`}
              key={goal.id}
              style={{ "--goal-color": goal.color } as React.CSSProperties}
            >
              <div className="goal-top">
                <span className="goal-icon">
                  {isInstallment ? <CarFront /> : <Gamepad2 />}
                </span>
                <div>
                  <small>
                    {isInstallment ? "CUOTAS SIN INTERESES" : "PLAN DE AHORRO"}
                  </small>
                  <h4>{goal.name}</h4>
                </div>
                <button
                  className="goal-edit"
                  aria-label={`Editar meta ${goal.name}`}
                  onClick={() => onEdit(goal)}
                >
                  <Pencil size={15} />
                </button>
              </div>
              <div className="goal-money">
                <strong>{money.format(paid)}</strong>
                <span>de {money.format(goal.target_amount)}</span>
              </div>
              <div className="goal-progress">
                <i>
                  <em style={{ width: `${percentage}%` }} />
                </i>
                <div>
                  <span>{percentage.toFixed(1)}% completado</span>
                  <b>
                    Faltan{" "}
                    {money.format(Math.max(0, goal.target_amount - paid))}
                  </b>
                </div>
              </div>
              <div className="goal-plan">
                <span>
                  {isInstallment ? "Cuota planeada" : "Ahorro sugerido"}
                </span>
                <b>{money.format(goal.planned_amount)}</b>
              </div>
              <div className="goal-actions">
                <button className="goal-register" onClick={() => onEntry(goal)}>
                  <Plus size={17} />{" "}
                  {isInstallment ? "Registrar cuota" : "Registrar ahorro"}
                </button>
                {!isInstallment && (
                  <button
                    className="goal-register goal-adjust"
                    onClick={() => onSavingsAdjust(goal)}
                  >
                    <Pencil size={16} /> Editar ahorro
                  </button>
                )}
                <button
                  className={`goal-register goal-history-trigger ${isInstallment ? "" : "wide"}`}
                  onClick={() => onHistory(goal)}
                >
                  <Eye size={16} /> Ver movimientos
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Movements({
  transactions,
  receipts,
  categories,
  query,
  onQuery,
  onAdd,
}: {
  transactions: Transaction[];
  receipts: TransactionReceipt[];
  categories: Category[];
  query: string;
  onQuery: (value: string) => void;
  onAdd: () => void;
}) {
  return (
    <section className="card full-card">
      <div className="section-heading movements-heading">
        <div>
          <p className="eyebrow">HISTORIAL</p>
          <h3>Todos los movimientos</h3>
        </div>
        <button className="compact-primary" onClick={onAdd}>
          <Plus size={18} /> Añadir
        </button>
      </div>
      <label className="search-box">
        <Search size={18} />
        <input
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Buscar por descripción o categoría"
        />
      </label>
      <TransactionList
        transactions={transactions}
        categories={categories}
        receipts={receipts}
      />
    </section>
  );
}

function Accounts({
  accounts,
  transactions,
  onAdd,
  onEdit,
  onRemove,
  onTransaction,
}: {
  accounts: Account[];
  transactions: Transaction[];
  onAdd: () => void;
  onEdit: (account: Account) => void;
  onRemove: (account: Account) => Promise<void>;
  onTransaction: (account: Account, kind: TransactionKind) => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  return (
    <section className="card full-card accounts-manager">
      <div className="section-heading">
        <div>
          <p className="eyebrow">ORGANIZACIÓN</p>
          <h3>Tus cuentas y bolsillos</h3>
        </div>
        <button className="compact-primary" onClick={onAdd}>
          <Plus size={18} /> Nueva cuenta
        </button>
      </div>
      <p className="muted section-copy">
        Administra dónde está tu dinero. Al quitar una cuenta conservamos sus
        movimientos históricos.
      </p>
      <div className="accounts-detail-grid">
        {accounts.map((account) => {
          const related = transactions.filter(
            (item) => item.account_id === account.id,
          );
          const income = related
            .filter((item) => item.kind === "income")
            .reduce((sum, item) => sum + item.amount, 0);
          const expense = related
            .filter((item) => item.kind === "expense")
            .reduce((sum, item) => sum + item.amount, 0);
          return (
            <article className="account-detail" key={account.id}>
              <div className="account-detail-head">
                <span
                  className="account-icon"
                  style={{
                    color: account.color,
                    background: `${account.color}18`,
                  }}
                >
                  <Landmark />
                </span>
                <div>
                  <h4>{account.name}</h4>
                  <small>
                    {account.kind === "cash"
                      ? "Efectivo"
                      : account.kind === "pocket"
                        ? "Bolsillo"
                        : "Cuenta bancaria"}
                  </small>
                </div>
                <div className="account-actions">
                  <button
                    aria-label={`Editar ${account.name}`}
                    onClick={() => onEdit(account)}
                  >
                    <Pencil size={16} />
                  </button>
                  <button
                    className="danger"
                    aria-label={`Quitar ${account.name}`}
                    onClick={() => setConfirming(account.id)}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
              <strong className="account-current">
                {money.format(accountBalance(account, transactions))}
              </strong>
              <span className="account-current-label">Saldo actual</span>
              <div className="account-metrics">
                <div>
                  <span>Base</span>
                  <b>{money.format(account.opening_balance)}</b>
                </div>
                <div>
                  <span>Entradas</span>
                  <b className="income-text">+{money.format(income)}</b>
                </div>
                <div>
                  <span>Salidas</span>
                  <b className="expense-text">-{money.format(expense)}</b>
                </div>
                <div>
                  <span>Movimientos</span>
                  <b>{related.length}</b>
                </div>
              </div>
              <div className="account-money-actions">
                <button
                  className="account-money-button income"
                  onClick={() => onTransaction(account, "income")}
                >
                  <ArrowUpRight size={18} /> Agregar dinero
                </button>
                <button
                  className="account-money-button expense"
                  onClick={() => onTransaction(account, "expense")}
                >
                  <ArrowDownLeft size={18} /> Retirar dinero
                </button>
              </div>
              {confirming === account.id && (
                <div className="deactivate-confirm">
                  <span>¿Quitar de tus cuentas activas?</span>
                  <button
                    onClick={() => {
                      void onRemove(account);
                      setConfirming(null);
                    }}
                  >
                    Sí, quitar
                  </button>
                  <button onClick={() => setConfirming(null)}>Cancelar</button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}

function SettingsScreen({
  demoMode,
  profile,
  model,
  reminder,
}: {
  demoMode: boolean;
  profile: UserProfile | null;
  model: ExcelModel | null;
  reminder: DailyReminderController;
}) {
  const permissionLabel =
    reminder.permission === "granted"
      ? "Permitidas"
      : reminder.permission === "denied"
        ? "Bloqueadas"
        : reminder.permission === "unsupported"
          ? "No compatibles"
          : "Sin solicitar";
  return (
    <div className="settings-layout">
      <section className="card full-card settings-card">
        <p className="eyebrow">CONFIGURACIÓN</p>
        <h3>Recordatorio diario</h3>
        <p className="muted settings-intro">
          Te recuerda revisar tus movimientos mientras la aplicación esté
          abierta o cuando regreses a ella.
        </p>
        <div className="reminder-control-row">
          <div>
            <b>Recordar todos los días</b>
            <span>Un aviso máximo por día en este dispositivo.</span>
          </div>
          <label className="switch-control">
            <input
              type="checkbox"
              aria-label="Activar recordatorio diario"
              checked={reminder.enabled}
              onChange={(event) => reminder.setEnabled(event.target.checked)}
            />
            <span aria-hidden="true" />
            <em>{reminder.enabled ? "Activado" : "Desactivado"}</em>
          </label>
        </div>
        <div className="reminder-time-row">
          <label htmlFor="daily-reminder-time">Hora local</label>
          <input
            id="daily-reminder-time"
            type="time"
            value={reminder.hour}
            onChange={(event) => reminder.setHour(event.target.value)}
            disabled={!reminder.enabled}
          />
        </div>
        <div className="reminder-permission">
          <div>
            <span>Permiso del navegador</span>
            <b
              className={
                reminder.permission === "granted"
                  ? "status-ok"
                  : "status-pending"
              }
            >
              {permissionLabel}
            </b>
          </div>
          <button
            type="button"
            className="permission-button"
            onClick={() => void reminder.requestPermission()}
            disabled={
              reminder.permission === "unsupported" ||
              reminder.permission === "granted"
            }
          >
            <Bell size={16} />
            {reminder.permission === "granted"
              ? "Notificaciones permitidas"
              : "Permitir notificaciones"}
          </button>
        </div>
        {reminder.permission === "denied" && (
          <p className="reminder-inline-warning">
            Las notificaciones están bloqueadas. Mostraremos el recordatorio
            dentro de la aplicación.
          </p>
        )}
        {reminder.permission === "unsupported" && (
          <p className="reminder-inline-warning">
            Este navegador no admite notificaciones. Mostraremos el recordatorio
            dentro de la aplicación.
          </p>
        )}
        <p className="reminder-limit-note">
          No funciona con el navegador completamente cerrado y no se solicitará
          permiso sin que pulses el botón.
        </p>
      </section>

      <section className="card full-card settings-card">
        <p className="eyebrow">ESTADO</p>
        <h3>Estado de la aplicación</h3>
        <div className="setting-row">
          <span>Base de datos</span>
          <b className={demoMode ? "status-pending" : "status-ok"}>
            {demoMode ? "Modo local" : "Supabase conectado"}
          </b>
        </div>
        <div className="setting-row">
          <span>Perfil</span>
          <b>
            {profile?.role === "owner"
              ? "Propietario"
              : "Usuario independiente"}
          </b>
        </div>
        <div className="setting-row">
          <span>Moneda</span>
          <b>Peso colombiano (COP)</b>
        </div>
        <div className="setting-row">
          <span>Separación de datos</span>
          <b className="status-ok">Protegida por usuario</b>
        </div>
        <div className="setting-row">
          <span>Modelo Excel</span>
          <b className={model ? "status-ok" : "status-pending"}>
            {model ? model.name : "Sin configurar"}
          </b>
        </div>
        <div className="setting-row">
          <span>Descarga de plantillas o copias</span>
          <b>Desactivada</b>
        </div>
      </section>
    </div>
  );
}

function ExcelModule({
  accounts,
  categories,
  onImport,
}: {
  accounts: Account[];
  categories: Category[];
  onImport: (rows: ExcelImportRow[]) => Promise<number>;
}) {
  const importRef = useRef<HTMLInputElement>(null);
  const [validation, setValidation] = useState<ExcelValidationResult | null>(
    null,
  );
  const [error, setError] = useState(""),
    [result, setResult] = useState(""),
    [busy, setBusy] = useState(false);
  async function chooseImport(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    setResult("");
    setValidation(null);
    try {
      setValidation(await validateExcelWorkbook(file, accounts, categories));
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No pudimos revisar el archivo.",
      );
    } finally {
      setBusy(false);
      if (importRef.current) importRef.current.value = "";
    }
  }
  async function confirmImport() {
    if (!validation || !validation.rows.length) return;
    setBusy(true);
    setError("");
    try {
      const imported = await onImport(validation.rows);
      const duplicates = validation.rows.length - imported;
      setResult(
        `${imported} movimiento${imported === 1 ? "" : "s"} importado${imported === 1 ? "" : "s"}${duplicates ? `. ${duplicates} ya existían.` : "."}`,
      );
      setValidation(null);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No pudimos importar los movimientos.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="excel-page">
      <section className="excel-hero">
        <div>
          <p className="eyebrow">EXCEL BAJO TUS REGLAS</p>
          <h3>Un libro completo, una vista simple</h3>
          <p>
            Importa un archivo y revisa los movimientos encontrados antes de
            guardarlos. El archivo original nunca se modifica ni se descarga
            una copia.
          </p>
        </div>
        <div className="excel-hero-icon">
          <FileSpreadsheet />
        </div>
      </section>
      <section className="excel-action-card import-card excel-primary-action">
          <span className="excel-card-icon">
            <Upload />
          </span>
          <div>
            <p className="eyebrow">IMPORTACIÓN AUTOMÁTICA</p>
            <h4>Importar Excel</h4>
            <p>
              Detectamos hojas, encabezados y columnas equivalentes para
              consolidar fechas, ingresos, gastos, cuentas, categorías y
              descripciones.
            </p>
          </div>
          <input
            ref={importRef}
            hidden
            type="file"
            accept=".xlsx"
            onChange={(event) => void chooseImport(event.target.files?.[0])}
          />
          <button
            disabled={busy || !accounts.length}
            onClick={() => importRef.current?.click()}
          >
            <Upload size={18} /> {busy ? "Revisando…" : "Importar Excel"}
          </button>
      </section>
      {error && (
        <div className="excel-message error">
          <AlertTriangle />
          <div>
            <b>No se pudo completar</b>
            <span>{error}</span>
          </div>
        </div>
      )}
      {result && (
        <div className="excel-message success">
          <CheckCircle2 />
          <div>
            <b>Listo</b>
            <span>{result}</span>
          </div>
        </div>
      )}
      {validation && (
        <section
          className={`excel-preview ${validation.errors.length ? "has-errors" : "ready"}`}
        >
          <div className="preview-heading">
            <div>
              <p className="eyebrow">REVISIÓN DEL ARCHIVO</p>
              <h3>{validation.fileName}</h3>
            </div>
            <div className="preview-counts">
              <span>{validation.totalRows} filas</span>
              <span className="valid">{validation.rows.length} válidas</span>
              <span className="invalid">
                {validation.errors.length} con errores
              </span>
            </div>
          </div>
          <div className="sheet-summary-grid">
            {validation.sheets.map((sheet) => (
              <div className="sheet-summary" key={sheet.sheet}>
                <div>
                  <FileSpreadsheet size={17} />
                  <b>{sheet.sheet}</b>
                </div>
                <span>Encabezados en fila {sheet.headerRow}</span>
                <small>
                  {sheet.imported} movimientos ·{" "}
                  {sheet.mode === "income-expense"
                    ? "Ingresos/Egresos"
                    : "Formato estándar"}
                </small>
              </div>
            ))}
          </div>
          {validation.ignoredSheets.length > 0 && (
            <p className="ignored-sheets">
              Sin movimientos reconocibles:{" "}
              {validation.ignoredSheets.join(", ")}.
            </p>
          )}
          {validation.errors.length > 0 && (
            <div className="error-list">
              {validation.errors.slice(0, 20).map((item) => (
                <div key={`${item.sheet}-${item.row}`}>
                  <b>
                    {item.sheet} · fila {item.row}
                  </b>
                  <span>{item.messages.join(" ")}</span>
                </div>
              ))}
            </div>
          )}
          {validation.rows.length > 0 && (
            <div className="preview-table">
              <table>
                <thead>
                  <tr>
                    <th>Hoja</th>
                    <th>Fila</th>
                    <th>Fecha</th>
                    <th>Tipo</th>
                    <th>Cuenta</th>
                    <th>Categoría</th>
                    <th>Descripción</th>
                    <th>Monto</th>
                  </tr>
                </thead>
                <tbody>
                  {validation.rows.slice(0, 10).map((row) => (
                    <tr key={row.source_import_id}>
                      <td>{row.source_sheet}</td>
                      <td>{row.source_row}</td>
                      <td>{row.occurred_on}</td>
                      <td>{row.kind === "income" ? "Ingreso" : "Gasto"}</td>
                      <td>
                        {
                          accounts.find((item) => item.id === row.account_id)
                            ?.name
                        }
                      </td>
                      <td>
                        {
                          categories.find((item) => item.id === row.category_id)
                            ?.name
                        }
                      </td>
                      <td>{row.description}</td>
                      <td>{money.format(row.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {validation.rows.length > 0 && (
            <button
              className="confirm-import"
              disabled={busy}
              onClick={() => void confirmImport()}
            >
              <CheckCircle2 size={18} /> Importar {validation.rows.length}{" "}
              movimientos válidos
            </button>
          )}
        </section>
      )}
    </div>
  );
}

function AccountRow({
  account,
  transactions,
}: {
  account: Account;
  transactions: Transaction[];
}) {
  return (
    <div className="account-row">
      <span
        className="account-icon"
        style={{ color: account.color, background: `${account.color}18` }}
      >
        <WalletCards />
      </span>
      <div>
        <b>{account.name}</b>
        <small>
          {account.kind === "cash"
            ? "Efectivo"
            : account.kind === "pocket"
              ? "Bolsillo"
              : "Cuenta bancaria"}
        </small>
      </div>
      <strong>{money.format(accountBalance(account, transactions))}</strong>
    </div>
  );
}
function TransactionList({
  transactions,
  categories,
  receipts,
}: {
  transactions: Transaction[];
  categories: Category[];
  receipts: TransactionReceipt[];
}) {
  if (!transactions.length)
    return (
      <EmptyState text="Aún no hay movimientos. Registra el primero cuando quieras." />
    );
  return (
    <div className="transaction-list">
      {transactions.map((item) => {
        const category = categories.find(
          (value) => value.id === item.category_id,
        );
        const receipt = receipts.find(
          (value) => value.transaction_id === item.id,
        );
        return (
          <div className="transaction-row" key={item.id}>
            <span className={`transaction-icon ${item.kind}`}>
              {category?.icon === "paw" ? (
                <PawPrint />
              ) : item.kind === "income" ? (
                <ArrowUpRight />
              ) : (
                <ArrowDownLeft />
              )}
            </span>
            <div>
              <b>{item.description}</b>
              <small>
                {category?.name || "Sin categoría"} ·{" "}
                {shortDate.format(toDate(item.occurred_on))}
              </small>
            </div>
            <div className="transaction-tail">
              <strong className={item.kind}>
                {item.kind === "income" ? "+" : "-"}
                {money.format(item.amount)}
              </strong>
              {receipt && <ReceiptButton receipt={receipt} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ReceiptButton({ receipt }: { receipt: TransactionReceipt }) {
  const [loading, setLoading] = useState(false),
    [error, setError] = useState("");

  async function openReceipt() {
    setLoading(true);
    setError("");
    try {
      const url = await createSignedReceiptUrl(receipt.storage_path);
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      link.click();
    } catch (reason) {
      console.error("No se pudo abrir el comprobante", reason);
      setError("No se pudo abrir");
    } finally {
      setLoading(false);
    }
  }

  return (
    <span className="receipt-action">
      <button
        type="button"
        className="receipt-button"
        onClick={() => void openReceipt()}
        disabled={loading}
        aria-label={`Ver comprobante de ${receipt.original_name}`}
      >
        <Image size={14} /> {loading ? "Abriendo…" : "Comprobante"}
      </button>
      {error && <small role="alert">{error}</small>}
    </span>
  );
}
function EmptyState({ text }: { text: string }) {
  return (
    <div className="empty-state">
      <Sparkles />
      <span>{text}</span>
    </div>
  );
}

function TransactionModal({
  accounts,
  categories,
  initialAccountId,
  initialKind,
  action,
  onClose,
  onSave,
}: {
  accounts: Account[];
  categories: Category[];
  initialAccountId?: string;
  initialKind?: TransactionKind;
  action?: "add" | "withdraw";
  onClose: () => void;
  onSave: (input: NewTransaction, receiptFile?: File) => Promise<void>;
}) {
  const cameraInputRef = useRef<HTMLInputElement>(null),
    galleryInputRef = useRef<HTMLInputElement>(null),
    previewUrlRef = useRef("");
  const [kind, setKind] = useState<TransactionKind>(initialKind || "expense"),
    [accountId, setAccountId] = useState(
      accounts.some((account) => account.id === initialAccountId)
        ? initialAccountId || ""
        : accounts[0]?.id || "",
    ),
    [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState<number | null>(null),
    [description, setDescription] = useState(""),
    [date, setDate] = useState(todayIso),
    [note, setNote] = useState(""),
    [receiptFile, setReceiptFile] = useState<File | null>(null),
    [receiptPreview, setReceiptPreview] = useState(""),
    [fileError, setFileError] = useState(""),
    [submitError, setSubmitError] = useState(""),
    [busy, setBusy] = useState(false);
  useModalBehavior(onClose);
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);
  const visibleCategories = categories.filter((item) => item.kind === kind);
  const selectedAccount = accounts.find((account) => account.id === accountId);
  const modalEyebrow = action
    ? kind === "income"
      ? "AGREGAR DINERO"
      : "RETIRAR DINERO"
    : "NUEVO REGISTRO";
  const modalTitle = action
    ? kind === "income"
      ? `Agregar dinero a ${selectedAccount?.name || "la cuenta"}`
      : `Retirar dinero de ${selectedAccount?.name || "la cuenta"}`
    : "Registrar movimiento";
  function chooseKind(value: TransactionKind) {
    setKind(value);
    setCategoryId("");
  }
  function chooseReceipt(file?: File) {
    setFileError("");
    if (!file) return;
    if (!RECEIPT_TYPES.includes(file.type)) {
      setFileError("Usa una imagen JPG, PNG o WebP.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_RECEIPT_SIZE_BYTES) {
      setFileError("El comprobante debe pesar máximo 5 MB.");
      return;
    }
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = URL.createObjectURL(file);
    setReceiptPreview(previewUrlRef.current);
    setReceiptFile(file);
  }
  function removeReceipt() {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = "";
    setReceiptPreview("");
    setReceiptFile(null);
    setFileError("");
    if (cameraInputRef.current) cameraInputRef.current.value = "";
    if (galleryInputRef.current) galleryInputRef.current.value = "";
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (amount === null || amount <= 0) return;
    setBusy(true);
    setSubmitError("");
    try {
      await onSave(
        {
          kind,
          account_id: accountId,
          category_id: categoryId || null,
          amount,
          description: description.trim(),
          note: note.trim() || null,
          occurred_on: date,
          source_import_id: null,
        },
        receiptFile || undefined,
      );
    } catch (reason) {
      console.error("No se pudo guardar el movimiento", reason);
      setSubmitError("No pudimos guardar el movimiento. Intenta de nuevo.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop">
      <section
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="transaction-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">{modalEyebrow}</p>
            <h3 id="transaction-modal-title">{modalTitle}</h3>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar modal"
          >
            <X />
          </button>
        </div>
        <div className="kind-toggle">
          <button
            className={kind === "expense" ? "active" : ""}
            onClick={() => chooseKind("expense")}
          >
            Gasto
          </button>
          <button
            className={kind === "income" ? "active" : ""}
            onClick={() => chooseKind("income")}
          >
            Ingreso
          </button>
        </div>
        <form className="transaction-form" onSubmit={submit}>
          <label>
            Monto
            <MoneyInput
              min={1}
              value={amount}
              onValueChange={setAmount}
              placeholder="$ 0"
              required
            />
          </label>
          <label>
            Descripción
            <input
              maxLength={160}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              required
            />
          </label>
          <div className="form-grid">
            <label>
              Cuenta
              <span className="select-wrap">
                <select
                  value={accountId}
                  onChange={(event) => setAccountId(event.target.value)}
                  required
                >
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </span>
            </label>
            <label>
              Categoría
              <span className="select-wrap">
                <select
                  value={categoryId}
                  onChange={(event) => setCategoryId(event.target.value)}
                >
                  <option value="">Sin categoría</option>
                  {visibleCategories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </span>
            </label>
          </div>
          <label>
            Fecha
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          </label>
          <label>
            Nota opcional
            <textarea
              maxLength={500}
              value={note}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          <fieldset className="receipt-fieldset">
            <legend>Comprobante (opcional)</legend>
            <p>
              Adjunta una foto si quieres. Confirma tú mismo los datos antes de
              guardar; la aplicación no los completa automáticamente.
            </p>
            {!receiptFile ? (
              <div className="receipt-picker-actions">
                <button
                  type="button"
                  className="receipt-pick-button"
                  onClick={() => cameraInputRef.current?.click()}
                >
                  <Image size={17} /> Usar cámara
                </button>
                <button
                  type="button"
                  className="receipt-pick-button"
                  onClick={() => galleryInputRef.current?.click()}
                >
                  <Upload size={17} /> Elegir de galería
                </button>
              </div>
            ) : (
              <div className="receipt-preview">
                <img src={receiptPreview} alt="Vista previa del comprobante" />
                <div>
                  <b>{receiptFile.name}</b>
                  <span>{formatFileSize(receiptFile.size)}</span>
                </div>
                <button
                  type="button"
                  className="receipt-remove"
                  onClick={removeReceipt}
                >
                  <Trash2 size={15} /> Quitar
                </button>
              </div>
            )}
            <input
              ref={cameraInputRef}
              className="receipt-native-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={(event) => chooseReceipt(event.target.files?.[0])}
            />
            <input
              ref={galleryInputRef}
              className="receipt-native-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => chooseReceipt(event.target.files?.[0])}
            />
            {fileError && (
              <span className="receipt-error" role="alert">
                {fileError}
              </span>
            )}
            <small>JPG, PNG o WebP · máximo 5 MB</small>
          </fieldset>
          {submitError && (
            <p className="form-error" role="alert">
              {submitError}
            </p>
          )}
          <button
            className="primary-button"
            disabled={busy || !accountId || amount === null || amount <= 0}
          >
            {busy ? "Guardando…" : "Guardar movimiento"}
          </button>
        </form>
      </section>
    </div>
  );
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function GoalEntryModal({
  goal,
  onClose,
  onSave,
}: {
  goal: FinancialGoal;
  onClose: () => void;
  onSave: (
    input: Pick<GoalEntry, "goal_id" | "amount" | "occurred_on" | "note">,
  ) => Promise<void>;
}) {
  const [amount, setAmount] = useState<number | null>(
      goal.planned_amount || null,
    ),
    [date, setDate] = useState(todayIso),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false);
  useModalBehavior(onClose);
  const isInstallment = goal.kind === "installment";
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (amount === null || amount <= 0) return;
    setBusy(true);
    try {
      await onSave({
        goal_id: goal.id,
        amount,
        occurred_on: date,
        note: note.trim() || null,
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop">
      <section
        className="modal goal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="goal-entry-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">
              {isInstallment ? "NUEVA CUOTA" : "NUEVO AHORRO"}
            </p>
            <h3 id="goal-entry-modal-title">
              {isInstallment ? "Registrar cuota" : "Registrar ahorro"} ·{" "}
              {goal.name}
            </h3>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar modal"
          >
            <X />
          </button>
        </div>
        <div className="goal-modal-summary">
          <span>{isInstallment ? <CarFront /> : <Gamepad2 />}</span>
          <div>
            <small>Meta total</small>
            <b>{money.format(goal.target_amount)}</b>
          </div>
        </div>
        <form className="transaction-form" onSubmit={submit}>
          <label>
            Monto
            <MoneyInput
              min={1}
              value={amount}
              onValueChange={setAmount}
              required
            />
          </label>
          <label>
            Fecha
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          </label>
          <label>
            Nota opcional
            <textarea
              maxLength={300}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={
                isInstallment ? "Ej. Cuota de enero" : "Ej. Ahorro de quincena"
              }
            />
          </label>
          <button
            className="primary-button"
            disabled={busy || amount === null || amount <= 0}
          >
            {busy
              ? "Guardando…"
              : isInstallment
                ? "Guardar cuota"
                : "Guardar ahorro"}
          </button>
        </form>
      </section>
    </div>
  );
}

function GoalHistoryModal({
  goal,
  entries,
  onClose,
}: {
  goal: FinancialGoal;
  entries: GoalEntry[];
  onClose: () => void;
}) {
  useModalBehavior(onClose);
  const sortedEntries = [...entries].sort(
    (left, right) =>
      right.occurred_on.localeCompare(left.occurred_on) ||
      right.created_at.localeCompare(left.created_at),
  );
  const isInstallment = goal.kind === "installment";

  return (
    <div className="modal-backdrop">
      <section
        className="modal goal-modal goal-history-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="goal-history-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">HISTORIAL DE LA META</p>
            <h3 id="goal-history-modal-title">Movimientos · {goal.name}</h3>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar historial"
          >
            <X />
          </button>
        </div>
        {sortedEntries.length ? (
          <div className="goal-history-list">
            {sortedEntries.map((entry) => {
              const isAdjustment =
                entry.note?.startsWith("Ajuste automático de ahorro:") ||
                entry.amount < 0;
              return (
                <article className="goal-history-row" key={entry.id}>
                  <div className="goal-history-copy">
                    <div className="goal-history-meta">
                      <span
                        className={`goal-entry-badge ${isAdjustment ? "adjustment" : "contribution"}`}
                      >
                        {isAdjustment
                          ? "Ajuste manual"
                          : isInstallment
                            ? "Cuota"
                            : "Aporte"}
                      </span>
                      <time dateTime={entry.occurred_on}>
                        {goalEntryDate.format(toDate(entry.occurred_on))}
                      </time>
                    </div>
                    <p>{entry.note || "Sin nota"}</p>
                  </div>
                  <strong
                    className={entry.amount < 0 ? "negative" : "positive"}
                  >
                    {entry.amount < 0 ? "−" : "+"}
                    {money.format(Math.abs(entry.amount))}
                  </strong>
                </article>
              );
            })}
          </div>
        ) : (
          <EmptyState
            text={
              isInstallment
                ? "Todavía no hay cuotas registradas en esta meta."
                : "Todavía no hay aportes ni ajustes en esta meta."
            }
          />
        )}
      </section>
    </div>
  );
}

function SavingsAdjustModal({
  goal,
  currentTotal,
  onClose,
  onSave,
}: {
  goal: FinancialGoal;
  currentTotal: number;
  onClose: () => void;
  onSave: (
    goal: FinancialGoal,
    totalAmount: number,
    occurredOn: string,
  ) => Promise<void>;
}) {
  const [total, setTotal] = useState<number | null>(currentTotal),
    [date, setDate] = useState(todayIso),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useModalBehavior(onClose);
  const difference = total === null ? null : total - currentTotal;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (total === null || total < 0 || total > MAX_COP_AMOUNT) return;
    setBusy(true);
    setError("");
    try {
      await onSave(goal, total, date);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No pudimos guardar el ajuste de ahorro.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop">
      <section
        className="modal goal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="savings-adjust-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">AJUSTE CON HISTORIAL</p>
            <h3 id="savings-adjust-modal-title">Editar ahorro · {goal.name}</h3>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar modal"
          >
            <X />
          </button>
        </div>
        <div className="goal-modal-summary">
          <span>
            <Gamepad2 />
          </span>
          <div>
            <small>Total registrado actualmente</small>
            <b>{money.format(currentTotal)}</b>
          </div>
        </div>
        <form className="transaction-form" onSubmit={submit}>
          <label>
            Total ahorrado correcto
            <MoneyInput
              min={0}
              value={total}
              onValueChange={setTotal}
              placeholder="$ 0"
              required
              autoFocus
            />
          </label>
          <label>
            Fecha del ajuste
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              required
            />
          </label>
          <p className="adjustment-preview">
            {difference === null || difference === 0
              ? "No hay diferencia por registrar."
              : `${difference > 0 ? "Se sumará" : "Se restará"} ${money.format(Math.abs(difference))} mediante una entrada de ajuste.`}
          </p>
          <p className="muted">
            El historial anterior se conserva; solo se añadirá la diferencia.
          </p>
          {error && <p className="form-error">{error}</p>}
          <button
            className="primary-button"
            disabled={busy || total === null || total < 0}
          >
            {busy ? "Guardando…" : "Guardar ajuste"}
          </button>
        </form>
      </section>
    </div>
  );
}

function GoalEditModal({
  goal,
  onClose,
  onSave,
}: {
  goal: FinancialGoal;
  onClose: () => void;
  onSave: (
    goal: FinancialGoal,
    input: Pick<
      FinancialGoal,
      "name" | "target_amount" | "planned_amount" | "color"
    >,
  ) => Promise<void>;
}) {
  const [name, setName] = useState(goal.name),
    [target, setTarget] = useState<number | null>(goal.target_amount),
    [planned, setPlanned] = useState<number | null>(goal.planned_amount),
    [color, setColor] = useState(goal.color),
    [busy, setBusy] = useState(false);
  useModalBehavior(onClose);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (target === null || target <= 0 || planned === null || planned < 0)
      return;
    setBusy(true);
    try {
      await onSave(goal, {
        name: name.trim(),
        target_amount: target,
        planned_amount: planned,
        color,
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop">
      <section
        className="modal goal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="goal-edit-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">EDITAR OBJETIVO</p>
            <h3 id="goal-edit-modal-title">
              {goal.kind === "installment"
                ? "Plan de cuotas"
                : "Plan de ahorro"}
            </h3>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar modal"
          >
            <X />
          </button>
        </div>
        <form className="transaction-form account-form" onSubmit={submit}>
          <label>
            Nombre
            <input
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
            />
          </label>
          <label>
            Valor total de la meta
            <MoneyInput
              min={1}
              value={target}
              onValueChange={setTarget}
              required
            />
          </label>
          <label>
            {goal.kind === "installment"
              ? "Valor normal de cada cuota"
              : "Ahorro sugerido por aporte"}
            <MoneyInput
              min={0}
              value={planned}
              onValueChange={setPlanned}
              required
            />
          </label>
          <label>
            Color
            <input
              className="color-input"
              type="color"
              value={color}
              onChange={(event) => setColor(event.target.value)}
            />
          </label>
          <button
            className="primary-button"
            disabled={
              busy ||
              target === null ||
              target <= 0 ||
              planned === null ||
              planned < 0
            }
          >
            {busy ? "Guardando…" : "Guardar objetivo"}
          </button>
        </form>
      </section>
    </div>
  );
}

function AccountModal({
  account,
  onClose,
  onSave,
}: {
  account?: Account;
  onClose: () => void;
  onSave: (
    input: Pick<Account, "name" | "kind" | "opening_balance" | "color">,
    existing?: Account,
  ) => Promise<void>;
}) {
  const [name, setName] = useState(account?.name || ""),
    [kind, setKind] = useState<Account["kind"]>(account?.kind || "bank"),
    [opening, setOpening] = useState<number | null>(
      account?.opening_balance ?? 0,
    ),
    [color, setColor] = useState(account?.color || "#3ce28b"),
    [busy, setBusy] = useState(false);
  useModalBehavior(onClose);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (opening === null) return;
    setBusy(true);
    try {
      await onSave(
        { name: name.trim(), kind, opening_balance: opening, color },
        account,
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop">
      <section
        className="modal account-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="account-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">
              {account ? "EDITAR CUENTA" : "NUEVA CUENTA"}
            </p>
            <h3 id="account-modal-title">
              {account ? account.name : "Añadir dónde está tu dinero"}
            </h3>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar modal"
          >
            <X />
          </button>
        </div>
        <form className="transaction-form account-form" onSubmit={submit}>
          <label>
            Nombre
            <input
              maxLength={50}
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ej. Ahorros"
              required
            />
          </label>
          <label>
            Tipo
            <span className="select-wrap">
              <select
                value={kind}
                onChange={(event) =>
                  setKind(event.target.value as Account["kind"])
                }
              >
                <option value="bank">Cuenta bancaria</option>
                <option value="cash">Efectivo</option>
                <option value="pocket">Bolsillo</option>
              </select>
              <ChevronDown />
            </span>
          </label>
          <label>
            Saldo base
            <MoneyInput
              allowNegative
              min={-MAX_COP_AMOUNT}
              value={opening}
              onValueChange={setOpening}
              required
            />
          </label>
          <label>
            Color
            <input
              className="color-input"
              type="color"
              value={color}
              onChange={(event) => setColor(event.target.value)}
            />
          </label>
          <button
            className="primary-button"
            disabled={busy || opening === null}
          >
            {busy ? "Guardando…" : account ? "Guardar cambios" : "Crear cuenta"}
          </button>
        </form>
      </section>
    </div>
  );
}

export default App;
