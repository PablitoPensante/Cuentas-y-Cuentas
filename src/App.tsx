import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  CarFront,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  FileCheck2,
  FileSpreadsheet,
  Gamepad2,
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
  ExcelMapping,
  ExcelModel,
  FinancialGoal,
  GoalEntry,
  NewTransaction,
  Transaction,
  TransactionKind,
  UserProfile,
} from "./types/finance";
import {
  addTransaction,
  addTransactions,
  addGoalEntry,
  createAccount,
  deactivateAccount,
  ensureStarterData,
  loadActiveExcelModel,
  loadFinanceData,
  loadProfile,
  saveExcelModel,
  updateAccount,
  updateFinancialGoal,
} from "./services/financeService";
import {
  inspectExcelModel,
  MODEL_FIELDS,
  validateExcelWorkbook,
} from "./lib/excel";
import type {
  ExcelImportRow,
  ExcelValidationResult,
  InspectedExcelModel,
} from "./lib/excel";

type Screen = "inicio" | "movimientos" | "cuentas" | "excel" | "ajustes";
type Theme = "light" | "dark";
const THEME_STORAGE_KEY = "mis-cuentas-theme";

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
  const [profile, setProfile] = useState<UserProfile | null>(null),
    [excelModel, setExcelModel] = useState<ExcelModel | null>(null);
  const [goals, setGoals] = useState<FinancialGoal[]>([]),
    [goalEntries, setGoalEntries] = useState<GoalEntry[]>([]);
  const [loading, setLoading] = useState(Boolean(supabase)),
    [showBalance, setShowBalance] = useState(true),
    [query, setQuery] = useState("");
  const [transactionModalOpen, setTransactionModalOpen] = useState(false),
    [accountModal, setAccountModal] = useState<Account | "new" | null>(null);
  const [goalEntryModal, setGoalEntryModal] = useState<FinancialGoal | null>(
      null,
    ),
    [goalEditModal, setGoalEditModal] = useState<FinancialGoal | null>(null);
  const authUserIdRef = useRef<string | null>(null);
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
  async function saveTransaction(input: NewTransaction) {
    if (demoMode)
      setTransactions((current) => [
        {
          ...input,
          id: crypto.randomUUID(),
          created_at: new Date().toISOString(),
        },
        ...current,
      ]);
    else {
      const created = await addTransaction(input);
      setTransactions((current) => [created, ...current]);
    }
    setTransactionModalOpen(false);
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
  async function storeExcelModel(
    input: Omit<ExcelModel, "id" | "is_active" | "created_at">,
  ) {
    const saved: ExcelModel = demoMode
      ? { ...input, id: crypto.randomUUID(), is_active: true }
      : await saveExcelModel(input);
    setExcelModel(saved);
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
        {screen === "inicio" && (
          <Dashboard
            totals={totals}
            showBalance={showBalance}
            onToggleBalance={() => setShowBalance(!showBalance)}
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            goals={goals}
            goalEntries={goalEntries}
            onAdd={() => setTransactionModalOpen(true)}
            onGoalEntry={setGoalEntryModal}
            onGoalEdit={setGoalEditModal}
            onSeeAll={() => setScreen("movimientos")}
          />
        )}
        {screen === "movimientos" && (
          <Movements
            transactions={filteredTransactions}
            categories={categories}
            query={query}
            onQuery={setQuery}
            onAdd={() => setTransactionModalOpen(true)}
          />
        )}
        {screen === "cuentas" && (
          <Accounts
            accounts={accounts}
            transactions={transactions}
            onAdd={() => setAccountModal("new")}
            onEdit={setAccountModal}
            onRemove={removeAccount}
          />
        )}
        {screen === "excel" && (
          <ExcelModule
            accounts={accounts}
            categories={categories}
            onImport={importExcelRows}
            isOwner={profile?.role === "owner"}
            model={excelModel}
            onSaveModel={storeExcelModel}
          />
        )}
        {screen === "ajustes" && (
          <SettingsScreen
            demoMode={demoMode}
            profile={profile}
            model={excelModel}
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
          onClick={() => setTransactionModalOpen(true)}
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
      {transactionModalOpen && (
        <TransactionModal
          accounts={accounts}
          categories={categories}
          onClose={() => setTransactionModalOpen(false)}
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
  goals,
  goalEntries,
  onAdd,
  onGoalEntry,
  onGoalEdit,
  onSeeAll,
}: {
  totals: { income: number; expense: number; balance: number };
  showBalance: boolean;
  onToggleBalance: () => void;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  goals: FinancialGoal[];
  goalEntries: GoalEntry[];
  onAdd: () => void;
  onGoalEntry: (goal: FinancialGoal) => void;
  onGoalEdit: (goal: FinancialGoal) => void;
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
      />
      <section className="card recent-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">ACTIVIDAD RECIENTE</p>
            <h3>Últimos movimientos</h3>
          </div>
          <button onClick={onSeeAll}>Ver todos</button>
        </div>
        <TransactionList transactions={recent} categories={categories} />
      </section>
    </div>
  );
}

function GoalsPanel({
  goals,
  entries,
  onEntry,
  onEdit,
}: {
  goals: FinancialGoal[];
  entries: GoalEntry[];
  onEntry: (goal: FinancialGoal) => void;
  onEdit: (goal: FinancialGoal) => void;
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
          const percentage = Math.min(100, (paid / goal.target_amount) * 100);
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
              <button className="goal-register" onClick={() => onEntry(goal)}>
                <Plus size={17} />{" "}
                {isInstallment ? "Registrar cuota" : "Registrar ahorro"}
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Movements({
  transactions,
  categories,
  query,
  onQuery,
  onAdd,
}: {
  transactions: Transaction[];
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
      <TransactionList transactions={transactions} categories={categories} />
    </section>
  );
}

function Accounts({
  accounts,
  transactions,
  onAdd,
  onEdit,
  onRemove,
}: {
  accounts: Account[];
  transactions: Transaction[];
  onAdd: () => void;
  onEdit: (account: Account) => void;
  onRemove: (account: Account) => Promise<void>;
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
}: {
  demoMode: boolean;
  profile: UserProfile | null;
  model: ExcelModel | null;
}) {
  return (
    <section className="card full-card settings-card">
      <p className="eyebrow">CONFIGURACIÓN</p>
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
          {profile?.role === "owner" ? "Propietario" : "Usuario independiente"}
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
  );
}

function ExcelModule({
  accounts,
  categories,
  onImport,
  isOwner,
  model,
  onSaveModel,
}: {
  accounts: Account[];
  categories: Category[];
  onImport: (rows: ExcelImportRow[]) => Promise<number>;
  isOwner: boolean;
  model: ExcelModel | null;
  onSaveModel: (
    input: Omit<ExcelModel, "id" | "is_active" | "created_at">,
  ) => Promise<void>;
}) {
  const importRef = useRef<HTMLInputElement>(null),
    modelRef = useRef<HTMLInputElement>(null);
  const [validation, setValidation] = useState<ExcelValidationResult | null>(
      null,
    ),
    [inspection, setInspection] = useState<InspectedExcelModel | null>(null),
    [mapping, setMapping] = useState<ExcelMapping | null>(null);
  const [error, setError] = useState(""),
    [result, setResult] = useState(""),
    [busy, setBusy] = useState(false);
  const [defaultAccountId, setDefaultAccountId] = useState(
    accounts[0]?.id || "",
  );
  async function chooseImport(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    setResult("");
    setValidation(null);
    try {
      setValidation(
        await validateExcelWorkbook(
          file,
          accounts,
          categories,
          defaultAccountId,
        ),
      );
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
  async function chooseModel(file?: File) {
    if (!file || !isOwner) return;
    setBusy(true);
    setError("");
    setResult("");
    setInspection(null);
    try {
      const found = await inspectExcelModel(file);
      setInspection(found);
      setMapping(found.suggestedMapping);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No pudimos leer la estructura.",
      );
    } finally {
      setBusy(false);
      if (modelRef.current) modelRef.current.value = "";
    }
  }
  async function confirmModel() {
    if (!inspection || !mapping) return;
    setBusy(true);
    setError("");
    try {
      await onSaveModel({
        name: inspection.fileName.replace(/\.xlsx$/i, ""),
        sheet_name: inspection.sheetName,
        header_row: inspection.headerRow,
        headers: inspection.headers,
        mapping,
      });
      setResult(
        "La referencia quedó guardada. El importador seguirá revisando automáticamente todas las hojas y sus columnas compatibles.",
      );
      setInspection(null);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No pudimos guardar el modelo.",
      );
    } finally {
      setBusy(false);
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
            Recorremos todas las hojas, encontramos sus columnas financieras y
            reunimos los movimientos compatibles sin alterar el archivo
            original.
          </p>
        </div>
        <div className="excel-hero-icon">
          <FileSpreadsheet />
        </div>
      </section>
      <div className="excel-control-grid">
        <section className="excel-action-card import-card">
          <span className="excel-card-icon">
            <Upload />
          </span>
          <div>
            <p className="eyebrow">IMPORTAR MOVIMIENTOS</p>
            <h4>Analizar todas las hojas</h4>
            <p>
              Reconoce tanto Fecha/Tipo/Monto como libros separados en Ingresos
              y Egresos.
            </p>
          </div>
          <label className="excel-account-choice">
            Cuenta si la hoja no la indica
            <select
              value={defaultAccountId}
              onChange={(event) => setDefaultAccountId(event.target.value)}
            >
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.name}
                </option>
              ))}
            </select>
          </label>
          <input
            ref={importRef}
            hidden
            type="file"
            accept=".xlsx"
            onChange={(event) => void chooseImport(event.target.files?.[0])}
          />
          <button
            disabled={busy || !defaultAccountId}
            onClick={() => importRef.current?.click()}
          >
            <Upload size={18} /> {busy ? "Revisando…" : "Seleccionar Excel"}
          </button>
        </section>
        <section className="excel-model-card">
          <div className="model-card-head">
            <div>
              <p className="eyebrow">REFERENCIA DEL PROPIETARIO</p>
              <h4>{model?.name || "Referencia opcional"}</h4>
            </div>
            <span className={`role-badge ${isOwner ? "owner" : ""}`}>
              <LockKeyhole size={14} />{" "}
              {isOwner ? "Solo tú lo cambias" : "Solo lectura"}
            </span>
          </div>
          {model && (
            <>
              <div className="model-meta">
                <span>
                  Hoja de referencia <b>{model.sheet_name}</b>
                </span>
                <span>
                  Encabezado <b>fila {model.header_row}</b>
                </span>
              </div>
              <div className="schema-columns">
                {model.headers.map((header) => (
                  <span key={header}>{header}</span>
                ))}
              </div>
            </>
          )}
          {isOwner ? (
            <>
              <input
                ref={modelRef}
                hidden
                type="file"
                accept=".xlsx"
                onChange={(event) => void chooseModel(event.target.files?.[0])}
              />
              <button
                className="secondary-model-button"
                disabled={busy}
                onClick={() => modelRef.current?.click()}
              >
                <FileCheck2 size={18} /> Cargar Excel como referencia
              </button>
            </>
          ) : (
            <p className="model-locked-copy">
              Puedes importar todas las hojas. Solo el propietario cambia la
              referencia visual de columnas.
            </p>
          )}
        </section>
      </div>
      {inspection && mapping && (
        <section className="model-editor">
          <div className="section-heading">
            <div>
              <p className="eyebrow">COLUMNAS DE REFERENCIA</p>
              <h3>{inspection.fileName}</h3>
            </div>
            <span className="schema-badge">
              <CheckCircle2 size={15} /> {inspection.headers.length} columnas
            </span>
          </div>
          <p>
            La mayor coincidencia está en <b>{inspection.sheetName}</b>, fila{" "}
            <b>{inspection.headerRow}</b>. Esta relación es orientativa; al
            importar se revisarán todas las hojas.
          </p>
          <div className="mapping-grid">
            {MODEL_FIELDS.map((field) => (
              <label key={field.key}>
                {field.label}
                {field.required && <i>*</i>}
                <select
                  value={mapping[field.key]}
                  onChange={(event) =>
                    setMapping({ ...mapping, [field.key]: event.target.value })
                  }
                >
                  <option value="">
                    {field.required ? "Seleccionar columna" : "Sin columna"}
                  </option>
                  {inspection.headers.map((header) => (
                    <option key={header} value={header}>
                      {header}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="model-editor-actions">
            <button
              className="ghost-button"
              onClick={() => setInspection(null)}
            >
              Cancelar
            </button>
            <button
              className="confirm-import"
              disabled={busy}
              onClick={() => void confirmModel()}
            >
              <CheckCircle2 size={18} /> Guardar referencia
            </button>
          </div>
        </section>
      )}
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
}: {
  transactions: Transaction[];
  categories: Category[];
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
            <strong className={item.kind}>
              {item.kind === "income" ? "+" : "-"}
              {money.format(item.amount)}
            </strong>
          </div>
        );
      })}
    </div>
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
  onClose,
  onSave,
}: {
  accounts: Account[];
  categories: Category[];
  onClose: () => void;
  onSave: (input: NewTransaction) => Promise<void>;
}) {
  const [kind, setKind] = useState<TransactionKind>("expense"),
    [accountId, setAccountId] = useState(accounts[0]?.id || ""),
    [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState(""),
    [description, setDescription] = useState(""),
    [date, setDate] = useState(todayIso),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false);
  useModalBehavior(onClose);
  const visibleCategories = categories.filter((item) => item.kind === kind);
  function chooseKind(value: TransactionKind) {
    setKind(value);
    setCategoryId("");
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await onSave({
        kind,
        account_id: accountId,
        category_id: categoryId || null,
        amount: Number(amount),
        description: description.trim(),
        note: note.trim() || null,
        occurred_on: date,
        source_import_id: null,
      });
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
            <p className="eyebrow">NUEVO REGISTRO</p>
            <h3 id="transaction-modal-title">Registrar movimiento</h3>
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
            <input
              type="number"
              min="1"
              step="1"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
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
          <button className="primary-button" disabled={busy || !accountId}>
            {busy ? "Guardando…" : "Guardar movimiento"}
          </button>
        </form>
      </section>
    </div>
  );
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
  const [amount, setAmount] = useState(String(goal.planned_amount || "")),
    [date, setDate] = useState(todayIso),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false);
  useModalBehavior(onClose);
  const isInstallment = goal.kind === "installment";
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await onSave({
        goal_id: goal.id,
        amount: Number(amount),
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
            <input
              type="number"
              min="1"
              step="1"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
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
            disabled={busy || Number(amount) <= 0}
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
    [target, setTarget] = useState(String(goal.target_amount)),
    [planned, setPlanned] = useState(String(goal.planned_amount)),
    [color, setColor] = useState(goal.color),
    [busy, setBusy] = useState(false);
  useModalBehavior(onClose);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await onSave(goal, {
        name: name.trim(),
        target_amount: Number(target),
        planned_amount: Number(planned),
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
            <input
              type="number"
              min="1"
              step="1"
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              required
            />
          </label>
          <label>
            {goal.kind === "installment"
              ? "Valor normal de cada cuota"
              : "Ahorro sugerido por aporte"}
            <input
              type="number"
              min="0"
              step="1"
              value={planned}
              onChange={(event) => setPlanned(event.target.value)}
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
            disabled={busy || Number(target) <= 0}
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
    [opening, setOpening] = useState(String(account?.opening_balance ?? 0)),
    [color, setColor] = useState(account?.color || "#3ce28b"),
    [busy, setBusy] = useState(false);
  useModalBehavior(onClose);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await onSave(
        { name: name.trim(), kind, opening_balance: Number(opening), color },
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
            <input
              type="number"
              step="1"
              value={opening}
              onChange={(event) => setOpening(event.target.value)}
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
          <button className="primary-button" disabled={busy}>
            {busy ? "Guardando…" : account ? "Guardar cambios" : "Crear cuenta"}
          </button>
        </form>
      </section>
    </div>
  );
}

export default App;
