import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  BarChart3,
  Bell,
  CarFront,
  CheckCircle2,
  ChartPie,
  ChevronDown,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Fingerprint,
  Gamepad2,
  GripVertical,
  History,
  HandCoins,
  Image,
  Landmark,
  LockKeyhole,
  LogOut,
  Menu,
  PawPrint,
  Pencil,
  Plus,
  Search,
  Settings,
  Moon,
  Sun,
  Sparkles,
  Trash2,
  Download,
  Upload,
  UsersRound,
  WalletCards,
  X,
} from "lucide-react";
import "./App.css";
import { supabase, supabaseConfigured } from "./lib/supabase";
import { demoAccounts, demoCategories, demoTransactions } from "./data/demo";
import type {
  Account,
  ArchivedAccount,
  Category,
  ExcelModel,
  FinancialGoal,
  FinancialContact,
  GoalKind,
  GoalEntry,
  ManagedProfile,
  NewTransaction,
  Transaction,
  TransactionReceipt,
  TransactionKind,
  UserProfile,
  SharedExpense,
  SharedExpenseGroup,
  SharedExpensePayment,
  SharedExpenseSplit,
  SharedGroupMember,
  SharedSettlement,
  SharedSplitMethod,
} from "./types/finance";
import {
  addSharedExpensePayment,
  addSharedGroupMember,
  addSharedSettlement,
  addTransaction,
  addTransactions,
  addGoalEntry,
  createFinancialContact,
  createFinancialPlan,
  createManagedProfile,
  createSharedExpense,
  createSharedExpenseGroup,
  createAccount,
  createCategory,
  createSignedReceiptUrl,
  deactivateAccount,
  listArchivedAccounts,
  restoreAccount,
  deleteTransaction,
  deleteManagedProfile,
  deleteSharedExpense,
  deleteSharedExpenseGroup,
  ensureStarterData,
  loadActiveExcelModel,
  loadFinanceData,
  loadProfile,
  updateOwnProfile,
  requestEmailChange,
  reorderAccounts,
  changeOwnPassword,
  loadSharedExpenseLedger,
  listFinancialContacts,
  listManagedProfiles,
  listSharedExpenseGroups,
  listTransactionReceipts,
  moveSavingsFunds,
  saveExcelModel,
  uploadTransactionReceipt,
  updateAccount,
  updateCategory,
  updateSharedExpensePayment,
  updateTransaction,
  updateFinancialPlan,
  upsertSharedExpenseSplits,
  transferBetweenAccounts,
} from "./services/financeService";
import {
  DEFAULT_EXCEL_MODEL,
  exportTransactionsWithModel,
  inspectExcelModel,
  validateExcelWorkbook,
} from "./lib/excel";
import type { ExcelImportRow, ExcelValidationResult } from "./lib/excel";
import { MoneyInput } from "./components/MoneyInput";
import { MAX_COP_AMOUNT } from "./lib/money";
import {
  useDailyReminder,
  type DailyReminderController,
} from "./hooks/useDailyReminder";
import { useFormDraft } from "./hooks/useFormDraft";
import { recognizeTransferReceipt } from "./lib/receiptRecognition";
import {
  deviceBiometricsSupported,
  hasDeviceBiometricCredential,
  registerDeviceBiometric,
  verifyDeviceBiometric,
} from "./lib/deviceBiometrics";
import type { ReceiptRecognitionProposal } from "./types/receiptRecognition";

type Screen =
  | "inicio"
  | "movimientos"
  | "analiticas"
  | "cuentas"
  | "compartidos"
  | "excel"
  | "ajustes";
type Theme = "light" | "dark";
type TransactionModalPreset = {
  accountId?: string;
  kind?: TransactionKind;
  action?: "add" | "withdraw";
  edit?: Transaction;
};
type NewFinancialGoalInput = Pick<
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
  >;
type SharedLedger = {
  members: SharedGroupMember[];
  expenses: SharedExpense[];
  splits: SharedExpenseSplit[];
  payments: SharedExpensePayment[];
  settlements: SharedSettlement[];
};
const THEME_STORAGE_KEY = "mis-cuentas-theme";
const EXPENSE_WIDGET_STORAGE_KEY = "mis-cuentas-expense-widget";
const MAX_RECEIPT_SIZE_BYTES = 5 * 1024 * 1024;
const RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp"];

function isMissingAuthSession(reason: unknown) {
  const value = reason as { name?: string; code?: string; message?: string } | null;
  return (
    value?.name === "AuthSessionMissingError" ||
    value?.code === "session_not_found" ||
    /auth session missing|session.*(?:missing|expired)|refresh token.*not found/i.test(
      value?.message || "",
    )
  );
}

function readableAppError(reason: unknown, fallback: string) {
  const value = reason as { code?: string; message?: string } | null;
  if (isMissingAuthSession(reason))
    return "Tu sesión venció. Inicia sesión nuevamente para continuar.";
  if (value?.code === "PGRST205")
    return "La base de datos de Supabase todavía no tiene las tablas del sistema. Debemos aplicar el esquema antes de guardar información.";
  if (value?.code === "42501" || /row-level security|permission denied/i.test(value?.message || ""))
    return "Tu sesión no tiene permiso para realizar esta operación. Revisa las políticas de seguridad de Supabase.";
  if (value?.code === "23505")
    return "Ya existe un registro con ese nombre en tu perfil.";
  if (value?.code === "PGRST202" || value?.code === "42703")
    return "Falta aplicar las últimas migraciones de Supabase (npm run db:migrate).";
  if (/fetch|network|connection/i.test(value?.message || ""))
    return "No pudimos comunicarnos con Supabase. Revisa la conexión e inténtalo de nuevo.";
  return value?.message || fallback;
}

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
const demoModel: ExcelModel = DEFAULT_EXCEL_MODEL;
const demoGoals: FinancialGoal[] = [];

function Login({
  onDemo,
  theme,
  onToggleTheme,
}: {
  onDemo: () => void;
  theme: Theme;
  onToggleTheme: () => void;
}) {
  const [email, setEmail] = useState(() => localStorage.getItem("cuentas:last-email") || ""),
    [password, setPassword] = useState(""),
    [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const passkeySupported =
    typeof window !== "undefined" && "PublicKeyCredential" in window;
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setMessage("");
    sessionStorage.setItem("cuentas:just-authenticated", "1");
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) {
      sessionStorage.removeItem("cuentas:just-authenticated");
      setMessage("No pudimos iniciar sesión. Revisa el correo y la contraseña.");
    } else {
      persistLastActivity(Date.now());
      localStorage.setItem("cuentas:last-email", email.trim().toLowerCase());
    }
  }
  async function signInWithPasskey() {
    if (!supabase) return;
    setBusy(true);
    setMessage("");
    sessionStorage.setItem("cuentas:just-authenticated", "1");
    const { error } = await supabase.auth.signInWithPasskey();
    setBusy(false);
    if (error) {
      sessionStorage.removeItem("cuentas:just-authenticated");
      setMessage(
        error.code === "passkey_disabled"
          ? "El acceso con huella aún no está habilitado en Supabase."
          : "No pudimos validar la huella o clave del dispositivo.",
      );
    } else {
      persistLastActivity(Date.now());
    }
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
            Cada usuario tiene su propio espacio. Los perfiles nuevos son
            creados únicamente por el propietario.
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
          {supabaseConfigured && passkeySupported && (
            <button
              type="button"
              className="passkey-login-button"
              onClick={() => void signInWithPasskey()}
              disabled={busy}
            >
              <Fingerprint size={19} /> Ingresar con huella o clave del dispositivo
            </button>
          )}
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

const INACTIVITY_LOCK_MS = 5 * 60 * 1000;
const INACTIVITY_CHECK_INTERVAL_MS = 15_000;
const ACTIVITY_THROTTLE_MS = 1_000;
// sessionStorage: survives a reload (Ctrl + R) but not closing the tab.
const LAST_ACTIVITY_KEY = "cuentas:last-activity";
const ACTIVITY_PERSIST_INTERVAL_MS = 10_000;

function persistLastActivity(time: number) {
  try {
    sessionStorage.setItem(LAST_ACTIVITY_KEY, String(time));
  } catch {
    // Storage unavailable (private mode, quota): the app just locks on reload.
  }
}

function readPersistedLastActivity(): number | null {
  try {
    const raw = sessionStorage.getItem(LAST_ACTIVITY_KEY);
    if (!raw) return null;
    const value = Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function clearPersistedLastActivity() {
  try {
    sessionStorage.removeItem(LAST_ACTIVITY_KEY);
  } catch {
    // Nothing to clear if storage is unavailable.
  }
}
const ACTIVITY_EVENTS = [
  "pointerdown",
  "pointermove",
  "keydown",
  "wheel",
  "touchstart",
  "scroll",
] as const;

function AppLock({ userId, email, onUnlock }: { userId: string; email: string; onUnlock: () => void }) {
  const autoPromptedRef = useRef(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function unlockWithPassword(event: React.FormEvent) {
    event.preventDefault();
    if (!supabase || !email) return;
    setBusy(true); setError("");
    const { error: authError } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (authError) setError("La contraseña no coincide."); else onUnlock();
  }
  const unlockWithPasskey = useCallback(async () => {
    setBusy(true); setError("");
    try {
      if (hasDeviceBiometricCredential(userId)) {
        if (await verifyDeviceBiometric(userId)) onUnlock();
        return;
      }
      if (!supabase) return;
      const { error: authError } = await supabase.auth.signInWithPasskey();
      if (authError) throw authError;
      onUnlock();
    } catch {
      setError("No pudimos validar la huella, PIN o clave del dispositivo.");
    } finally {
      setBusy(false);
    }
  }, [onUnlock, userId]);
  useEffect(() => {
    if (!supabase || autoPromptedRef.current || !("PublicKeyCredential" in window)) return;
    autoPromptedRef.current = true;
    const timer = window.setTimeout(() => {
      setBusy(true);
      setError("");
      void unlockWithPasskey();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [unlockWithPasskey]);
  return <div className="app-lock" role="dialog" aria-modal="true" aria-labelledby="app-lock-title"><section className="app-lock-card">
    <Fingerprint size={34} />
    <p className="eyebrow">ACCESO RÁPIDO</p><h2 id="app-lock-title">Confirma que eres tú</h2>
    <p className="muted">{email}. Tus datos siguen cargados y ningún borrador se pierde.</p>
    <button className="primary-button" type="button" onClick={() => void unlockWithPasskey()} disabled={busy}><Fingerprint size={18} /> {busy ? "Esperando al dispositivo…" : "Huella, rostro o PIN"}</button>
    <form onSubmit={unlockWithPassword}><label>O usa tu contraseña<input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required /></label><button className="secondary-button" disabled={busy || !password}>Desbloquear</button></form>
    {error && <p className="form-error" role="alert">{error}</p>}
  </section></div>;
}

function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme);
  const [authenticated, setAuthenticated] = useState(false),
    [authUserId, setAuthUserId] = useState<string | null>(null),
    [authEmail, setAuthEmail] = useState<string | null>(null),
    [demoMode, setDemoMode] = useState(false),
    [appLocked, setAppLocked] = useState(false),
    [screen, setScreen] = useState<Screen>("inicio");
  const [accounts, setAccounts] = useState<Account[]>([]),
    [categories, setCategories] = useState<Category[]>([]),
    [transactions, setTransactions] = useState<Transaction[]>([]);
  const [receipts, setReceipts] = useState<TransactionReceipt[]>([]),
    [globalNotice, setGlobalNotice] = useState("");
  const [profile, setProfile] = useState<UserProfile | null>(null),
    [excelModel, setExcelModel] = useState<ExcelModel | null>(null);
  const [goals, setGoals] = useState<FinancialGoal[]>([]),
    [goalEntries, setGoalEntries] = useState<GoalEntry[]>([]),
    [contacts, setContacts] = useState<FinancialContact[]>([]);
  const [sharedGroups, setSharedGroups] = useState<SharedExpenseGroup[]>([]),
    [selectedSharedGroupId, setSelectedSharedGroupId] = useState(""),
    [sharedLedger, setSharedLedger] = useState<SharedLedger | null>(null),
    [sharedLoading, setSharedLoading] = useState(false);
  const [loading, setLoading] = useState(Boolean(supabase)),
    [showBalance, setShowBalance] = useState(true),
    [query, setQuery] = useState(""),
    [profileMenuOpen, setProfileMenuOpen] = useState(false),
    [profileModalOpen, setProfileModalOpen] = useState(false),
    [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [transactionModal, setTransactionModal] =
      useState<TransactionModalPreset | null>(null),
    [sharedReceiptFile, setSharedReceiptFile] = useState<File | null>(null),
    [accountModal, setAccountModal] = useState<Account | "new" | null>(null),
    [archivedAccounts, setArchivedAccounts] = useState<ArchivedAccount[]>([]),
    [archivedAccountsOpen, setArchivedAccountsOpen] = useState(false),
    [capitalTransferModal, setCapitalTransferModal] = useState<Account | "general" | null>(null);
  const [goalEntryModal, setGoalEntryModal] = useState<FinancialGoal | null>(
      null,
    ),
    [goalEditModal, setGoalEditModal] = useState<FinancialGoal | null>(null),
    [savingsWithdrawModal, setSavingsWithdrawModal] =
      useState<FinancialGoal | null>(null),
    [goalHistoryModal, setGoalHistoryModal] =
      useState<FinancialGoal | null>(null),
    [goalCreateModalOpen, setGoalCreateModalOpen] = useState(false),
    [sharedGroupModalOpen, setSharedGroupModalOpen] = useState(false),
    [sharedExpenseModalOpen, setSharedExpenseModalOpen] = useState(false),
    [sharedPaymentModalOpen, setSharedPaymentModalOpen] = useState(false),
    [sharedPaymentEditing, setSharedPaymentEditing] = useState<SharedExpensePayment | null>(null),
    [sharedSettlementModalOpen, setSharedSettlementModalOpen] = useState(false);
  const dailyReminder = useDailyReminder(profile?.id ?? null);
  const authUserIdRef = useRef<string | null>(null);
  const receiptLoadRequestRef = useRef(0);
  const profileMenuRef = useRef<HTMLDivElement>(null);
  const hiddenAtRef = useRef(0);
  // Set to Date.now() when the inactivity effect starts and on every unlock.
  const lastActivityRef = useRef(0);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme = theme;
    localStorage.setItem(THEME_STORAGE_KEY, theme);
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", theme === "dark" ? "#0d131c" : "#ffffff");
  }, [theme]);
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    document.querySelector<HTMLElement>(".main-content")?.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [screen]);
  useEffect(() => {
    if (!authenticated && !demoMode) return;
    const params = new URLSearchParams(window.location.search);
    const id = params.get("shared_receipt");
    if (!id || !("caches" in window)) return;
    const key = new URL(`shared-receipts/${id}`, window.location.href).toString();
    void caches.open("cuentas-shared-receipts").then(async (cache) => {
      const response = await cache.match(key);
      if (!response) return;
      const blob = await response.blob();
      const name = decodeURIComponent(response.headers.get("x-file-name") || "comprobante.jpg");
      setSharedReceiptFile(new File([blob], name, { type: blob.type || "image/jpeg" }));
      setTransactionModal({});
      await cache.delete(key);
      params.delete("shared_receipt");
      history.replaceState(null, "", `${location.pathname}${params.size ? `?${params}` : ""}${location.hash}`);
    });
  }, [authenticated, demoMode]);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileMenuOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [mobileMenuOpen]);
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
      setContacts([]);
      setSharedGroups([]);
      setSharedLedger(null);
      setContacts([]);
      setSharedGroups([]);
      setSelectedSharedGroupId("");
      setSharedLedger(null);
      setProfile(null);
      setExcelModel(null);
      setArchivedAccounts([]);
      setArchivedAccountsOpen(false);
    }

    function applySession(userId: string | null, email: string | null = null) {
      if (!active) return;

      const userChanged = authUserIdRef.current !== userId;
      authUserIdRef.current = userId;
      setAuthenticated(Boolean(userId));
      setAuthEmail(email);

      if (!userId) {
        clearPersistedLastActivity();
        setAuthUserId(null);
        setGlobalNotice("");
        clearPrivateData();
        setLoading(false);
        return;
      }

      if (userChanged) {
        const justAuthenticated = sessionStorage.getItem("cuentas:just-authenticated") === "1";
        sessionStorage.removeItem("cuentas:just-authenticated");
        let shouldLock = false;
        if (!justAuthenticated) {
          // Restored session (reload, new tab, reopened browser): only skip the
          // lock when this tab had activity less than INACTIVITY_LOCK_MS ago.
          const lastActivity = readPersistedLastActivity();
          shouldLock =
            lastActivity === null || Date.now() - lastActivity >= INACTIVITY_LOCK_MS;
        }
        if (!shouldLock) {
          const now = Date.now();
          lastActivityRef.current = now;
          hiddenAtRef.current = document.hidden ? now : 0;
        }
        setAppLocked(shouldLock);
        clearPrivateData();
        setLoading(true);
        setAuthUserId(userId);
      }
    }

    const { data: listener } = authClient.auth.onAuthStateChange(
      (_event, session) => {
        receivedAuthEvent = true;
        applySession(session?.user.id ?? null, session?.user.email ?? null);
      },
    );

    const restoreTimeout = window.setTimeout(() => {
      if (!active || receivedAuthEvent) return;

      setLoading(false);
      void authClient.auth
        .getSession()
        .then(({ data, error }) => {
          if (error) throw error;
          applySession(
            data.session?.user.id ?? null,
            data.session?.user.email ?? null,
          );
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
    // While locked, the lock screen is already visible: nothing to evaluate.
    if (!authenticated || demoMode || appLocked) return;
    const startedAt = Date.now();
    lastActivityRef.current = startedAt;
    hiddenAtRef.current = document.hidden ? startedAt : 0;

    let lastPersistedAt = 0;
    const persistNow = () => {
      lastPersistedAt = Date.now();
      persistLastActivity(lastActivityRef.current);
    };
    const recordActivity = () => {
      const now = Date.now();
      if (now - lastActivityRef.current >= ACTIVITY_THROTTLE_MS)
        lastActivityRef.current = now;
      if (now - lastPersistedAt >= ACTIVITY_PERSIST_INTERVAL_MS) persistNow();
    };
    const persistWhenHidden = () => {
      if (document.hidden) persistNow();
    };
    const checkInactivity = () => {
      const now = Date.now();
      if (document.hidden) {
        if (!hiddenAtRef.current) hiddenAtRef.current = now;
        return;
      }
      const hiddenTooLong =
        hiddenAtRef.current > 0 && now - hiddenAtRef.current >= INACTIVITY_LOCK_MS;
      hiddenAtRef.current = 0;
      const idleTooLong = now - lastActivityRef.current >= INACTIVITY_LOCK_MS;
      if (hiddenTooLong || idleTooLong) setAppLocked(true);
    };

    const activityOptions: AddEventListenerOptions = { passive: true, capture: true };
    for (const eventName of ACTIVITY_EVENTS)
      window.addEventListener(eventName, recordActivity, activityOptions);
    document.addEventListener("visibilitychange", persistWhenHidden);
    window.addEventListener("pagehide", persistNow);
    document.addEventListener("visibilitychange", checkInactivity);
    window.addEventListener("focus", checkInactivity);
    const interval = window.setInterval(checkInactivity, INACTIVITY_CHECK_INTERVAL_MS);

    return () => {
      for (const eventName of ACTIVITY_EVENTS)
        window.removeEventListener(eventName, recordActivity, activityOptions);
      document.removeEventListener("visibilitychange", persistWhenHidden);
      window.removeEventListener("pagehide", persistNow);
      document.removeEventListener("visibilitychange", checkInactivity);
      window.removeEventListener("focus", checkInactivity);
      window.clearInterval(interval);
    };
  }, [authenticated, demoMode, appLocked]);
  useEffect(() => {
    if (!profileMenuOpen) return;
    const closeProfileMenu = (event: PointerEvent) => {
      if (!profileMenuRef.current?.contains(event.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", closeProfileMenu);
    return () => document.removeEventListener("pointerdown", closeProfileMenu);
  }, [profileMenuOpen]);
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
        setExcelModel(model || DEFAULT_EXCEL_MODEL);
        // The removed-accounts history is secondary: never block the app on it.
        listArchivedAccounts()
          .then((archived) => {
            if (active && authUserIdRef.current === authUserId)
              setArchivedAccounts(archived);
          })
          .catch((reason: unknown) =>
            console.error("No se pudieron cargar las cuentas eliminadas", reason),
          );
      })
      .catch(async (error: unknown) => {
        console.error("No se pudieron cargar las cuentas", error);
        if (isMissingAuthSession(error)) {
          setGlobalNotice("");
          await supabase?.auth.signOut({ scope: "local" });
          return;
        }
        setGlobalNotice(
          readableAppError(
            error,
            "No pudimos preparar tu información financiera.",
          ),
        );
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
    Promise.all([listFinancialContacts(), listSharedExpenseGroups()])
      .then(([nextContacts, groups]) => {
        if (!active) return;
        setContacts(nextContacts);
        setSharedGroups(groups);
        setSelectedSharedGroupId((current) => current || groups[0]?.id || "");
      })
      .catch((error: unknown) => {
        console.error("La fase de planes compartidos aún no está disponible", error);
      });
    return () => {
      active = false;
    };
  }, [authUserId, demoMode]);
  useEffect(() => {
    if (!selectedSharedGroupId || demoMode) return;
    let active = true;
    loadSharedExpenseLedger(selectedSharedGroupId)
      .then((ledger) => {
        if (active) setSharedLedger(ledger);
      })
      .catch((error: unknown) => {
        console.error("No se pudo cargar el grupo compartido", error);
      })
      .finally(() => {
        if (active) setSharedLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedSharedGroupId, demoMode]);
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
    const currentMonth = todayIso.slice(0, 7);
    const realTransactions = transactions.filter((item) => !item.is_transfer);
    const income = realTransactions
      .filter((item) => item.kind === "income" && item.occurred_on.startsWith(currentMonth))
      .reduce((sum, item) => sum + item.amount, 0);
    const expense = realTransactions
      .filter((item) => item.kind === "expense" && item.occurred_on.startsWith(currentMonth))
      .reduce((sum, item) => sum + item.amount, 0);
    const historicalNet = realTransactions.reduce(
      (sum, item) => sum + (item.kind === "income" ? item.amount : -item.amount),
      0,
    );
    return {
      income,
      expense,
      balance:
        accounts.reduce((sum, item) => sum + item.opening_balance, 0) +
        historicalNet,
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
    const editing = transactionModal?.edit;
    if (editing) {
      if (editing.is_transfer)
        throw new Error("Los traslados internos no se editan por separado");
      if (demoMode) {
        setTransactions((current) =>
          current.map((item) =>
            item.id === editing.id ? { ...item, ...input } : item,
          ),
        );
      } else {
        const updated = await updateTransaction(editing.id, input);
        setTransactions((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        );
      }
      setTransactionModal(null);
      return;
    }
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
  async function removeTransaction(transaction: Transaction) {
    let removedIds: string[];
    if (demoMode) {
      removedIds = transaction.transfer_group_id
        ? transactions
            .filter((item) => item.transfer_group_id === transaction.transfer_group_id)
            .map((item) => item.id)
        : [transaction.id];
    } else {
      removedIds = await deleteTransaction(transaction);
    }
    const removed = new Set(removedIds);
    setTransactions((current) => current.filter((item) => !removed.has(item.id)));
    setReceipts((current) => current.filter((item) => !removed.has(item.transaction_id)));
  }
  async function saveCapitalTransfer(input: {
    from_account_id: string;
    to_account_id: string;
    amount: number;
    occurred_on: string;
    note: string | null;
  }) {
    if (demoMode) {
      const groupId = crypto.randomUUID();
      const from = accounts.find((item) => item.id === input.from_account_id);
      const to = accounts.find((item) => item.id === input.to_account_id);
      const now = new Date().toISOString();
      setTransactions((current) => [
        {
          id: crypto.randomUUID(),
          account_id: input.from_account_id,
          category_id: null,
          kind: "expense",
          amount: input.amount,
          description: `Traslado a ${to?.name || "otra cuenta"}`,
          note: input.note,
          occurred_on: input.occurred_on,
          created_at: now,
          is_transfer: true,
          transfer_group_id: groupId,
        },
        {
          id: crypto.randomUUID(),
          account_id: input.to_account_id,
          category_id: null,
          kind: "income",
          amount: input.amount,
          description: `Traslado desde ${from?.name || "Capital"}`,
          note: input.note,
          occurred_on: input.occurred_on,
          created_at: now,
          is_transfer: true,
          transfer_group_id: groupId,
        },
        ...current,
      ]);
    } else {
      const created = await transferBetweenAccounts(input);
      setTransactions((current) => [...created, ...current]);
    }
    setCapitalTransferModal(null);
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
  async function saveExpenseCategory(input: { id?: string; name: string; color: string }) {
    if (demoMode) {
      const saved: Category = input.id
        ? {
            ...(categories.find((item) => item.id === input.id) as Category),
            name: input.name.trim(),
            color: input.color,
          }
        : {
            id: crypto.randomUUID(),
            name: input.name.trim(),
            kind: "expense",
            color: input.color,
            icon: "expense",
          };
      setCategories((current) =>
        input.id
          ? current.map((item) => (item.id === saved.id ? saved : item))
          : [...current, saved].sort((a, b) => a.name.localeCompare(b.name, "es")),
      );
      return;
    }
    const saved = input.id
      ? await updateCategory(input.id, { name: input.name, color: input.color })
      : await createCategory({
          name: input.name,
          color: input.color,
          kind: "expense",
          icon: "expense",
        });
    setCategories((current) =>
      input.id
        ? current.map((item) => (item.id === saved.id ? saved : item))
        : [...current, saved].sort((a, b) => a.name.localeCompare(b.name, "es")),
    );
  }
  async function saveImportedExcelModel(input: {
    name: string;
    sheet_name: string;
    header_row: number;
    headers: string[];
    mapping: ExcelModel["mapping"];
  }) {
    const saved = demoMode
      ? {
          ...input,
          id: crypto.randomUUID(),
          is_active: true,
          created_at: new Date().toISOString(),
        }
      : await saveExcelModel(input);
    setExcelModel(saved);
    return saved;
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
            sort_order: current.length,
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
    if (!demoMode) await deactivateAccount(account.id);
    setAccounts((current) =>
      current.filter((item) => item.id !== account.id),
    );
    // Same timestamp the DB trigger stores (close enough for display).
    setArchivedAccounts((current) => [
      { ...account, is_active: false, deactivated_at: new Date().toISOString() },
      ...current.filter((item) => item.id !== account.id),
    ]);
  }
  async function restoreArchivedAccount(account: ArchivedAccount) {
    let restored: Account;
    if (demoMode) {
      const { deactivated_at: _removedAt, ...rest } = account;
      restored = {
        ...rest,
        is_active: true,
        sort_order:
          accounts.reduce((max, item) => Math.max(max, item.sort_order), -1) + 1,
      };
    } else {
      restored = await restoreAccount(account.id);
    }
    // Back into `accounts` (at the end) before any reorder can run.
    setAccounts((current) => [
      ...current.filter((item) => item.id !== restored.id),
      restored,
    ]);
    const remaining = archivedAccounts.filter((item) => item.id !== account.id);
    setArchivedAccounts((current) => current.filter((item) => item.id !== account.id));
    if (!remaining.length) setArchivedAccountsOpen(false);
  }
  async function saveAccountOrder(accountIds: string[]) {
    if (accountIds.length !== accounts.length || new Set(accountIds).size !== accounts.length) return;
    const previous = accounts;
    const reordered = accountIds.map((id) => accounts.find((item) => item.id === id)).filter((item): item is Account => Boolean(item));
    const normalized = reordered.map((item, index) => ({ ...item, sort_order: index }));
    setAccounts(normalized);
    if (demoMode) return;
    try {
      await reorderAccounts(normalized.map((item) => item.id));
    } catch (reason) {
      setAccounts(previous);
      setGlobalNotice(readableAppError(reason, "No pudimos guardar el orden de las cuentas."));
    }
  }
  async function saveGoalEntry(
    input: Pick<GoalEntry, "goal_id" | "amount" | "occurred_on" | "note">,
    accountId?: string,
  ) {
    const goal = goals.find((item) => item.id === input.goal_id);
    if (goal?.kind === "savings") {
      if (!accountId) throw new Error("Selecciona la cuenta desde donde saldrá el dinero");
      if (demoMode) throw new Error("Los traslados de ahorro requieren Supabase");
      await moveSavingsFunds({
        ...input,
        other_account_id: accountId,
        direction: "deposit",
      });
      const finance = await loadFinanceData();
      setAccounts(finance.accounts);
      setTransactions(finance.transactions);
      setGoalEntries(finance.goalEntries);
      setGoalEntryModal(null);
      return;
    }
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
  async function withdrawSavings(input: {
    goal_id: string;
    account_id: string;
    amount: number;
    occurred_on: string;
    note: string | null;
  }) {
    if (demoMode) throw new Error("Los traslados de ahorro requieren Supabase");
    await moveSavingsFunds({
      goal_id: input.goal_id,
      other_account_id: input.account_id,
      amount: input.amount,
      direction: "withdraw",
      occurred_on: input.occurred_on,
      note: input.note,
    });
    const finance = await loadFinanceData();
    setAccounts(finance.accounts);
    setTransactions(finance.transactions);
    setGoalEntries(finance.goalEntries);
    setSavingsWithdrawModal(null);
  }
  async function saveGoalConfig(
    goal: FinancialGoal,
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
        | "color"
      >
    >,
  ) {
    const saved = demoMode
      ? { ...goal, ...input }
      : await updateFinancialPlan(goal.id, input);
    setGoals((current) =>
      current.map((item) => (item.id === goal.id ? saved : item)),
    );
    setGoalEditModal(null);
  }
  async function saveNewGoal(input: NewFinancialGoalInput) {
    const created = demoMode
      ? {
          ...input,
          id: crypto.randomUUID(),
          is_active: true,
        }
      : await createFinancialPlan(input);
    setGoals((current) => [...current, created]);
    if (!demoMode && created.kind === "savings") {
      const finance = await loadFinanceData();
      setAccounts(finance.accounts);
      setTransactions(finance.transactions);
      setGoals(finance.goals);
      setGoalEntries(finance.goalEntries);
    }
    setGoalCreateModalOpen(false);
  }
  async function saveContact(input: { name: string; email?: string | null }) {
    const created = demoMode
      ? {
          id: crypto.randomUUID(),
          linked_profile_id: null,
          name: input.name.trim(),
          email: input.email?.trim() || null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
      : await createFinancialContact(input);
    setContacts((current) => [...current, created]);
    return created;
  }
  async function refreshSharedLedger(groupId = selectedSharedGroupId) {
    if (!groupId || demoMode) return;
    setSharedLedger(await loadSharedExpenseLedger(groupId));
  }
  async function saveSharedGroup(input: {
    name: string;
    description: string | null;
    contactIds: string[];
    guestNames: string[];
  }) {
    const group = demoMode
      ? {
          id: crypto.randomUUID(),
          created_by: profile?.id || "demo-owner",
          name: input.name,
          description: input.description,
          currency: "COP",
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
      : await createSharedExpenseGroup(input);
    const admin: SharedGroupMember = {
      id: crypto.randomUUID(),
      group_id: group.id,
      profile_id: profile?.id || "demo-owner",
      contact_id: null,
      display_name: profile?.display_name || "Yo",
      role: "admin",
      status: "active",
      created_at: new Date().toISOString(),
    };
    const memberContacts = [
      ...input.contactIds
        .map((id) => contacts.find((item) => item.id === id))
        .filter((item): item is FinancialContact => Boolean(item)),
    ];
    for (const guestName of input.guestNames) {
      memberContacts.push(await saveContact({ name: guestName }));
    }
    const members = demoMode
      ? memberContacts.map<SharedGroupMember>((contact) => ({
          id: crypto.randomUUID(),
          group_id: group.id,
          profile_id: contact.linked_profile_id,
          contact_id: contact.id,
          display_name: contact.name,
          role: "member",
          status: contact.linked_profile_id ? "active" : "invited",
          created_at: new Date().toISOString(),
        }))
      : await Promise.all(
          memberContacts.map((contact) =>
            addSharedGroupMember({
              group_id: group.id,
              display_name: contact.name,
              profile_id: contact.linked_profile_id,
              contact_id: contact.id,
            }),
          ),
        );
    setSharedGroups((current) => [group, ...current]);
    setSelectedSharedGroupId(group.id);
    setSharedLedger({
      members: [admin, ...members],
      expenses: [],
      splits: [],
      payments: [],
      settlements: [],
    });
    if (!demoMode) await refreshSharedLedger(group.id);
    setSharedGroupModalOpen(false);
  }
  async function saveSharedExpense(input: {
    expense: Pick<
      SharedExpense,
      | "title"
      | "description"
      | "amount"
      | "occurred_on"
      | "split_method"
      | "metadata"
    >;
    allocations: Array<{ member_id: string; allocation_value: number }>;
    initialPayment: Pick<
      SharedExpensePayment,
      "member_id" | "amount" | "paid_on" | "note"
    > | null;
    paidFromAccountId: string | null;
  }) {
    if (!selectedSharedGroupId || !sharedLedger) return;
    let linkedTransaction: Transaction | null = null;
    if (input.initialPayment && input.paidFromAccountId) {
      linkedTransaction = demoMode
        ? { id: crypto.randomUUID(), account_id: input.paidFromAccountId, category_id: null, kind: "expense" as const, amount: input.expense.amount, description: `Gasto compartido · ${input.expense.title}`, note: input.expense.description, occurred_on: input.expense.occurred_on, is_transfer: false, transfer_group_id: null, created_at: new Date().toISOString() }
        : await addTransaction({ account_id: input.paidFromAccountId, category_id: null, kind: "expense", amount: input.expense.amount, description: `Gasto compartido · ${input.expense.title}`, note: input.expense.description, occurred_on: input.expense.occurred_on });
    }
    const expenseInput = { ...input.expense, metadata: { ...input.expense.metadata, transaction_id: linkedTransaction?.id || null, paid_from_account_id: input.paidFromAccountId } };
    const expense = demoMode
      ? {
          ...expenseInput,
          id: crypto.randomUUID(),
          group_id: selectedSharedGroupId,
          created_by: profile?.id || "demo-owner",
          status: "open" as const,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }
      : await createSharedExpense({
          ...expenseInput,
          group_id: selectedSharedGroupId,
        });
    let splits: SharedExpenseSplit[];
    let initialPayment: SharedExpensePayment | null = null;
    if (demoMode) {
      const values = input.allocations.map((item) => item.allocation_value);
      const totalValue = values.reduce((sum, value) => sum + value, 0) || 1;
      splits = input.allocations.map((item, index) => ({
        id: crypto.randomUUID(),
        expense_id: expense.id,
        member_id: item.member_id,
        allocation_value: item.allocation_value,
        amount_due:
          input.expense.split_method === "fixed"
            ? item.allocation_value
            : input.expense.split_method === "percentage"
              ? Math.round((expense.amount * item.allocation_value) / 100)
              : index === input.allocations.length - 1
                ? expense.amount -
                  input.allocations
                    .slice(0, -1)
                    .reduce(
                      (sum, value) =>
                        sum + Math.round((expense.amount * value.allocation_value) / totalValue),
                      0,
                    )
                : Math.round((expense.amount * item.allocation_value) / totalValue),
        calculated_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      }));
      if (input.initialPayment) {
        initialPayment = {
          ...input.initialPayment,
          expense_id: expense.id,
          id: crypto.randomUUID(),
          created_by: profile?.id || "demo-owner",
          created_at: new Date().toISOString(),
        };
      }
    } else {
      try {
        splits = await upsertSharedExpenseSplits(expense.id, input.allocations);
        if (input.initialPayment) {
          initialPayment = await addSharedExpensePayment({
            ...input.initialPayment,
            expense_id: expense.id,
          });
        }
      } catch (reason) {
        await deleteSharedExpense(expense.id).catch(() => undefined);
        if (linkedTransaction) await deleteTransaction(linkedTransaction).catch(() => undefined);
        throw reason;
      }
    }
    setSharedLedger((current) =>
      current
        ? {
            ...current,
            expenses: [expense, ...current.expenses],
            splits: [...current.splits, ...splits],
            payments: initialPayment
              ? [...current.payments, initialPayment]
              : current.payments,
          }
        : current,
    );
    if (linkedTransaction) setTransactions((current) => [linkedTransaction!, ...current]);
    setSharedExpenseModalOpen(false);
  }
  async function removeSharedGroup(groupId: string) {
    if (demoMode) {
      const remaining = sharedGroups.filter((group) => group.id !== groupId);
      setSharedGroups(remaining);
      setSelectedSharedGroupId(remaining[0]?.id || "");
      setSharedLedger(null);
      return;
    }
    await deleteSharedExpenseGroup(groupId);
    const remaining = sharedGroups.filter((group) => group.id !== groupId);
    setSharedGroups(remaining);
    setSelectedSharedGroupId(remaining[0]?.id || "");
    setSharedLedger(null);
  }
  async function removeSharedExpense(expenseId: string) {
    const linkedId = sharedLedger?.expenses.find((item) => item.id === expenseId)?.metadata?.transaction_id;
    const linkedTransaction = typeof linkedId === "string" ? transactions.find((item) => item.id === linkedId) : undefined;
    if (demoMode) {
      setSharedLedger((current) =>
        current
          ? {
              ...current,
              expenses: current.expenses.filter((item) => item.id !== expenseId),
              splits: current.splits.filter((item) => item.expense_id !== expenseId),
              payments: current.payments.filter((item) => item.expense_id !== expenseId),
              settlements: current.settlements.map((item) =>
                item.expense_id === expenseId ? { ...item, expense_id: null } : item,
              ),
            }
          : current,
      );
      return;
    }
    await deleteSharedExpense(expenseId);
    if (linkedTransaction) {
      await deleteTransaction(linkedTransaction);
      setTransactions((current) => current.filter((item) => item.id !== linkedTransaction.id));
    }
    if (selectedSharedGroupId) await refreshSharedLedger(selectedSharedGroupId);
  }
  async function saveSharedPayment(
    input: Pick<SharedExpensePayment, "expense_id" | "member_id" | "amount" | "paid_on" | "note">,
    existing?: SharedExpensePayment,
  ) {
    const payment = demoMode
      ? {
          ...input,
          id: existing?.id || crypto.randomUUID(),
          created_by: profile?.id || "demo-owner",
          created_at: existing?.created_at || new Date().toISOString(),
        }
      : existing
        ? await updateSharedExpensePayment(existing.id, input)
        : await addSharedExpensePayment(input);
    setSharedLedger((current) =>
      current ? { ...current, payments: existing ? current.payments.map((item) => item.id === payment.id ? payment : item) : [...current.payments, payment] } : current,
    );
    setSharedPaymentModalOpen(false);
    setSharedPaymentEditing(null);
  }
  async function saveSharedSettlement(
    input: Pick<
      SharedSettlement,
      "expense_id" | "from_member_id" | "to_member_id" | "amount" | "settled_on" | "note"
    >,
  ) {
    if (!selectedSharedGroupId) return;
    const settlement = demoMode
      ? {
          ...input,
          id: crypto.randomUUID(),
          group_id: selectedSharedGroupId,
          created_by: profile?.id || "demo-owner",
          created_at: new Date().toISOString(),
        }
      : await addSharedSettlement({ ...input, group_id: selectedSharedGroupId });
    setSharedLedger((current) =>
      current
        ? { ...current, settlements: [...current.settlements, settlement] }
        : current,
    );
    setSharedSettlementModalOpen(false);
  }
  async function signOut() {
    setProfileMenuOpen(false);
    if (demoMode) {
      setDemoMode(false);
      setAccounts([]);
      setCategories([]);
      setTransactions([]);
      setGoals([]);
      setGoalEntries([]);
      setProfile(null);
      setExcelModel(null);
      setArchivedAccounts([]);
      setArchivedAccountsOpen(false);
      return;
    }
    await supabase?.auth.signOut();
  }
  function enterDemo() {
    setAccounts(demoAccounts);
    setArchivedAccounts([]);
    setCategories(demoCategories);
    setTransactions(demoTransactions);
    setGoals(demoGoals);
    setGoalEntries([]);
    setContacts([]);
    setSharedGroups([]);
    setSharedLedger(null);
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
      ? `Hola, ${profile?.display_name || authEmail?.split("@")[0] || "bienvenido"}`
      : screen === "analiticas"
        ? "Analíticas"
      : screen[0].toUpperCase() + screen.slice(1);
  const activeProfileName =
    profile?.display_name || authEmail?.split("@")[0] || "Usuario";
  const activeProfileEmail = demoMode ? "Modo local de prueba" : authEmail || "Correo no disponible";
  const profileInitials = activeProfileName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "U";
  return (
    <div className="app-shell">
      {authenticated && appLocked && <AppLock userId={authUserId || profile?.id || "current-user"} email={authEmail || localStorage.getItem("cuentas:last-email") || ""} onUnlock={() => {
        const now = Date.now();
        lastActivityRef.current = now;
        hiddenAtRef.current = now;
        persistLastActivity(now);
        setAppLocked(false);
      }} />}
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
            active={screen === "analiticas"}
            onClick={() => setScreen("analiticas")}
            icon={<ChartPie />}
            label="Analíticas"
          />
          <NavButton
            active={screen === "cuentas"}
            onClick={() => setScreen("cuentas")}
            icon={<WalletCards />}
            label="Cuentas"
          />
          <NavButton
            active={screen === "compartidos"}
            onClick={() => setScreen("compartidos")}
            icon={<UsersRound />}
            label="Compartidos"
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
          <div className="profile-chip" ref={profileMenuRef}>
            <button
              type="button"
              className="profile-identity"
              onClick={() => setProfileMenuOpen((current) => !current)}
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              aria-label={`Perfil activo: ${activeProfileName}`}
              title={`${activeProfileName} · ${activeProfileEmail}`}
            >
              <span className="profile-initials">{profileInitials}</span>
            </button>
            <ThemeButton
              theme={theme}
              onToggle={() =>
                setTheme((current) =>
                  current === "dark" ? "light" : "dark",
                )
              }
            />
            {profileMenuOpen && (
              <div className="profile-menu" role="menu">
                <div className="profile-menu-heading">
                  <span className="profile-initials large">{profileInitials}</span>
                  <div>
                    <b>{activeProfileName}</b>
                    <small>{activeProfileEmail}</small>
                  </div>
                </div>
                {profile?.phone && (
                  <div className="profile-menu-meta">
                    <span>Teléfono</span>
                    <b>{profile.phone}</b>
                  </div>
                )}
                <div className="profile-menu-meta">
                  <span>Tipo de perfil</span>
                  <b>{profile?.role === "owner" ? "Propietario" : demoMode ? "Demostración" : "Usuario independiente"}</b>
                </div>
                {authUserId && (
                  <div className="profile-menu-meta">
                    <span>ID de sesión</span>
                    <code>{authUserId.slice(0, 8)}…</code>
                  </div>
                )}
                <button
                  type="button"
                  className="profile-menu-edit"
                  onClick={() => {
                    setProfileMenuOpen(false);
                    setProfileModalOpen(true);
                  }}
                >
                  <Pencil size={16} /> Editar información personal
                </button>
                <button type="button" className="profile-menu-signout" onClick={signOut}>
                  <LogOut size={17} /> Cerrar sesión de {activeProfileName}
                </button>
              </div>
            )}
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
            contacts={contacts}
            onAdd={() => setTransactionModal({})}
            onGoalEntry={setGoalEntryModal}
            onGoalEdit={setGoalEditModal}
            onSavingsWithdraw={setSavingsWithdrawModal}
            onGoalHistory={setGoalHistoryModal}
            onGoalCreate={() => setGoalCreateModalOpen(true)}
            onSeeAll={() => setScreen("movimientos")}
            onAddAccount={() => setAccountModal("new")}
            onImportExcel={() => setScreen("excel")}
            onEditTransaction={(transaction) => setTransactionModal({ edit: transaction })}
            onDeleteTransaction={removeTransaction}
          />
        )}
        {screen === "movimientos" && (
          <Movements
            transactions={filteredTransactions}
            allTransactions={transactions}
            receipts={receipts}
            categories={categories}
            accounts={accounts}
            query={query}
            onQuery={setQuery}
            onAdd={() => setTransactionModal({})}
            onEditTransaction={(transaction) => setTransactionModal({ edit: transaction })}
            onDeleteTransaction={removeTransaction}
          />
        )}
        {screen === "analiticas" && (
          <Analytics transactions={transactions} categories={categories} />
        )}
        {screen === "cuentas" && (
          <Accounts
            accounts={accounts}
            transactions={transactions}
            savingsAccountIds={new Set(goals.flatMap((goal) => goal.linked_account_id ? [goal.linked_account_id] : []))}
            onAdd={() => setAccountModal("new")}
            onEdit={setAccountModal}
            onRemove={removeAccount}
            onReorder={saveAccountOrder}
            onTransfer={setCapitalTransferModal}
            onGeneralTransfer={() => setCapitalTransferModal("general")}
            archivedCount={archivedAccounts.length}
            onOpenArchived={() => setArchivedAccountsOpen(true)}
            onTransaction={(account, kind) =>
              setTransactionModal({
                accountId: account.id,
                kind,
                action: kind === "income" ? "add" : "withdraw",
              })
            }
          />
        )}
        {screen === "compartidos" && (
          <SharedExpensesModule
            currentUserId={profile?.id || (demoMode ? "demo-owner" : "")}
            groups={sharedGroups}
            selectedGroupId={selectedSharedGroupId}
            ledger={sharedLedger}
            loading={sharedLoading}
            onSelectGroup={(id) => {
              setSharedLoading(true);
              setSelectedSharedGroupId(id);
            }}
            onNewGroup={() => setSharedGroupModalOpen(true)}
            onNewExpense={() => setSharedExpenseModalOpen(true)}
            onNewPayment={() => setSharedPaymentModalOpen(true)}
            onEditPayment={(payment) => { setSharedPaymentEditing(payment); setSharedPaymentModalOpen(true); }}
            onNewSettlement={() => setSharedSettlementModalOpen(true)}
            onDeleteGroup={removeSharedGroup}
            onDeleteExpense={removeSharedExpense}
          />
        )}
        {screen === "excel" && (
          <ExcelModule
            accounts={accounts}
            categories={categories}
            transactions={transactions}
            model={excelModel}
            canManageModel={demoMode || profile?.role === "owner"}
            onSaveModel={saveImportedExcelModel}
            onImport={importExcelRows}
          />
        )}
        {screen === "ajustes" && (
          <SettingsScreen
            demoMode={demoMode}
            profile={profile}
            model={excelModel}
            reminder={dailyReminder}
            categories={categories}
            onSaveCategory={saveExpenseCategory}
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
          <span>Añadir</span>
        </button>
        <NavButton
          active={screen === "cuentas"}
          onClick={() => setScreen("cuentas")}
          icon={<WalletCards />}
          label="Cuentas"
        />
        <NavButton
          active={mobileMenuOpen || ["compartidos", "excel", "ajustes"].includes(screen)}
          onClick={() => setMobileMenuOpen(true)}
          icon={<Menu />}
          label="Menú"
        />
      </nav>
      {mobileMenuOpen && (
        <div
          className="mobile-menu-backdrop"
          onPointerDown={(event) => {
            if (event.target === event.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <aside className="mobile-module-menu" aria-label="Menú de módulos">
            <div className="mobile-module-heading">
              <div>
                <p className="eyebrow">MÓDULOS</p>
                <h3>¿Qué quieres gestionar?</h3>
              </div>
              <button
                type="button"
                className="icon-button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
              >
                <X />
              </button>
            </div>
            <div className="mobile-menu-profile">
              <span>{profileInitials}</span>
              <div>
                <b>{activeProfileName}</b>
                <small>{activeProfileEmail}</small>
              </div>
            </div>
            <nav>
              <button onClick={() => { setScreen("compartidos"); setMobileMenuOpen(false); }}>
                <UsersRound />
                <span><b>Gastos compartidos</b><small>Grupos, divisiones y pagos</small></span>
              </button>
              <button onClick={() => { setScreen("analiticas"); setMobileMenuOpen(false); }}>
                <ChartPie />
                <span><b>Analíticas</b><small>Tendencias mensuales e histórico</small></span>
              </button>
              <button onClick={() => { setScreen("excel"); setMobileMenuOpen(false); }}>
                <FileSpreadsheet />
                <span><b>Excel</b><small>Importación y modelo de lectura</small></span>
              </button>
              <button onClick={() => { setScreen("ajustes"); setMobileMenuOpen(false); }}>
                <Settings />
                <span><b>Ajustes</b><small>Tema, notificaciones y estado</small></span>
              </button>
            </nav>
            <button type="button" className="mobile-menu-signout" onClick={signOut}>
              <LogOut size={18} /> Cerrar sesión
            </button>
          </aside>
        </div>
      )}
      {transactionModal && (
        <TransactionModal
          userId={profile?.id || "demo-owner"}
          accounts={accounts}
          categories={categories}
          transactions={transactions}
          initialAccountId={transactionModal.accountId}
          initialKind={transactionModal.kind}
          action={transactionModal.action}
          editing={transactionModal.edit}
          initialReceiptFile={sharedReceiptFile || undefined}
          onClose={() => setTransactionModal(null)}
          onSave={saveTransaction}
        />
      )}
      {profileModalOpen && (
        <ProfileModal
          demoMode={demoMode}
          email={demoMode ? "" : authEmail || ""}
          profile={profile}
          fallbackName={activeProfileName}
          onClose={() => setProfileModalOpen(false)}
          onProfileSaved={(next) => setProfile(next)}
        />
      )}
      {accountModal && (
        <AccountModal
          userId={profile?.id || "demo-owner"}
          account={accountModal === "new" ? undefined : accountModal}
          archivedAccounts={archivedAccounts}
          onClose={() => setAccountModal(null)}
          onSave={saveAccount}
          onRestoreArchived={async (archived) => {
            await restoreArchivedAccount(archived);
            setAccountModal(null);
          }}
        />
      )}
      {archivedAccountsOpen && archivedAccounts.length > 0 && (
        <ArchivedAccountsModal
          accounts={archivedAccounts}
          transactions={transactions}
          onRestore={restoreArchivedAccount}
          onClose={() => setArchivedAccountsOpen(false)}
        />
      )}
      {capitalTransferModal && (
        <CapitalTransferModal
          userId={profile?.id || "demo-owner"}
          fromAccount={capitalTransferModal === "general" ? undefined : capitalTransferModal}
          accounts={accounts}
          transactions={transactions}
          onClose={() => setCapitalTransferModal(null)}
          onSave={saveCapitalTransfer}
        />
      )}
      {goalEntryModal && (
        <GoalEntryModal
          userId={profile?.id || "demo-owner"}
          goal={goalEntryModal}
          accounts={accounts}
          transactions={transactions}
          savingsAccountIds={new Set(goals.flatMap((goal) => goal.linked_account_id ? [goal.linked_account_id] : []))}
          onClose={() => setGoalEntryModal(null)}
          onSave={saveGoalEntry}
        />
      )}
      {goalEditModal && (
        <GoalEditModal
          userId={profile?.id || "demo-owner"}
          goal={goalEditModal}
          contacts={contacts}
          onClose={() => setGoalEditModal(null)}
          onSave={saveGoalConfig}
        />
      )}
      {savingsWithdrawModal && (
        <SavingsWithdrawModal
          userId={profile?.id || "demo-owner"}
          goal={savingsWithdrawModal}
          accounts={accounts}
          transactions={transactions}
          savingsAccountIds={new Set(goals.flatMap((goal) => goal.linked_account_id ? [goal.linked_account_id] : []))}
          onClose={() => setSavingsWithdrawModal(null)}
          onSave={withdrawSavings}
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
      {goalCreateModalOpen && (
        <GoalCreateModal
          userId={profile?.id || "demo-owner"}
          onClose={() => setGoalCreateModalOpen(false)}
          onSave={saveNewGoal}
          contacts={contacts}
          onCreateContact={saveContact}
        />
      )}
      {sharedGroupModalOpen && (
        <SharedGroupModal
          userId={profile?.id || "demo-owner"}
          contacts={contacts}
          onClose={() => setSharedGroupModalOpen(false)}
          onSave={saveSharedGroup}
        />
      )}
      {sharedExpenseModalOpen && sharedLedger && (
        <SharedExpenseModal
          userId={profile?.id || "demo-owner"}
          members={sharedLedger.members}
          accounts={accounts}
          transactions={transactions}
          onClose={() => setSharedExpenseModalOpen(false)}
          onSave={saveSharedExpense}
        />
      )}
      {sharedPaymentModalOpen && sharedLedger && (
        <SharedPaymentModal
          userId={profile?.id || "demo-owner"}
          ledger={sharedLedger}
          editing={sharedPaymentEditing || undefined}
          onClose={() => { setSharedPaymentModalOpen(false); setSharedPaymentEditing(null); }}
          onSave={saveSharedPayment}
        />
      )}
      {sharedSettlementModalOpen && sharedLedger && (
        <SharedSettlementModal
          userId={profile?.id || "demo-owner"}
          members={sharedLedger.members}
          onClose={() => setSharedSettlementModalOpen(false)}
          onSave={saveSharedSettlement}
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
/** Capital is the system bridge account for imported money not yet assigned to a real account. */
function isCapitalAccount(account: Pick<Account, "name">) {
  return account.name.trim().toLocaleLowerCase("es") === "capital";
}

/** An untouched Capital (balance 0, no movements) is hidden from the home screen. */
function isUnusedCapitalAccount(account: Account, transactions: Transaction[]) {
  return (
    isCapitalAccount(account) &&
    accountBalance(account, transactions) === 0 &&
    !transactions.some((item) => item.account_id === account.id)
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
  contacts,
  onAdd,
  onGoalEntry,
  onGoalEdit,
  onSavingsWithdraw,
  onGoalHistory,
  onGoalCreate,
  onSeeAll,
  onAddAccount,
  onImportExcel,
  onEditTransaction,
  onDeleteTransaction,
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
  contacts: FinancialContact[];
  onAdd: () => void;
  onGoalEntry: (goal: FinancialGoal) => void;
  onGoalEdit: (goal: FinancialGoal) => void;
  onSavingsWithdraw: (goal: FinancialGoal) => void;
  onGoalHistory: (goal: FinancialGoal) => void;
  onGoalCreate: () => void;
  onSeeAll: () => void;
  onAddAccount: () => void;
  onImportExcel: () => void;
  onEditTransaction: (transaction: Transaction) => void;
  onDeleteTransaction: (transaction: Transaction) => Promise<void>;
}) {
  const visibleAccounts = accounts.filter(
    (account) => !isUnusedCapitalAccount(account, transactions),
  );
  // No own accounts yet and Capital untouched: show onboarding instead of "Capital $0".
  const noAccountsYet = visibleAccounts.length === 0;
  const [expenseWidget, setExpenseWidget] = useState<"bars" | "pie">(() =>
    localStorage.getItem(EXPENSE_WIDGET_STORAGE_KEY) === "pie" ? "pie" : "bars",
  );
  const [balanceBreakdownOpen, setBalanceBreakdownOpen] = useState(false);
  const savingsAccountIds = new Set(
    goals.flatMap((goal) => goal.linked_account_id ? [goal.linked_account_id] : []),
  );
  const accountBreakdown = visibleAccounts.map((account) => ({
    ...account,
    balance: accountBalance(account, transactions),
    isSavings: savingsAccountIds.has(account.id),
  }));
  const regularAccountBreakdown = accountBreakdown.filter((account) => !account.isSavings);
  const savingsPocketBreakdown = accountBreakdown.filter((account) => account.isSavings);
  const availableBalance = accountBreakdown
    .filter((account) => !account.isSavings)
    .reduce((sum, account) => sum + account.balance, 0);
  const recent = transactions.slice(0, 5);
  const realExpenses = transactions.filter(
    (item) => item.kind === "expense" && !item.is_transfer,
  );
  const categorizedExpenses = categories
    .filter((category) => category.kind === "expense")
    .map((category) => ({
      ...category,
      total: realExpenses
        .filter(
          (item) => item.kind === "expense" && item.category_id === category.id,
        )
        .reduce((sum, item) => sum + item.amount, 0),
    }))
    .filter((item) => item.total > 0);
  const uncategorizedTotal = realExpenses
    .filter((item) => !item.category_id || !categories.some((category) => category.id === item.category_id))
    .reduce((sum, item) => sum + item.amount, 0);
  const allExpenseCategories = [
    ...categorizedExpenses,
    ...(uncategorizedTotal > 0
      ? [{ id: "uncategorized", name: "Sin categoría", color: "#87918d", icon: "expense", kind: "expense" as const, total: uncategorizedTotal }]
      : []),
  ].sort((a, b) => b.total - a.total);
  const expenseByCategory = allExpenseCategories.slice(0, 4);
  const totalExpense = realExpenses.reduce((sum, item) => sum + item.amount, 0);
  const pieCategories = (() => {
    const visible = allExpenseCategories.slice(0, 5);
    const otherTotal = allExpenseCategories
      .slice(5)
      .reduce((sum, item) => sum + item.total, 0);
    return otherTotal > 0
      ? [...visible, { id: "other-categories", name: "Otros", color: "#65748a", icon: "expense", kind: "expense" as const, total: otherTotal }]
      : visible;
  })();
  const pieSegments = pieCategories.reduce(
    (result, category) => {
      const end = result.cursor + (category.total / totalExpense) * 100;
      return {
        cursor: end,
        segments: [...result.segments, `${category.color} ${result.cursor}% ${end}%`],
      };
    },
    { cursor: 0, segments: [] as string[] },
  );
  const pieGradient = pieCategories.length && totalExpense > 0
    ? `conic-gradient(${pieSegments.segments.join(", ")})`
    : "#27313e";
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
            <WalletCards size={16} /> Dinero disponible
          </span>
          <button className="icon-button pale" onClick={onToggleBalance}>
            {showBalance ? <Eye size={20} /> : <EyeOff size={20} />}
          </button>
        </div>
        <strong>
          {showBalance ? money.format(availableBalance) : "••••••••"}
        </strong>
        <p className="balance-total">
          Total {showBalance ? money.format(totals.balance) : "••••••••"} incluyendo bolsillos
        </p>
        <button
          type="button"
          className="balance-breakdown-toggle"
          onClick={() => setBalanceBreakdownOpen((current) => !current)}
          aria-expanded={balanceBreakdownOpen}
        >
          <span>Distribución del dinero</span>
          <ChevronDown className={balanceBreakdownOpen ? "open" : ""} size={18} />
        </button>
        {balanceBreakdownOpen && (
          <div className="balance-breakdown">
            {noAccountsYet ? (
              <p className="balance-breakdown-empty">
                Cuando agregues cuentas verás aquí cómo se reparte tu dinero.
              </p>
            ) : (
              <p className="balance-breakdown-heading">Cuentas disponibles</p>
            )}
            {regularAccountBreakdown.map((account) => (
              <div key={account.id}>
                <i style={{ background: account.color }} aria-hidden="true" />
                <span>
                  <b>{account.name}</b>
                  <small>{account.kind === "cash" ? "Efectivo" : account.kind === "pocket" ? "Bolsillo disponible" : "Cuenta"}</small>
                </span>
                <strong>{showBalance ? money.format(account.balance) : "••••••"}</strong>
              </div>
            ))}
            {savingsPocketBreakdown.length > 0 && <p className="balance-breakdown-heading savings">Bolsillos y ahorros reservados</p>}
            {savingsPocketBreakdown.map((account) => (
              <div key={account.id} className="savings-pocket-row">
                <i style={{ background: account.color }} aria-hidden="true" />
                <span><b>{account.name}</b><small>Dinero reservado</small></span>
                <strong>{showBalance ? money.format(account.balance) : "••••••"}</strong>
              </div>
            ))}
          </div>
        )}
        <div className="balance-stats">
          <div>
            <span className="stat-icon income">
              <ArrowUpRight />
            </span>
            <span>Entró este mes</span>
            <b>{money.format(totals.income)}</b>
          </div>
          <div>
            <span className="stat-icon expense">
              <ArrowDownLeft />
            </span>
            <span>Salió este mes</span>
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
          {!noAccountsYet && <button onClick={onSeeAll}>Ver movimientos</button>}
        </div>
        {noAccountsYet ? (
          <EmptyState
            icon={<WalletCards />}
            title="Aún no tienes cuentas"
            text="Agrega tu banco, billetera o efectivo para empezar a registrar tu dinero."
          >
            <button type="button" className="compact-primary" onClick={onAddAccount}>
              <Plus size={17} /> Agregar cuenta
            </button>
            <button type="button" className="empty-state-link" onClick={onImportExcel}>
              <FileSpreadsheet size={16} /> Importar desde Excel
            </button>
          </EmptyState>
        ) : (
          <div className="account-row-list">
            {visibleAccounts.slice(0, 4).map((account) => (
              <AccountRow
                key={account.id}
                account={account}
                transactions={transactions}
              />
            ))}
          </div>
        )}
      </section>
      <section className="card category-card">
        <div className="section-heading">
          <div>
            <p className="eyebrow">RESUMEN</p>
            <h3>¿En qué se fue?</h3>
          </div>
          <div className="expense-widget-switch" aria-label="Vista del resumen de gastos">
            <button
              type="button"
              className={expenseWidget === "bars" ? "active" : ""}
              onClick={() => {
                setExpenseWidget("bars");
                localStorage.setItem(EXPENSE_WIDGET_STORAGE_KEY, "bars");
              }}
              aria-label="Ver gastos como barras"
              title="Barras"
            >
              <BarChart3 size={16} />
            </button>
            <button
              type="button"
              className={expenseWidget === "pie" ? "active" : ""}
              onClick={() => {
                setExpenseWidget("pie");
                localStorage.setItem(EXPENSE_WIDGET_STORAGE_KEY, "pie");
              }}
              aria-label="Ver gastos como torta"
              title="Torta"
            >
              <ChartPie size={16} />
            </button>
          </div>
        </div>
        <div className="expense-summary-total">
          <span>Gastos registrados</span>
          <b>{money.format(totalExpense)}</b>
          <small>{realExpenses.length} movimiento{realExpenses.length === 1 ? "" : "s"}</small>
        </div>
        {expenseByCategory.length ? expenseWidget === "bars" ? (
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
          <div className="expense-pie-layout">
            <div className="expense-pie" style={{ background: pieGradient }}>
              <div>
                <small>Total</small>
                <b>{money.format(totalExpense)}</b>
              </div>
            </div>
            <div className="expense-pie-legend">
              {pieCategories.map((category) => (
                <div key={category.id}>
                  <i style={{ background: category.color }} />
                  <span>{category.name}</span>
                  <b>{((category.total / totalExpense) * 100).toFixed(1)}%</b>
                  <small>{money.format(category.total)}</small>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <EmptyState text="Todavía no hay gastos para mostrar." />
        )}
      </section>
      <GoalsPanel
        goals={goals}
        entries={goalEntries}
        contacts={contacts}
        onEntry={onGoalEntry}
        onEdit={onGoalEdit}
        onSavingsWithdraw={onSavingsWithdraw}
        onHistory={onGoalHistory}
        onCreate={onGoalCreate}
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
          allTransactions={transactions}
          categories={categories}
          receipts={receipts}
          accounts={accounts}
          onEdit={onEditTransaction}
          onDelete={onDeleteTransaction}
        />
      </section>
    </div>
  );
}

function planKindLabel(kind: GoalKind) {
  const labels: Record<GoalKind, string> = {
    savings: "Plan de ahorro",
    installment: "Plan de cuotas",
    purchase_installments: "Compra a cuotas",
    loan_receivable: "Préstamo por cobrar",
    debt_payable: "Deuda por pagar",
    custom: "Plan personalizado",
  };
  return labels[kind];
}

function planStatusLabel(status: NonNullable<FinancialGoal["status"]>) {
  return {
    active: "Activo",
    paused: "Pausado",
    completed: "Completado",
    cancelled: "Cancelado",
  }[status];
}

function GoalsPanel({
  goals,
  entries,
  contacts,
  onEntry,
  onEdit,
  onSavingsWithdraw,
  onHistory,
  onCreate,
}: {
  goals: FinancialGoal[];
  entries: GoalEntry[];
  contacts: FinancialContact[];
  onEntry: (goal: FinancialGoal) => void;
  onEdit: (goal: FinancialGoal) => void;
  onSavingsWithdraw: (goal: FinancialGoal) => void;
  onHistory: (goal: FinancialGoal) => void;
  onCreate: () => void;
}) {
  return (
    <section className="goals-panel">
      <div className="goals-heading">
        <div>
          <p className="eyebrow">PLANES FINANCIEROS</p>
          <h3>Ahorros, cuotas, préstamos y deudas</h3>
        </div>
        <button className="compact-primary" onClick={onCreate}>
          <Plus size={17} /> Nuevo plan
        </button>
      </div>
      {goals.length ? <div className="goals-grid">
        {goals.map((goal) => {
          const paid = entries
            .filter((entry) => entry.goal_id === goal.id)
            .reduce((sum, entry) => sum + entry.amount, 0);
          const percentage = Math.max(
            0,
            Math.min(100, (paid / goal.target_amount) * 100),
          );
          const isInstallment = ["installment", "purchase_installments", "debt_payable"].includes(goal.kind);
          const counterparty = contacts.find(
            (contact) => contact.id === goal.counterparty_contact_id,
          );
          return (
            <article
              className={`goal-card ${goal.kind}`}
              key={goal.id}
              style={{ "--goal-color": goal.color } as React.CSSProperties}
            >
              <div className="goal-top">
                <span className="goal-icon">
                  {goal.kind === "savings" ? <Gamepad2 /> : <HandCoins />}
                </span>
                <div>
                  <small>
                    {planKindLabel(goal.kind).toLocaleUpperCase("es")}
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
              <div className="plan-meta-row">
                <span className={`plan-status ${goal.status || "active"}`}>
                  {planStatusLabel(goal.status || "active")}
                </span>
                {counterparty && <span>{counterparty.name}</span>}
                {goal.due_date && <span>Hasta {shortDate.format(toDate(goal.due_date))}</span>}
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
                  {goal.kind === "savings" ? "Aporte sugerido" : "Cuota sugerida"}
                </span>
                <b>{money.format(goal.planned_amount)}</b>
              </div>
              <div className="goal-actions">
                <button className="goal-register" onClick={() => onEntry(goal)}>
                  <Plus size={17} />{" "}
                  {goal.kind === "savings"
                    ? "Registrar aporte"
                    : goal.kind === "loan_receivable"
                      ? "Registrar cobro"
                      : "Registrar pago"}
                </button>
                {goal.kind === "savings" && (
                  <button
                    className="goal-register goal-adjust"
                    onClick={() => onSavingsWithdraw(goal)}
                  >
                    <ArrowDownLeft size={16} /> Retirar dinero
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
      </div> : (
        <div className="plans-empty">
          <EmptyState text="Todavía no tienes planes financieros." />
          <button className="compact-primary" onClick={onCreate}>
            <Plus size={17} /> Nuevo plan
          </button>
        </div>
      )}
    </section>
  );
}

function SharedExpensesModule({
  currentUserId,
  groups,
  selectedGroupId,
  ledger,
  loading,
  onSelectGroup,
  onNewGroup,
  onNewExpense,
  onNewPayment,
  onEditPayment,
  onNewSettlement,
  onDeleteGroup,
  onDeleteExpense,
}: {
  currentUserId: string;
  groups: SharedExpenseGroup[];
  selectedGroupId: string;
  ledger: SharedLedger | null;
  loading: boolean;
  onSelectGroup: (id: string) => void;
  onNewGroup: () => void;
  onNewExpense: () => void;
  onNewPayment: () => void;
  onEditPayment: (payment: SharedExpensePayment) => void;
  onNewSettlement: () => void;
  onDeleteGroup: (id: string) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
}) {
  const [confirmGroupDelete, setConfirmGroupDelete] = useState(false);
  const [confirmExpenseDelete, setConfirmExpenseDelete] = useState<string | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const memberName = (id: string) =>
    ledger?.members.find((member) => member.id === id)?.display_name || "Participante";
  const admin = ledger?.members.find((member) => member.role === "admin");
  const calculableExpenses = (ledger?.expenses || []).filter(
    (expense) => expense.status !== "void",
  );
  const calculableExpenseIds = new Set(calculableExpenses.map((expense) => expense.id));
  const inferredPayments = calculableExpenses
    .filter(
      (expense) =>
        !(ledger?.payments || []).some((payment) => payment.expense_id === expense.id) &&
        expense.metadata?.payment_pending !== true,
    )
    .map((expense) => ({
      expense_id: expense.id,
      member_id:
        ledger?.members.find((member) => member.profile_id === expense.created_by)?.id ||
        admin?.id ||
        "",
      amount: expense.amount,
      inferred: true,
    }))
    .filter((payment) => payment.member_id);
  const effectivePayments = [
    ...(ledger?.payments || [])
      .filter((payment) => calculableExpenseIds.has(payment.expense_id))
      .map((payment) => ({ ...payment, inferred: false })),
    ...inferredPayments,
  ];
  const balances = (ledger?.members || []).map((member) => {
    const due = (ledger?.splits || [])
      .filter(
        (split) =>
          split.member_id === member.id && calculableExpenseIds.has(split.expense_id),
      )
      .reduce((sum, split) => sum + split.amount_due, 0);
    const paid = effectivePayments
      .filter((payment) => payment.member_id === member.id)
      .reduce((sum, payment) => sum + payment.amount, 0);
    const settled = (ledger?.settlements || []).reduce(
      (sum, settlement) =>
        sum +
        (settlement.from_member_id === member.id ? settlement.amount : 0) -
        (settlement.to_member_id === member.id ? settlement.amount : 0),
      0,
    );
    return { member, due, paid, settled, balance: due - paid - settled };
  });
  const transfers = calculateSharedTransfers(balances);
  const totalSpent = calculableExpenses.reduce((sum, expense) => sum + expense.amount, 0);
  const totalPaid = effectivePayments.reduce((sum, payment) => sum + payment.amount, 0);
  const totalSettled = (ledger?.settlements || []).reduce(
    (sum, settlement) => sum + settlement.amount,
    0,
  );
  const activeGroup = groups.find((group) => group.id === selectedGroupId);
  const canManageGroup = Boolean(
    ledger?.members.some(
      (member) => member.profile_id === currentUserId && member.role === "admin",
    ),
  );

  async function confirmDeleteGroupAction() {
    if (!activeGroup) return;
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await onDeleteGroup(activeGroup.id);
      setConfirmGroupDelete(false);
    } catch (reason) {
      setDeleteError(readableAppError(reason, "No pudimos borrar el grupo."));
    } finally {
      setDeleteBusy(false);
    }
  }

  async function confirmDeleteExpenseAction(expenseId: string) {
    setDeleteBusy(true);
    setDeleteError("");
    try {
      await onDeleteExpense(expenseId);
      setConfirmExpenseDelete(null);
    } catch (reason) {
      setDeleteError(readableAppError(reason, "No pudimos borrar el gasto."));
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <section className="shared-module">
      <div className="shared-hero card">
        <div>
          <p className="eyebrow">GASTOS COMPARTIDOS</p>
          <h3>Cuentas claras entre todos</h3>
          <p>Reparte gastos, registra aportes reales y controla pagos parciales.</p>
        </div>
        <button className="compact-primary" onClick={onNewGroup}>
          <Plus size={17} /> Nuevo grupo
        </button>
      </div>
      {groups.length ? (
        <>
          <div className="shared-toolbar card">
            <label>
              Grupo
              <span className="select-wrap">
                <select value={selectedGroupId} onChange={(event) => { setConfirmGroupDelete(false); setConfirmExpenseDelete(null); setDeleteError(""); onSelectGroup(event.target.value); }}>
                  {groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
                </select>
                <ChevronDown />
              </span>
            </label>
            <div className="shared-actions">
              <button onClick={onNewExpense}><Plus size={16} /> Gasto</button>
              <button onClick={onNewPayment}><HandCoins size={16} /> Aporte</button>
              <button onClick={onNewSettlement}><ArrowUpRight size={16} /> Pago entre personas</button>
              {canManageGroup && (
                <button className="shared-delete-trigger" onClick={() => setConfirmGroupDelete(true)}>
                  <Trash2 size={16} /> Borrar grupo
                </button>
              )}
            </div>
          </div>
          {confirmGroupDelete && activeGroup && (
            <div className="shared-delete-confirm card" role="alert">
              <div>
                <b>¿Borrar “{activeGroup.name}”?</b>
                <span>Se eliminarán sus gastos, reparticiones, aportes y pagos entre personas.</span>
              </div>
              <button type="button" className="danger" disabled={deleteBusy} onClick={() => void confirmDeleteGroupAction()}>
                {deleteBusy ? "Borrando…" : "Sí, borrar todo"}
              </button>
              <button type="button" disabled={deleteBusy} onClick={() => setConfirmGroupDelete(false)}>Cancelar</button>
            </div>
          )}
          {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
          {loading ? <EmptyState text="Cargando el grupo…" /> : ledger && (
            <>
              <div className="shared-metrics-grid">
                <article><span>Total gastado</span><strong>{money.format(totalSpent)}</strong><small>{calculableExpenses.length} gasto{calculableExpenses.length === 1 ? "" : "s"}</small></article>
                <article><span>Pagado al comercio</span><strong>{money.format(totalPaid)}</strong><small>{Math.max(0, totalSpent - totalPaid) > 0 ? `Faltan ${money.format(Math.max(0, totalSpent - totalPaid))}` : "Todo cubierto"}</small></article>
                <article><span>Pagos entre personas</span><strong>{money.format(totalSettled)}</strong><small>Reembolsos registrados</small></article>
                <article><span>Saldo por ajustar</span><strong>{money.format(transfers.reduce((sum, item) => sum + item.amount, 0))}</strong><small>{transfers.length} pago{transfers.length === 1 ? "" : "s"} pendiente{transfers.length === 1 ? "" : "s"}</small></article>
              </div>
              <div className="shared-member-breakdown card">
                <div className="section-heading"><div><p className="eyebrow">POR PERSONA</p><h3>Aportes y responsabilidad</h3></div></div>
                <div className="shared-member-grid">
                  {balances.map(({ member, due, paid, balance }) => (
                    <article key={member.id}>
                      <b>{member.display_name}</b>
                      <span>Le corresponde <strong>{money.format(due)}</strong></span>
                      <span>Pagó <strong>{money.format(paid)}</strong></span>
                      <em className={balance > 0.5 ? "owes" : balance < -0.5 ? "receives" : "even"}>
                        {balance > 0.5 ? `Debe ${money.format(balance)}` : balance < -0.5 ? `Debe recibir ${money.format(-balance)}` : "Al día"}
                      </em>
                    </article>
                  ))}
                </div>
              </div>
              <div className="shared-layout">
              <section className="card shared-summary">
                <div className="section-heading"><div><p className="eyebrow">RESUMEN</p><h3>Quién debe a quién</h3></div></div>
                <div className="shared-balance-list">
                  {transfers.map((transfer, index) => (
                    <div key={`${transfer.from.id}-${transfer.to.id}-${index}`}>
                      <span><b>{transfer.from.display_name}</b> debe a {transfer.to.display_name}</span>
                      <strong>{money.format(transfer.amount)}</strong>
                    </div>
                  ))}
                  {!transfers.length && <EmptyState text="No hay saldos pendientes." />}
                </div>
              </section>
              <section className="card shared-expenses-list">
                <div className="section-heading"><div><p className="eyebrow">DETALLE</p><h3>Gastos del grupo</h3></div></div>
                {ledger.expenses.length ? ledger.expenses.map((expense) => {
                  const splits = ledger.splits.filter((split) => split.expense_id === expense.id);
                  const expensePayments = effectivePayments.filter((payment) => payment.expense_id === expense.id);
                  const paid = expensePayments.reduce((sum, payment) => sum + payment.amount, 0);
                  const settled = paid >= expense.amount;
                  const canDeleteExpense = canManageGroup || expense.created_by === currentUserId;
                  return (
                    <article className="shared-expense-card" key={expense.id}>
                      <div><b>{expense.title}</b><span>{shortDate.format(toDate(expense.occurred_on))} · {splitMethodLabel(expense.split_method)}</span></div>
                      <strong>{money.format(expense.amount)}</strong>
                      <span className={`shared-state ${settled ? "settled" : expense.status}`}>{settled ? "Cubierto" : expense.status === "void" ? "Anulado" : `Faltan ${money.format(expense.amount - paid)}`}</span>
                      <div className="shared-split-chips">
                        {splits.map((split) => <span key={split.id}>{memberName(split.member_id)}: {money.format(split.amount_due)}</span>)}
                      </div>
                      <div className="shared-payment-detail">
                        <small>Pagaron:</small>
                        {expensePayments.length ? expensePayments.map((payment, index) => {
                          const editablePayment = !payment.inferred && "id" in payment
                            ? ledger.payments.find((item) => item.id === payment.id)
                            : undefined;
                          return <span className="shared-payment-chip" key={`${payment.member_id}-${index}`}>{memberName(payment.member_id)}: {money.format(payment.amount)}{payment.inferred ? " (inferido)" : ""}{editablePayment && <button type="button" onClick={() => onEditPayment(editablePayment)} aria-label={`Editar aporte de ${memberName(payment.member_id)}`}><Pencil size={12} /> Editar</button>}</span>;
                        }) : <span>Nadie todavía</span>}
                      </div>
                      {typeof expense.metadata?.receipt_name === "string" && <small>Comprobante: {expense.metadata.receipt_name}</small>}
                      {canDeleteExpense && (
                        confirmExpenseDelete === expense.id ? (
                          <div className="shared-expense-delete-confirm">
                            <span>¿Eliminar este gasto y sus aportes?</span>
                            <button className="danger" disabled={deleteBusy} onClick={() => void confirmDeleteExpenseAction(expense.id)}>Eliminar</button>
                            <button disabled={deleteBusy} onClick={() => setConfirmExpenseDelete(null)}>Cancelar</button>
                          </div>
                        ) : (
                          <button className="shared-expense-delete" onClick={() => setConfirmExpenseDelete(expense.id)}><Trash2 size={14} /> Borrar gasto</button>
                        )
                      )}
                    </article>
                  );
                }) : <EmptyState text="Aún no hay gastos en este grupo." />}
              </section>
              </div>
            </>
          )}
        </>
      ) : (
        <div className="card shared-empty"><EmptyState text="Crea un grupo y añade todos los participantes que necesites." /><button className="compact-primary" onClick={onNewGroup}>Nuevo grupo</button></div>
      )}
    </section>
  );
}

function calculateSharedTransfers(
  balances: Array<{ member: SharedGroupMember; balance: number }>,
) {
  const debtors = balances
    .filter((item) => item.balance > 0.5)
    .map((item) => ({ ...item, remaining: item.balance }))
    .sort((left, right) => right.remaining - left.remaining);
  const creditors = balances
    .filter((item) => item.balance < -0.5)
    .map((item) => ({ ...item, remaining: -item.balance }))
    .sort((left, right) => right.remaining - left.remaining);
  const transfers: Array<{
    from: SharedGroupMember;
    to: SharedGroupMember;
    amount: number;
  }> = [];
  let debtorIndex = 0;
  let creditorIndex = 0;
  while (debtorIndex < debtors.length && creditorIndex < creditors.length) {
    const debtor = debtors[debtorIndex];
    const creditor = creditors[creditorIndex];
    const amount = Math.round(Math.min(debtor.remaining, creditor.remaining));
    if (amount > 0) transfers.push({ from: debtor.member, to: creditor.member, amount });
    debtor.remaining -= amount;
    creditor.remaining -= amount;
    if (debtor.remaining <= 0.5) debtorIndex += 1;
    if (creditor.remaining <= 0.5) creditorIndex += 1;
  }
  return transfers;
}

function splitMethodLabel(method: SharedSplitMethod) {
  return { equal: "Partes iguales", percentage: "Porcentaje", shares: "Participaciones", fixed: "Valores fijos" }[method];
}

function Analytics({ transactions, categories }: { transactions: Transaction[]; categories: Category[] }) {
  const [period, setPeriod] = useState<"weekly" | "monthly" | "yearly" | "custom">("monthly");
  const monthStart = `${todayIso.slice(0, 7)}-01`;
  const [customFrom, setCustomFrom] = useState(monthStart);
  const [customTo, setCustomTo] = useState(todayIso);
  const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const addDays = (date: Date, days: number) => { const next = new Date(date); next.setDate(next.getDate() + days); return next; };
  const buckets = useMemo(() => {
    const now = new Date(`${todayIso}T12:00:00`);
    const monthFormatter = new Intl.DateTimeFormat("es-CO", { month: "short", year: "2-digit" });
    if (period === "weekly") {
      const currentMonday = addDays(now, -((now.getDay() + 6) % 7));
      return Array.from({ length: 8 }, (_, index) => {
        const start = addDays(currentMonday, (index - 7) * 7), end = addDays(start, 6);
        return { key: iso(start), label: `${start.getDate()}–${end.getDate()} ${monthFormatter.format(end).split(" ")[0]}`, start: iso(start), end: iso(end) };
      });
    }
    if (period === "yearly") {
      return Array.from({ length: 5 }, (_, index) => {
        const year = now.getFullYear() - 4 + index;
        return { key: String(year), label: String(year), start: `${year}-01-01`, end: `${year}-12-31` };
      });
    }
    if (period === "custom") {
      const start = new Date(`${customFrom || monthStart}T12:00:00`), end = new Date(`${customTo || todayIso}T12:00:00`);
      const days = Math.max(0, Math.round((end.getTime() - start.getTime()) / 86400000));
      if (days <= 31) return Array.from({ length: days + 1 }, (_, index) => { const date = addDays(start, index); return { key: iso(date), label: `${date.getDate()}/${date.getMonth() + 1}`, start: iso(date), end: iso(date) }; });
      if (days <= 180) {
        const result = []; let cursor = start; let index = 1;
        while (cursor <= end) { const bucketEnd = addDays(cursor, 6) > end ? end : addDays(cursor, 6); result.push({ key: iso(cursor), label: `Sem. ${index++}`, start: iso(cursor), end: iso(bucketEnd) }); cursor = addDays(bucketEnd, 1); }
        return result;
      }
      const result = []; const cursor = new Date(start.getFullYear(), start.getMonth(), 1, 12);
      while (cursor <= end) { const bucketEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0, 12); result.push({ key: iso(cursor), label: monthFormatter.format(cursor).replace(" de ", " "), start: iso(cursor) < customFrom ? customFrom : iso(cursor), end: iso(bucketEnd) > customTo ? customTo : iso(bucketEnd) }); cursor.setMonth(cursor.getMonth() + 1); }
      return result;
    }
    return Array.from({ length: 12 }, (_, index) => {
      const date = new Date(now.getFullYear(), now.getMonth() - 11 + index, 1, 12);
      const end = new Date(date.getFullYear(), date.getMonth() + 1, 0, 12);
      return { key: iso(date), label: monthFormatter.format(date).replace(" de ", " "), start: iso(date), end: iso(end) };
    });
  }, [period, customFrom, customTo, monthStart]);
  const realTransactions = transactions.filter((item) => !item.is_transfer);
  const expenseCategories = categories.filter((item) => item.kind === "expense");
  const categoryTotals = expenseCategories
    .map((category) => ({ category, total: realTransactions.filter((item) => item.kind === "expense" && item.category_id === category.id).reduce((sum, item) => sum + item.amount, 0) }))
    .sort((left, right) => right.total - left.total);
  const featured = categoryTotals.slice(0, 4).map((item) => item.category);
  const rows = buckets.map((bucket) => {
    const bucketItems = realTransactions.filter((item) => item.occurred_on >= bucket.start && item.occurred_on <= bucket.end);
    const income = bucketItems.filter((item) => item.kind === "income").reduce((sum, item) => sum + item.amount, 0);
    const expenseItems = bucketItems.filter((item) => item.kind === "expense");
    const segments = featured.map((category) => ({
      id: category.id,
      name: category.name,
      color: category.color,
      amount: expenseItems.filter((item) => item.category_id === category.id).reduce((sum, item) => sum + item.amount, 0),
    }));
    const featuredIds = new Set(featured.map((item) => item.id));
    const other = expenseItems.filter((item) => !item.category_id || !featuredIds.has(item.category_id)).reduce((sum, item) => sum + item.amount, 0);
    if (other > 0) segments.push({ id: "other", name: "Otros", color: "#7d8ba1", amount: other });
    const expense = expenseItems.reduce((sum, item) => sum + item.amount, 0);
    return { ...bucket, income, expense, net: income - expense, segments };
  });
  const maxValue = Math.max(...rows.flatMap((row) => [row.income, row.expense]), 1);
  const points = rows.map((row, index) => {
    const x = rows.length === 1 ? 50 : (index / (rows.length - 1)) * 100;
    const y = 92 - (row.income / maxValue) * 76;
    return `${x},${y}`;
  }).join(" ");
  return <section className="analytics-page">
    <div className="card analytics-hero">
      <div><p className="eyebrow">ANÁLISIS FINANCIERO</p><h3>Tendencias configurables</h3><p className="muted">Los traslados internos no se consideran ingresos ni gastos.</p></div>
      <div className="analytics-period" aria-label="Periodo de análisis">
        <button className={period === "weekly" ? "active" : ""} onClick={() => setPeriod("weekly")}>Semanal</button>
        <button className={period === "monthly" ? "active" : ""} onClick={() => setPeriod("monthly")}>Mensual</button>
        <button className={period === "yearly" ? "active" : ""} onClick={() => setPeriod("yearly")}>Anual</button>
        <button className={period === "custom" ? "active" : ""} onClick={() => setPeriod("custom")}>Personalizado</button>
      </div>
    </div>
    {period === "custom" && <section className="card analytics-custom-range"><label>Desde<input type="date" value={customFrom} max={customTo || todayIso} onChange={(event) => setCustomFrom(event.target.value)} /></label><label>Hasta<input type="date" value={customTo} min={customFrom} max={todayIso} onChange={(event) => setCustomTo(event.target.value)} /></label><span>La agrupación cambia automáticamente según la amplitud del rango.</span></section>}
    <section className="card analytics-chart-card">
      <div className="analytics-legend">
        <span><i className="income-line" />Ingresos</span>
        {featured.map((category) => <span key={category.id}><i style={{ background: category.color }} />{category.name}</span>)}
        <span><i style={{ background: "#7d8ba1" }} />Otros gastos</span>
      </div>
      <div className="analytics-chart-scroll" tabIndex={0} aria-label="Gráfica desplazable por periodos">
      <div className="trend-chart" style={{ gridTemplateColumns: `repeat(${rows.length}, minmax(38px, 1fr))`, minWidth: `${Math.max(520, rows.length * 56)}px` }}>
        <svg className="trend-line" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <polyline points={points} />
          {points.split(" ").map((point, index) => { const [cx, cy] = point.split(","); return <circle key={rows[index].key} cx={cx} cy={cy} r="1.5" />; })}
        </svg>
        {rows.map((row, index) => <div className="trend-column" key={row.key} style={{ "--delay": `${index * 70}ms` } as React.CSSProperties}>
          <b>{row.expense ? compactMoney(row.expense) : "$0"}</b>
          <div className="trend-bar" title={`Gastos: ${money.format(row.expense)}`}>
            {row.segments.map((segment) => <i key={segment.id} style={{ height: `${(segment.amount / maxValue) * 100}%`, background: segment.color }} title={`${segment.name}: ${money.format(segment.amount)}`} />)}
          </div>
          <span>{row.label}</span>
        </div>)}
      </div>
      </div>
    </section>
    <section className="card analytics-table-card">
      <div className="section-heading"><div><p className="eyebrow">TABLA DEL PERIODO</p><h3>Ingresos, gastos y balance</h3></div></div>
      <div className="analytics-table-wrap"><table className="analytics-table"><thead><tr><th>Periodo</th><th>Ingresos</th><th>Gastos</th><th>Balance</th></tr></thead><tbody>{[...rows].reverse().map((row) => <tr key={row.key}><td data-label="Periodo">{row.label}</td><td data-label="Ingresos" className="income-text">+{money.format(row.income)}</td><td data-label="Gastos" className="expense-text">−{money.format(row.expense)}</td><td data-label="Balance" className={row.net >= 0 ? "income-text" : "expense-text"}>{row.net >= 0 ? "+" : "−"}{money.format(Math.abs(row.net))}</td></tr>)}</tbody></table></div>
    </section>
  </section>;
}

function compactMoney(value: number) {
  return new Intl.NumberFormat("es-CO", { style: "currency", currency: "COP", notation: "compact", maximumFractionDigits: 1 }).format(value);
}

function Movements({
  transactions,
  allTransactions,
  receipts,
  categories,
  accounts,
  query,
  onQuery,
  onAdd,
  onEditTransaction,
  onDeleteTransaction,
}: {
  transactions: Transaction[];
  allTransactions: Transaction[];
  receipts: TransactionReceipt[];
  categories: Category[];
  accounts: Account[];
  query: string;
  onQuery: (value: string) => void;
  onAdd: () => void;
  onEditTransaction: (transaction: Transaction) => void;
  onDeleteTransaction: (transaction: Transaction) => Promise<void>;
}) {
  const [kindFilter, setKindFilter] = useState<"all" | TransactionKind | "transfer">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const visibleTransactions = transactions.filter((transaction) => {
    if (kindFilter === "transfer" && !transaction.is_transfer) return false;
    if (kindFilter !== "all" && kindFilter !== "transfer" && (transaction.kind !== kindFilter || transaction.is_transfer)) return false;
    if (dateFrom && transaction.occurred_on < dateFrom) return false;
    if (dateTo && transaction.occurred_on > dateTo) return false;
    return true;
  });
  return (
    <section className="card full-card movements-card">
      <div className="section-heading movements-heading">
        <div>
          <p className="eyebrow">HISTORIAL</p>
          <h3>Todos los movimientos</h3>
        </div>
        <div className="movements-heading-actions">
          <button className="compact-primary" onClick={onAdd}><Plus size={18} /> Añadir</button>
        </div>
      </div>
      <label className="search-box">
        <Search size={18} />
        <input
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Buscar por descripción o categoría"
        />
      </label>
      <div className="movement-filters" aria-label="Filtros de movimientos">
        <div className="movement-kind-filter">
          {(["all", "expense", "income", "transfer"] as const).map((value) => (
            <button key={value} type="button" className={kindFilter === value ? "active" : ""} onClick={() => setKindFilter(value)}>
              {value === "all" ? "Todos" : value === "expense" ? "Gastos" : value === "income" ? "Ingresos" : "Traslados"}
            </button>
          ))}
        </div>
        <div className="movement-date-filter">
          <label>Desde<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
          <label>Hasta<input type="date" min={dateFrom || undefined} value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
          {(dateFrom || dateTo) && <button type="button" onClick={() => { setDateFrom(""); setDateTo(""); }}>Limpiar fechas</button>}
        </div>
      </div>
      <TransactionList
        transactions={visibleTransactions}
        allTransactions={allTransactions}
        categories={categories}
        receipts={receipts}
        accounts={accounts}
        groupByDate
        onEdit={onEditTransaction}
        onDelete={onDeleteTransaction}
      />
    </section>
  );
}

function Accounts({
  accounts,
  transactions,
  savingsAccountIds,
  onAdd,
  onEdit,
  onRemove,
  onReorder,
  onTransaction,
  onTransfer,
  onGeneralTransfer,
  archivedCount,
  onOpenArchived,
}: {
  accounts: Account[];
  transactions: Transaction[];
  savingsAccountIds: Set<string>;
  onAdd: () => void;
  onEdit: (account: Account) => void;
  onRemove: (account: Account) => Promise<void>;
  onReorder: (accountIds: string[]) => Promise<void>;
  onTransaction: (account: Account, kind: TransactionKind) => void;
  onTransfer: (account: Account) => void;
  onGeneralTransfer: () => void;
  archivedCount: number;
  onOpenArchived: () => void;
}) {
  const [confirming, setConfirming] = useState<string | null>(null);
  const [removeError, setRemoveError] = useState("");
  const [removing, setRemoving] = useState(false);
  const [orderedAccounts, setOrderedAccounts] = useState(accounts);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);
  useEffect(() => { if (!draggedId) setOrderedAccounts(accounts); }, [accounts, draggedId]);
  function moveDraggedAccount(targetId: string) {
    if (!draggedId || draggedId === targetId) return;
    setOrderedAccounts((current) => {
      const from = current.findIndex((item) => item.id === draggedId);
      const to = current.findIndex((item) => item.id === targetId);
      if (from < 0 || to < 0) return current;
      const next = [...current];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      return next;
    });
    setDragOverId(targetId);
  }
  function finishDrag() {
    if (!draggedId) return;
    const ids = orderedAccounts.map((item) => item.id);
    setDraggedId(null);
    setDragOverId(null);
    void onReorder(ids);
  }
  async function confirmRemove(account: Account) {
    setRemoving(true);
    setRemoveError("");
    try {
      await onRemove(account);
      setConfirming(null);
    } catch (reason) {
      setRemoveError(readableAppError(reason, "No pudimos quitar esta cuenta."));
    } finally {
      setRemoving(false);
    }
  }
  return (
    <section className="card full-card accounts-manager">
      <div className="section-heading">
        <div>
          <p className="eyebrow">ORGANIZACIÓN</p>
          <h3>Tus cuentas y bolsillos</h3>
        </div>
        <div className={`accounts-heading-actions${archivedCount > 0 ? " has-history" : ""}`}>
          {archivedCount > 0 && (
            <button
              type="button"
              className="secondary-button accounts-history-button"
              onClick={onOpenArchived}
              aria-label="Cuentas eliminadas"
              title="Cuentas eliminadas"
            >
              <History size={18} />
              <span className="accounts-history-badge" aria-hidden="true">
                {archivedCount > 99 ? "99+" : archivedCount}
              </span>
            </button>
          )}
          <button className="secondary-button" onClick={onGeneralTransfer}>
            <ArrowUpRight size={18} /> Pasar dinero
          </button>
          <button className="compact-primary" onClick={onAdd}>
            <Plus size={18} /> Nueva cuenta
          </button>
        </div>
      </div>
      <p className="muted section-copy">
        Administra dónde está tu dinero. Al quitar una cuenta conservamos sus
        movimientos históricos.
      </p>
      <div className={`accounts-detail-grid ${draggedId ? "is-sorting" : ""}`} onPointerMove={(event) => { if (!draggedId || event.pointerType === "mouse") return; const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-account-id]"); if (target?.dataset.accountId) moveDraggedAccount(target.dataset.accountId); }} onPointerUp={finishDrag} onPointerCancel={() => { setDraggedId(null); setDragOverId(null); setOrderedAccounts(accounts); }}>
        {orderedAccounts.map((account) => {
          const isCapital = isCapitalAccount(account);
          const isSavingsPocket = savingsAccountIds.has(account.id);
          const related = transactions.filter(
            (item) => item.account_id === account.id,
          );
          const income = related
            .filter((item) => item.kind === "income" && !item.is_transfer)
            .reduce((sum, item) => sum + item.amount, 0);
          const expense = related
            .filter((item) => item.kind === "expense" && !item.is_transfer)
            .reduce((sum, item) => sum + item.amount, 0);
          return (
            <article className={`account-detail ${draggedId === account.id ? "dragging" : ""} ${dragOverId === account.id ? "drag-over" : ""}`} key={account.id} data-account-id={account.id} onDragOver={(event) => { event.preventDefault(); moveDraggedAccount(account.id); }} onDrop={(event) => event.preventDefault()}>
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
                    className="account-drag-handle"
                    aria-label={`Arrastrar ${account.name} para cambiar su prioridad`}
                    title="Mantén pulsado y arrastra"
                    draggable
                    onDragStart={(event) => { setDraggedId(account.id); setDragOverId(account.id); event.dataTransfer.effectAllowed = "move"; event.dataTransfer.setData("text/plain", account.id); }}
                    onDragEnd={finishDrag}
                    onPointerDown={(event) => { if (event.pointerType === "mouse") return; event.currentTarget.setPointerCapture(event.pointerId); setDraggedId(account.id); setDragOverId(account.id); }}
                  >
                    <GripVertical size={17} />
                  </button>
                  {!isSavingsPocket && (
                    <>
                      <button
                        aria-label={`Editar ${account.name}`}
                        onClick={() => onEdit(account)}
                      >
                        <Pencil size={16} />
                      </button>
                      <button
                        className="danger"
                        aria-label={`Quitar ${account.name}`}
                        onClick={() => {
                          setRemoveError("");
                          setConfirming(account.id);
                        }}
                      >
                        <Trash2 size={16} />
                      </button>
                    </>
                  )}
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
                {isSavingsPocket ? (
                  <div className="savings-pocket-managed">
                    Gestiona los aportes y retiros desde su tarjeta en Inicio.
                  </div>
                ) : isCapital ? (
                  <button
                    className="account-money-button capital-transfer-button"
                    onClick={() => onTransfer(account)}
                    disabled={accounts.length < 2}
                  >
                    <ArrowUpRight size={18} /> Distribuir capital
                  </button>
                ) : (
                  <>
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
                  </>
                )}
              </div>
              {confirming === account.id && (() => {
                const balance = accountBalance(account, transactions);
                const hasBalance = balance !== 0;
                return (
                  <div
                    className={`deactivate-confirm${hasBalance ? " has-balance" : ""}`}
                    role="alertdialog"
                    aria-label={`Quitar ${account.name}`}
                  >
                    <div className="deactivate-confirm-copy">
                      {isCapital ? (
                        <span>
                          Capital recibe el dinero que importas desde Excel sin cuenta
                          asignada. Si la quitas, esas filas no se podrán importar hasta
                          que la restaures desde Cuentas eliminadas.
                        </span>
                      ) : (
                        <span>
                          ¿Quitar de tus cuentas activas? Podrás restaurarla desde
                          Cuentas eliminadas.
                        </span>
                      )}
                      {hasBalance && (
                        <span className="deactivate-confirm-balance">
                          Esta cuenta tiene {money.format(balance)}. Si la quitas, ese
                          dinero dejará de contar en tu disponible.
                        </span>
                      )}
                      {removeError && <small className="form-error">{removeError}</small>}
                    </div>
                    <div className="deactivate-confirm-actions">
                      {hasBalance && (
                        <button
                          type="button"
                          className="deactivate-confirm-transfer"
                          onClick={() => {
                            setConfirming(null);
                            onTransfer(account);
                          }}
                          disabled={removing || accounts.length < 2}
                          title={accounts.length < 2 ? "Necesitas otra cuenta activa para pasar el dinero" : undefined}
                        >
                          <ArrowUpRight size={14} /> Pasar dinero
                        </button>
                      )}
                      <button
                        type="button"
                        className="deactivate-confirm-danger"
                        onClick={() => void confirmRemove(account)}
                        disabled={removing}
                      >
                        {removing ? "Quitando…" : hasBalance ? "Quitar de todas formas" : "Sí, quitar"}
                      </button>
                      <button type="button" onClick={() => setConfirming(null)} disabled={removing}>
                        Cancelar
                      </button>
                    </div>
                  </div>
                );
              })()}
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
  categories,
  onSaveCategory,
}: {
  demoMode: boolean;
  profile: UserProfile | null;
  model: ExcelModel | null;
  reminder: DailyReminderController;
  categories: Category[];
  onSaveCategory: (input: { id?: string; name: string; color: string }) => Promise<void>;
}) {
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyMessage, setPasskeyMessage] = useState("");
  const passkeySupported = deviceBiometricsSupported();
  async function registerPasskey() {
    if (!supabase || demoMode || !profile) return;
    setPasskeyBusy(true);
    setPasskeyMessage("");
    try {
      await registerDeviceBiometric(profile.id, profile.display_name);
      setPasskeyMessage("Acceso del dispositivo registrado. Desde ahora la app solicitará directamente tu huella, rostro o PIN.");
    } catch {
      setPasskeyMessage("No pudimos registrar la huella o clave del dispositivo.");
    } finally {
      setPasskeyBusy(false);
    }
  }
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
      {profile?.role === "owner" && !demoMode && <OwnerProfilesPanel />}
      <CategorySettingsSection
        categories={categories}
        onSave={onSaveCategory}
      />
      <section className="card full-card settings-card security-settings-card">
        <p className="eyebrow">SEGURIDAD</p>
        <h3>Acceso con huella o passkey</h3>
        <p className="muted settings-intro">
          Usa la huella, reconocimiento facial, PIN o clave segura configurada
          en este dispositivo. La verificación se realiza con WebAuthn y Supabase.
        </p>
        <div className="reminder-control-row">
          <div>
            <b>Passkey del dispositivo</b>
            <span>La llave privada nunca sale de tu teléfono o computador.</span>
          </div>
          <button
            type="button"
            className="permission-button"
            onClick={() => void registerPasskey()}
            disabled={passkeyBusy || demoMode || !passkeySupported}
          >
            <Fingerprint size={17} />
            {passkeyBusy ? "Configurando…" : "Configurar acceso"}
          </button>
        </div>
        {!passkeySupported && (
          <p className="reminder-inline-warning">
            Este navegador no admite passkeys. Prueba Chrome, Edge, Safari o Brave actualizado.
          </p>
        )}
        {passkeyMessage && <p className="security-inline-message">{passkeyMessage}</p>}
      </section>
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
          <span>Exportación de información</span>
          <b className={model ? "status-ok" : "status-pending"}>
            {model ? "Según el modelo activo" : "Requiere un modelo"}
          </b>
        </div>
      </section>
    </div>
  );
}

function CategorySettingsSection({
  categories,
  onSave,
}: {
  categories: Category[];
  onSave: (input: { id?: string; name: string; color: string }) => Promise<void>;
}) {
  const expenseCategories = categories.filter((item) => item.kind === "expense");
  const [editing, setEditing] = useState<Category | null>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState("#3ce28b");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function resetForm() {
    setEditing(null);
    setName("");
    setColor("#3ce28b");
  }

  function beginEdit(category: Category) {
    setEditing(category);
    setName(category.name);
    setColor(category.color);
    setMessage("");
    setError("");
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      await onSave({ id: editing?.id, name: name.trim(), color });
      setMessage(editing ? "Categoría actualizada correctamente." : "Categoría añadida correctamente.");
      resetForm();
    } catch (reason) {
      setError(readableAppError(reason, "No pudimos guardar la categoría."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card full-card settings-card category-settings-card">
      <p className="eyebrow">ORGANIZACIÓN</p>
      <h3>Categorías de gastos</h3>
      <p className="muted settings-intro">
        Añade o edita las categorías que usas al registrar gastos. Esta lista pertenece únicamente a tu perfil.
      </p>
      <form className="category-settings-form" onSubmit={submit}>
        <label>
          Nombre
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ej. Mascotas"
            maxLength={60}
            required
          />
        </label>
        <label className="category-color-field">
          Color
          <span>
            <input
              type="color"
              value={color}
              onChange={(event) => setColor(event.target.value)}
              aria-label="Color de la categoría"
            />
            <b>{color.toUpperCase()}</b>
          </span>
        </label>
        <button className="compact-primary" type="submit" disabled={busy || !name.trim()}>
          {editing ? <Pencil size={16} /> : <Plus size={16} />}
          {busy ? "Guardando…" : editing ? "Guardar cambios" : "Añadir categoría"}
        </button>
        {editing && (
          <button className="secondary-button" type="button" onClick={resetForm} disabled={busy}>
            Cancelar
          </button>
        )}
      </form>
      {message && <p className="category-settings-message success">{message}</p>}
      {error && <p className="category-settings-message error">{error}</p>}
      <div className="category-settings-list">
        {expenseCategories.map((category) => (
          <article key={category.id} className={editing?.id === category.id ? "editing" : ""}>
            <i style={{ background: category.color }} aria-hidden="true" />
            <span>{category.name}</span>
            <button type="button" className="icon-button" onClick={() => beginEdit(category)} aria-label={`Editar ${category.name}`}>
              <Pencil size={16} />
            </button>
          </article>
        ))}
      </div>
    </section>
  );
}

function OwnerProfilesPanel() {
  const [profiles, setProfiles] = useState<ManagedProfile[]>([]);
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<ManagedProfile | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    void listManagedProfiles()
      .then((items) => {
        if (active) setProfiles(items);
      })
      .catch((reason) => {
        if (active)
          setError(readableAppError(reason, "No pudimos cargar los perfiles."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const { profile: created } = await createManagedProfile({
        displayName,
        email,
        password,
      });
      setProfiles((current) => [created, ...current]);
      setDisplayName("");
      setEmail("");
      setPassword("");
      setMessage(`Perfil de ${created.display_name} creado correctamente.`);
    } catch (reason) {
      setError(readableAppError(reason, "No pudimos crear el perfil."));
    } finally {
      setBusy(false);
    }
  }

  async function removeProfile() {
    if (!confirmDelete) return;
    setDeleteBusy(true);
    setError("");
    setMessage("");
    try {
      await deleteManagedProfile(confirmDelete.id);
      setProfiles((current) => current.filter((item) => item.id !== confirmDelete.id));
      setMessage(`Perfil de ${confirmDelete.display_name} eliminado correctamente.`);
      setConfirmDelete(null);
    } catch (reason) {
      setError(readableAppError(reason, "No pudimos eliminar el perfil."));
    } finally {
      setDeleteBusy(false);
    }
  }

  return (
    <section className="card full-card settings-card owner-profiles-card">
      <div className="owner-profiles-heading">
        <div>
          <p className="eyebrow">CONTROL DEL PROPIETARIO</p>
          <h3>Crear perfiles de acceso</h3>
          <p className="muted settings-intro">
            Tú asignas el nombre, correo y contraseña inicial. Cada perfil tendrá
            sus cuentas y movimientos completamente separados.
          </p>
        </div>
        <UsersRound size={28} />
      </div>
      <form className="owner-profile-form" onSubmit={submit}>
        <label>
          Nombre
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            autoComplete="off"
            minLength={2}
            maxLength={80}
            placeholder="Nombre del usuario"
            required
          />
        </label>
        <label>
          Correo
          <input
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="off"
            placeholder="usuario@correo.com"
            required
          />
        </label>
        <label>
          Contraseña inicial
          <span className="password-field">
            <input
              type={showPassword ? "text" : "password"}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete="new-password"
              minLength={8}
              placeholder="Mínimo 8 caracteres"
              required
            />
            <button
              type="button"
              className="icon-button"
              onClick={() => setShowPassword((current) => !current)}
              aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </span>
        </label>
        <button
          type="submit"
          className="primary-button owner-profile-submit"
          disabled={busy}
        >
          <Plus size={18} /> {busy ? "Creando…" : "Crear perfil"}
        </button>
      </form>
      <small className="owner-password-hint">
        La contraseña debe contener al menos una letra y un número. No se mostrará nuevamente.
      </small>
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="security-inline-message" role="status">{message}</p>}
      <div className="managed-profile-list">
        <div className="managed-profile-list-title">
          <b>Perfiles creados por ti</b>
          <span>{profiles.length}</span>
        </div>
        {loading ? (
          <p className="muted">Cargando perfiles…</p>
        ) : profiles.length ? (
          profiles.map((item) => (
            <article key={item.id} className="managed-profile-item">
              <span className="managed-profile-avatar">
                {item.display_name.slice(0, 1).toLocaleUpperCase("es")}
              </span>
              <div>
                <b>{item.display_name}</b>
                <small>{item.email}</small>
              </div>
              <button
                type="button"
                className="managed-profile-delete"
                onClick={() => setConfirmDelete(item)}
                aria-label={`Eliminar perfil de ${item.display_name}`}
                title="Eliminar perfil"
              >
                <Trash2 size={17} />
              </button>
            </article>
          ))
        ) : (
          <p className="muted">Todavía no has creado perfiles adicionales.</p>
        )}
      </div>
      {confirmDelete && (
        <div className="managed-profile-confirm" role="alertdialog" aria-modal="true" aria-labelledby="delete-profile-title">
          <div>
            <b id="delete-profile-title">¿Eliminar a {confirmDelete.display_name}?</b>
            <span>
              Se borrará su acceso y su información financiera. Esta acción no se puede deshacer.
            </span>
          </div>
          <div className="managed-profile-confirm-actions">
            <button type="button" onClick={() => setConfirmDelete(null)} disabled={deleteBusy}>
              Cancelar
            </button>
            <button type="button" className="danger" onClick={() => void removeProfile()} disabled={deleteBusy}>
              {deleteBusy ? "Eliminando…" : "Sí, eliminar perfil"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function ExcelModule({
  accounts,
  categories,
  transactions,
  model,
  canManageModel,
  onSaveModel,
  onImport,
}: {
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  model: ExcelModel | null;
  canManageModel: boolean;
  onSaveModel: (input: {
    name: string;
    sheet_name: string;
    header_row: number;
    headers: string[];
    mapping: ExcelModel["mapping"];
  }) => Promise<ExcelModel>;
  onImport: (rows: ExcelImportRow[]) => Promise<number>;
}) {
  const importRef = useRef<HTMLInputElement>(null);
  const modelRef = useRef<HTMLInputElement>(null);
  const [validation, setValidation] = useState<ExcelValidationResult | null>(
    null,
  );
  const [error, setError] = useState(""),
    [result, setResult] = useState(""),
    [busy, setBusy] = useState(false),
    [exportBusy, setExportBusy] = useState(false),
    [modelBusy, setModelBusy] = useState(false),
    [modelMessage, setModelMessage] = useState("");
  async function chooseModel(file?: File) {
    if (!file) return;
    setModelBusy(true);
    setError("");
    setModelMessage("");
    try {
      const inspected = await inspectExcelModel(file);
      await onSaveModel({
        name: file.name.replace(/\.xlsx$/i, "").slice(0, 80),
        sheet_name: inspected.sheetName,
        header_row: inspected.headerRow,
        headers: inspected.headers,
        mapping: inspected.suggestedMapping,
      });
      setModelMessage(
        `Modelo actualizado: ${inspected.sheetName}, encabezados en la fila ${inspected.headerRow}.`,
      );
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No pudimos leer la estructura del modelo.",
      );
    } finally {
      setModelBusy(false);
      if (modelRef.current) modelRef.current.value = "";
    }
  }
  async function chooseImport(file?: File) {
    if (!file) return;
    setBusy(true);
    setError("");
    setResult("");
    setValidation(null);
    try {
      setValidation(await validateExcelWorkbook(file, accounts, categories, model));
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
  async function exportExcel() {
    if (!model) return;
    setExportBusy(true);
    setError("");
    setResult("");
    try {
      const output = await exportTransactionsWithModel(
        model,
        transactions,
        accounts,
        categories,
      );
      const url = URL.createObjectURL(output.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = output.fileName;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setResult(`${transactions.length} movimientos exportados con el modelo ${model.name}.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No pudimos exportar la información.");
    } finally {
      setExportBusy(false);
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
            guardarlos. El archivo original nunca se modifica; la exportación
            genera un libro nuevo con el modelo activo.
          </p>
        </div>
        <div className="excel-hero-icon">
          <FileSpreadsheet />
        </div>
      </section>
      <div className="excel-actions-pair">
      <section className="excel-action-card import-card excel-primary-action">
          <span className="excel-card-icon">
            <Upload />
          </span>
          <div>
            <p className="eyebrow">IMPORTACIÓN AUTOMÁTICA</p>
            <h4>Importar Excel</h4>
            <p>
              Detectamos hojas, encabezados y columnas equivalentes. La columna
              Cuenta es opcional: lo no reconocido se guarda en Capital para que
              después lo distribuyas.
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
            disabled={busy}
            onClick={() => importRef.current?.click()}
          >
            <Upload size={18} /> {busy ? "Revisando…" : "Importar Excel"}
          </button>
          {!accounts.length && (
            <p className="excel-account-warning">
              Puedes seleccionar el archivo, pero para guardar movimientos primero
              necesitas al menos una cuenta activa. Esto se habilitará al terminar
              la configuración de Supabase.
            </p>
          )}
      </section>
      <section className="excel-action-card excel-export-card">
        <span className="excel-card-icon export"><Download /></span>
        <div>
          <p className="eyebrow">EXPORTACIÓN ADAPTADA</p>
          <h4>Exportar con el modelo activo</h4>
          <p>
            Conserva los nombres, el orden de columnas, la hoja principal y la
            fila de encabezados del modelo cargado.
          </p>
        </div>
        <button type="button" onClick={() => void exportExcel()} disabled={!model || exportBusy}>
          <Download size={18} /> {exportBusy ? "Preparando…" : "Exportar información"}
        </button>
        {!model && <small>Primero carga un Excel modelo.</small>}
      </section>
      </div>
      <section className="excel-action-card excel-model-card">
        <span className="excel-card-icon">
          <Settings />
        </span>
        <div>
          <p className="eyebrow">MODELO DE LECTURA</p>
          <h4>{model ? model.name : "Sin Excel modelo"}</h4>
          <p>
            {model
              ? `Hoja principal: ${model.sheet_name} · encabezados en fila ${model.header_row} · ${model.headers.length} columnas.`
              : "Sube un Excel de referencia y detectaremos su hoja, encabezados y columnas para usarlo como estructura base."}
          </p>
        </div>
        {canManageModel ? (
          <>
            <input
              ref={modelRef}
              hidden
              type="file"
              accept=".xlsx"
              onChange={(event) => void chooseModel(event.target.files?.[0])}
            />
            <button
              type="button"
              disabled={modelBusy}
              onClick={() => modelRef.current?.click()}
            >
              <FileSpreadsheet size={18} />
              {modelBusy ? "Leyendo estructura…" : model ? "Cambiar Excel modelo" : "Subir Excel modelo"}
            </button>
          </>
        ) : (
          <small>Solo el propietario puede cambiar el modelo de lectura.</small>
        )}
        {modelMessage && <p className="excel-model-success">{modelMessage}</p>}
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
  allTransactions = transactions,
  categories,
  receipts,
  accounts,
  groupByDate = false,
  onEdit,
  onDelete,
}: {
  transactions: Transaction[];
  allTransactions?: Transaction[];
  categories: Category[];
  receipts: TransactionReceipt[];
  accounts: Account[];
  groupByDate?: boolean;
  onEdit: (transaction: Transaction) => void;
  onDelete: (transaction: Transaction) => Promise<void>;
}) {
  const [selected, setSelected] = useState<Transaction | null>(null);
  if (!transactions.length)
    return (
      <EmptyState text="Aún no hay movimientos. Registra el primero cuando quieras." />
    );
  const groupedByDate = new Map<string, Transaction[]>();
  transactions.forEach((item) => {
    const group = groupedByDate.get(item.occurred_on) || [];
    group.push(item);
    groupedByDate.set(item.occurred_on, group);
  });
  const dateGroups = Array.from(groupedByDate, ([date, items]) => ({ date, items }));
  const renderTransaction = (item: Transaction) => {
        const category = categories.find(
          (value) => value.id === item.category_id,
        );
        const account = accounts.find((value) => value.id === item.account_id);
        const receipt = receipts.find(
          (value) => value.transaction_id === item.id,
        );
        return (
          <div
            className="transaction-row transaction-row-interactive"
            key={item.id}
            role="button"
            tabIndex={0}
            aria-label={`Ver detalle de ${item.description}`}
            onClick={() => setSelected(item)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setSelected(item);
              }
            }}
          >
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
                {item.is_transfer ? "Traslado interno" : category?.name || "Sin categoría"}
                {groupByDate
                  ? account?.name ? ` · ${account.name}` : ""
                  : ` · ${shortDate.format(toDate(item.occurred_on))}`}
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
      };
  return (
    <div className={`transaction-list ${groupByDate ? "transaction-timeline" : ""}`}>
      {groupByDate
        ? dateGroups.map((group) => {
            const income = group.items.filter((item) => item.kind === "income" && !item.is_transfer).reduce((sum, item) => sum + item.amount, 0);
            const expense = group.items.filter((item) => item.kind === "expense" && !item.is_transfer).reduce((sum, item) => sum + item.amount, 0);
            const dateLabel = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "long", year: "numeric" }).format(toDate(group.date));
            return (
              <section className="transaction-day" key={group.date} aria-labelledby={`day-${group.date}`}>
                <header className="transaction-day-header">
                  <div>
                    <span>{group.items.length} movimiento{group.items.length === 1 ? "" : "s"}</span>
                    <h4 id={`day-${group.date}`}>{dateLabel}</h4>
                  </div>
                  <div className="transaction-day-summary" aria-label={`Resumen del ${dateLabel}`}>
                    {income > 0 && <span className="income">+{money.format(income)}</span>}
                    {expense > 0 && <span className="expense">−{money.format(expense)}</span>}
                  </div>
                </header>
                <div className="transaction-day-list">{group.items.map(renderTransaction)}</div>
              </section>
            );
          })
        : transactions.map(renderTransaction)}
      {selected && (
        <TransactionDetailModal
          transaction={selected}
          transactions={allTransactions}
          account={accounts.find((account) => account.id === selected.account_id)}
          category={categories.find((category) => category.id === selected.category_id)}
          receipt={receipts.find((receipt) => receipt.transaction_id === selected.id)}
          accounts={accounts}
          onEdit={(transaction) => {
            setSelected(null);
            onEdit(transaction);
          }}
          onDelete={async (transaction) => {
            await onDelete(transaction);
            setSelected(null);
          }}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function TransactionDetailModal({
  transaction,
  transactions,
  account,
  category,
  receipt,
  accounts,
  onEdit,
  onDelete,
  onClose,
}: {
  transaction: Transaction;
  transactions: Transaction[];
  account?: Account;
  category?: Category;
  receipt?: TransactionReceipt;
  accounts: Account[];
  onEdit: (transaction: Transaction) => void;
  onDelete: (transaction: Transaction) => Promise<void>;
  onClose: () => void;
}) {
  useModalBehavior(onClose);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const pairedTransfer = transaction.transfer_group_id
    ? transactions.find(
        (item) =>
          item.id !== transaction.id &&
          item.transfer_group_id === transaction.transfer_group_id,
      )
    : undefined;
  const pairedAccount = pairedTransfer
    ? accounts.find((item) => item.id === pairedTransfer.account_id)
    : undefined;
  return (
    <div className="modal-backdrop" onPointerDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="modal transaction-detail-modal" role="dialog" aria-modal="true" aria-labelledby="transaction-detail-title">
        <div className="modal-header">
          <div>
            <p className="eyebrow">DETALLE DEL MOVIMIENTO</p>
            <h3 id="transaction-detail-title">{transaction.description}</h3>
          </div>
          <button type="button" className="icon-button" onClick={onClose} aria-label="Cerrar detalle"><X /></button>
        </div>
        <div className={`transaction-detail-amount ${transaction.kind}`}>
          <span>{transaction.kind === "income" ? <ArrowUpRight /> : <ArrowDownLeft />}</span>
          <div>
            <small>{transaction.is_transfer ? (transaction.kind === "income" ? "Traslado recibido" : "Traslado enviado") : transaction.kind === "income" ? "Ingreso" : "Gasto"}</small>
            <strong>{transaction.kind === "income" ? "+" : "−"}{money.format(transaction.amount)}</strong>
          </div>
        </div>
        <dl className="transaction-detail-grid">
          <div><dt>Cuenta</dt><dd>{account?.name || "Cuenta no disponible"}</dd></div>
          <div><dt>Categoría</dt><dd>{transaction.is_transfer ? "Traslado interno" : category?.name || "Sin categoría"}</dd></div>
          <div><dt>Fecha</dt><dd>{goalEntryDate.format(toDate(transaction.occurred_on))}</dd></div>
          <div><dt>Registrado</dt><dd>{new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeStyle: "short" }).format(new Date(transaction.created_at))}</dd></div>
          {pairedAccount && (
            <div className="wide"><dt>{transaction.kind === "expense" ? "Destino" : "Origen"}</dt><dd>{pairedAccount.name}</dd></div>
          )}
          {transaction.note && <div className="wide"><dt>Nota</dt><dd>{transaction.note}</dd></div>}
          {transaction.source_import_id && <div className="wide"><dt>Origen del registro</dt><dd>Importado desde Excel</dd></div>}
        </dl>
        {receipt && (
          <div className="transaction-detail-receipt">
            <div><b>Comprobante adjunto</b><small>{receipt.original_name} · {formatFileSize(receipt.size_bytes)}</small></div>
            <ReceiptButton receipt={receipt} />
          </div>
        )}
        <div className="transaction-detail-actions">
          {!transaction.is_transfer && (
            <button type="button" className="secondary-button" onClick={() => onEdit(transaction)}>
              <Pencil size={16} /> Editar movimiento
            </button>
          )}
          {!confirmingDelete ? (
            <button type="button" className="transaction-delete-button" onClick={() => setConfirmingDelete(true)}>
              <Trash2 size={16} /> Eliminar {transaction.is_transfer ? "traslado" : "movimiento"}
            </button>
          ) : (
            <div className="transaction-delete-confirm">
              <p>
                {transaction.is_transfer
                  ? "Se eliminarán las dos partes del traslado y se corregirán ambos saldos."
                  : "Esta acción eliminará el movimiento de forma permanente."}
              </p>
              {deleteError && <span className="form-error">{deleteError}</span>}
              <div>
                <button
                  type="button"
                  className="danger"
                  disabled={deleteBusy}
                  onClick={async () => {
                    setDeleteBusy(true);
                    setDeleteError("");
                    try {
                      await onDelete(transaction);
                    } catch (reason) {
                      setDeleteError(readableAppError(reason, "No pudimos eliminar el movimiento."));
                      setDeleteBusy(false);
                    }
                  }}
                >
                  {deleteBusy ? "Eliminando…" : "Sí, eliminar"}
                </button>
                <button type="button" disabled={deleteBusy} onClick={() => setConfirmingDelete(false)}>Cancelar</button>
              </div>
            </div>
          )}
        </div>
      </section>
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
        onClick={(event) => {
          event.stopPropagation();
          void openReceipt();
        }}
        disabled={loading}
        aria-label={`Ver comprobante de ${receipt.original_name}`}
      >
        <Image size={14} /> {loading ? "Abriendo…" : "Comprobante"}
      </button>
      {error && <small role="alert">{error}</small>}
    </span>
  );
}
function EmptyState({
  text,
  title,
  icon,
  children,
}: {
  text: string;
  title?: string;
  icon?: React.ReactNode;
  /** Optional actions shown under the text. */
  children?: React.ReactNode;
}) {
  return (
    <div className={`empty-state${title || children ? " empty-state-rich" : ""}`}>
      {icon ?? <Sparkles />}
      {title && <h4>{title}</h4>}
      <span>{text}</span>
      {children && <div className="empty-state-actions">{children}</div>}
    </div>
  );
}

function TransactionModal({
  userId,
  accounts,
  categories,
  transactions,
  initialAccountId,
  initialKind,
  action,
  editing,
  initialReceiptFile,
  onClose,
  onSave,
}: {
  userId: string;
  accounts: Account[];
  categories: Category[];
  transactions: Transaction[];
  initialAccountId?: string;
  initialKind?: TransactionKind;
  action?: "add" | "withdraw";
  editing?: Transaction;
  initialReceiptFile?: File;
  onClose: () => void;
  onSave: (input: NewTransaction, receiptFile?: File) => Promise<void>;
}) {
  const cameraInputRef = useRef<HTMLInputElement>(null),
    galleryInputRef = useRef<HTMLInputElement>(null),
    previewUrlRef = useRef("");
  const requestedAccountId = editing?.account_id || initialAccountId;
  const defaultAccountId = accounts.some(
    (account) => account.id === requestedAccountId,
  )
    ? requestedAccountId || ""
    : accounts[0]?.id || "";
  const initialDraft = {
    kind: editing?.kind || initialKind || ("expense" as TransactionKind),
    accountId: defaultAccountId,
    categoryId: editing?.category_id || "",
    amount: editing?.amount ?? (null as number | null),
    description: editing?.description || "",
    date: editing?.occurred_on || todayIso,
    hadReceipt: false,
  };
  const { draft, patchDraft, clearDraft, discardDraft } = useFormDraft(
    userId,
    editing ? `transaction:edit:${editing.id}` : `transaction:${action || "add"}:${initialAccountId || "general"}`,
    initialDraft,
  );
  const [receiptFile, setReceiptFile] = useState<File | null>(null),
    [receiptPreview, setReceiptPreview] = useState(""),
    [fileError, setFileError] = useState(""),
    [submitError, setSubmitError] = useState(""),
    [busy, setBusy] = useState(false),
    [ocrBusy, setOcrBusy] = useState(false),
    [ocrProgress, setOcrProgress] = useState(0),
    [ocrProposal, setOcrProposal] = useState<ReceiptRecognitionProposal | null>(null),
    [ocrError, setOcrError] = useState(""),
    [step, setStep] = useState<"choose" | "form">(
      editing || initialKind || action ? "form" : "choose",
    );
  useModalBehavior(onClose);
  useEffect(() => {
    return () => {
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    };
  }, []);
  const visibleCategories = categories.filter(
    (item) => item.kind === draft.kind,
  );
  const selectedAccount = accounts.find(
    (account) => account.id === draft.accountId,
  );
  const modalEyebrow = editing
    ? "EDITAR MOVIMIENTO"
    : action
    ? draft.kind === "income"
      ? "AGREGAR DINERO"
      : "RETIRAR DINERO"
    : "NUEVO REGISTRO";
  const modalTitle = editing
    ? editing.description
    : action
    ? draft.kind === "income"
      ? `Agregar dinero a ${selectedAccount?.name || "la cuenta"}`
      : `Retirar dinero de ${selectedAccount?.name || "la cuenta"}`
    : "Registrar movimiento";
  function chooseKind(value: TransactionKind) {
    patchDraft("kind", value);
    patchDraft("categoryId", "");
    setStep("form");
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
    patchDraft("hadReceipt", true);
    void analyzeReceipt(file);
  }
  useEffect(() => {
    if (!initialReceiptFile || editing) return;
    chooseReceipt(initialReceiptFile);
    setStep("form");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialReceiptFile]);
  async function analyzeReceipt(file: File) {
    setOcrBusy(true);
    setOcrProgress(0);
    setOcrError("");
    setOcrProposal(null);
    try {
      const proposal = await recognizeTransferReceipt(file, {
        onProgress: ({ progress }) => setOcrProgress(Math.round(progress * 100)),
      });
      setOcrProposal(proposal);
      if (proposal.amountCop.value) patchDraft("amount", proposal.amountCop.value);
      if (proposal.occurredOn.value) patchDraft("date", proposal.occurredOn.value);
      const providerName = !proposal.provider.value || proposal.provider.value === "other"
        ? "transferencia"
        : proposal.provider.value;
      const matchingAccount = accounts.find((account) =>
        account.name.toLocaleLowerCase("es").includes(providerName.toLocaleLowerCase("es")),
      );
      if (matchingAccount) patchDraft("accountId", matchingAccount.id);
      const details = [
        proposal.reference.value ? `Ref. ${proposal.reference.value}` : "",
        proposal.sender.value ? `De: ${proposal.sender.value}` : "",
        proposal.recipient.value ? `Para: ${proposal.recipient.value}` : "",
      ].filter(Boolean).join(" · ");
      if (!draft.description.trim()) {
        patchDraft(
          "description",
          [`Transferencia ${providerName}`, details].filter(Boolean).join(" · ").slice(0, 160),
        );
      }
      const stored = JSON.parse(localStorage.getItem(`mis-cuentas:receipt-hashes:${userId}`) || "[]") as string[];
      if (stored.includes(proposal.fingerprint.fileHash)) {
        setOcrError("Este mismo comprobante ya fue usado antes. Revísalo para evitar un movimiento duplicado.");
      }
    } catch (reason) {
      console.error("No se pudo leer el comprobante", reason);
      setOcrError("No pudimos leer esta imagen. Puedes completar el formulario manualmente.");
    } finally {
      setOcrBusy(false);
    }
  }
  function removeReceipt(updateDraft = true) {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    previewUrlRef.current = "";
    setReceiptPreview("");
    setReceiptFile(null);
    setOcrProposal(null);
    setOcrError("");
    setOcrProgress(0);
    if (updateDraft) patchDraft("hadReceipt", false);
    setFileError("");
    if (cameraInputRef.current) cameraInputRef.current.value = "";
    if (galleryInputRef.current) galleryInputRef.current.value = "";
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (draft.amount === null || draft.amount <= 0) return;
    setBusy(true);
    setSubmitError("");
    try {
      await onSave(
        {
          kind: draft.kind,
          account_id: draft.accountId,
          category_id: draft.categoryId || null,
          amount: draft.amount,
          description: draft.description.trim(),
          note: null,
          occurred_on: draft.date,
          source_import_id: null,
        },
        receiptFile || undefined,
      );
      if (ocrProposal?.fingerprint.fileHash) {
        const key = `mis-cuentas:receipt-hashes:${userId}`;
        const stored = JSON.parse(localStorage.getItem(key) || "[]") as string[];
        localStorage.setItem(key, JSON.stringify([...new Set([ocrProposal.fingerprint.fileHash, ...stored])].slice(0, 200)));
      }
      clearDraft();
    } catch (reason) {
      console.error("No se pudo guardar el movimiento", reason);
      setSubmitError(readableAppError(reason, "No pudimos guardar el movimiento. Intenta de nuevo."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="modal-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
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
        {step === "choose" ? (
          <div className="movement-type-choice">
            <p>¿Qué movimiento quieres registrar?</p>
            <div>
              <button type="button" className="expense" onClick={() => chooseKind("expense")}>
                <span><ArrowDownLeft /></span>
                <b>Gasto</b>
                <small>Dinero que sale de una cuenta o de efectivo.</small>
              </button>
              <button type="button" className="income" onClick={() => chooseKind("income")}>
                <span><ArrowUpRight /></span>
                <b>Ingreso</b>
                <small>Dinero que entra a una de tus cuentas.</small>
              </button>
            </div>
          </div>
        ) : (
          <>
        <div className="kind-toggle">
          <button
            className={draft.kind === "expense" ? "active" : ""}
            onClick={() => chooseKind("expense")}
          >
            Gasto
          </button>
          <button
            className={draft.kind === "income" ? "active" : ""}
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
              value={draft.amount}
              onValueChange={(value) => patchDraft("amount", value)}
              placeholder="$ 0"
              required
            />
          </label>
          <label>
            Descripción
            <input
              maxLength={160}
              value={draft.description}
              onChange={(event) => patchDraft("description", event.target.value)}
              required
            />
          </label>
          <div className="form-grid">
            <label>
              {draft.kind === "expense" ? "El gasto sale de" : "El ingreso entra a"}
              <span className="select-wrap">
                <select
                  value={draft.accountId}
                  onChange={(event) => patchDraft("accountId", event.target.value)}
                  required
                >
                  {accounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name} · {money.format(accountBalance(account, transactions))}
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
                  value={draft.categoryId}
                  onChange={(event) => patchDraft("categoryId", event.target.value)}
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
              value={draft.date}
              onChange={(event) => patchDraft("date", event.target.value)}
              required
            />
          </label>
          {!editing && <fieldset className="receipt-fieldset">
            <legend>Comprobante (opcional)</legend>
            <p>
              Adjunta una captura: se procesa en este dispositivo y propone
              monto, fecha, cuenta y referencia. Confirma todo antes de guardar.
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
                  onClick={() => removeReceipt()}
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
            {ocrBusy && (
              <div className="ocr-status" role="status">
                <span>Leyendo comprobante… {ocrProgress}%</span>
                <progress max="100" value={ocrProgress} />
              </div>
            )}
            {ocrProposal && !ocrBusy && (
              <div className="ocr-proposal">
                <b>Datos propuestos · confirma antes de guardar</b>
                <span>
                  {ocrProposal.provider.value === "other" ? "Entidad no identificada" : ocrProposal.provider.value}
                  {ocrProposal.reference.value ? ` · Ref. ${ocrProposal.reference.value}` : ""}
                  {` · Confianza ${Math.round(ocrProposal.confidence * 100)}%`}
                </span>
                {ocrProposal.warnings.slice(0, 2).map((warning) => <small key={warning}>{warning}</small>)}
              </div>
            )}
            {ocrError && <span className="receipt-error" role="alert">{ocrError}</span>}
            <small>JPG, PNG o WebP · máximo 5 MB</small>
            {!receiptFile && draft.hadReceipt && (
              <span className="receipt-reattach-note">
                El archivo no se guarda en el borrador. Vuelve a adjuntar el
                comprobante antes de guardar.
              </span>
            )}
          </fieldset>}
          {submitError && (
            <p className="form-error" role="alert">
              {submitError}
            </p>
          )}
          <div className="draft-form-actions">
            <button
              type="button"
              className="draft-discard-button"
              onClick={() => {
                removeReceipt(false);
                if (editing) onClose();
                else discardDraft();
              }}
              disabled={busy}
            >
              {editing ? "Cancelar" : "Descartar"}
            </button>
            <button
              className="primary-button"
              disabled={
                busy ||
                !draft.accountId ||
                draft.amount === null ||
                draft.amount <= 0
              }
            >
              {busy ? "Guardando…" : editing ? "Guardar cambios" : "Guardar movimiento"}
            </button>
          </div>
        </form>
          </>
        )}
      </section>
    </div>
  );
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function GoalEntryModal({
  userId,
  goal,
  accounts,
  transactions,
  savingsAccountIds,
  onClose,
  onSave,
}: {
  userId: string;
  goal: FinancialGoal;
  accounts: Account[];
  transactions: Transaction[];
  savingsAccountIds: Set<string>;
  onClose: () => void;
  onSave: (
    input: Pick<GoalEntry, "goal_id" | "amount" | "occurred_on" | "note">,
    accountId?: string,
  ) => Promise<void>;
}) {
  const sourceAccounts = accounts.filter(
    (account) =>
      account.id !== goal.linked_account_id && !savingsAccountIds.has(account.id),
  );
  const { draft, patchDraft, clearDraft, discardDraft } = useFormDraft(
    userId,
    `goal-entry:${goal.id}`,
    {
      amount: goal.planned_amount || (null as number | null),
      accountId: sourceAccounts[0]?.id || "",
      date: todayIso,
      note: "",
    },
  );
  const [busy, setBusy] = useState(false),
    [receiptFile, setReceiptFile] = useState<File | null>(null),
    [error, setError] = useState("");
  useModalBehavior(onClose);
  const isInstallment = ["installment", "purchase_installments", "debt_payable"].includes(goal.kind);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (draft.amount === null || draft.amount <= 0) return;
    setBusy(true);
    setError("");
    try {
      await onSave({
        goal_id: goal.id,
        amount: draft.amount,
        occurred_on: draft.date,
        note: [draft.note.trim(), receiptFile ? `Comprobante: ${receiptFile.name}` : ""]
          .filter(Boolean)
          .join(" · ") || null,
      }, goal.kind === "savings" ? draft.accountId : undefined);
      clearDraft();
    } catch (reason) {
      setError(readableAppError(reason, "No pudimos registrar este movimiento del plan."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="modal-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="modal goal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="goal-entry-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">
              {goal.kind === "savings" ? "NUEVO APORTE" : "NUEVO PAGO"}
            </p>
            <h3 id="goal-entry-modal-title">
              {goal.kind === "savings" ? "Registrar aporte" : goal.kind === "loan_receivable" ? "Registrar cobro" : "Registrar pago"} ·{" "}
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
          {goal.kind === "savings" && (
            <label>
              Sacar dinero desde
              <span className="select-wrap">
                <select
                  value={draft.accountId}
                  onChange={(event) => patchDraft("accountId", event.target.value)}
                  required
                >
                  {sourceAccounts.map((account) => (
                    <option key={account.id} value={account.id}>
                      {account.name} · {money.format(accountBalance(account, transactions))}
                    </option>
                  ))}
                </select>
                <ChevronDown />
              </span>
            </label>
          )}
          <label>
            Monto
            <MoneyInput
              min={1}
              value={draft.amount}
              onValueChange={(value) => patchDraft("amount", value)}
              required
            />
          </label>
          <label className="shared-receipt">
            Comprobante opcional
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setReceiptFile(event.target.files?.[0] || null)}
            />
            <small>{receiptFile ? receiptFile.name : "El archivo no se guarda en el borrador."}</small>
          </label>
          <label>
            Fecha
            <input
              type="date"
              value={draft.date}
              onChange={(event) => patchDraft("date", event.target.value)}
              required
            />
          </label>
          <label>
            Nota opcional
            <textarea
              maxLength={300}
              value={draft.note}
              onChange={(event) => patchDraft("note", event.target.value)}
              placeholder={
                isInstallment ? "Ej. Cuota de enero" : "Ej. Ahorro de quincena"
              }
            />
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="draft-form-actions">
            <button
              type="button"
              className="draft-discard-button"
              onClick={discardDraft}
              disabled={busy}
            >
              Descartar
            </button>
            <button
              className="primary-button"
              disabled={
                busy ||
                draft.amount === null ||
                draft.amount <= 0 ||
                (goal.kind === "savings" && !draft.accountId)
              }
            >
              {busy
                ? "Guardando…"
                : isInstallment
                  ? "Guardar pago"
                  : "Guardar aporte"}
            </button>
          </div>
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
    <div
      className="modal-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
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
              const isWithdrawal = goal.kind === "savings" && entry.amount < 0;
              const isAdjustment = entry.note?.startsWith("Ajuste automático de ahorro:");
              return (
                <article className="goal-history-row" key={entry.id}>
                  <div className="goal-history-copy">
                    <div className="goal-history-meta">
                      <span
                        className={`goal-entry-badge ${isAdjustment || isWithdrawal ? "adjustment" : "contribution"}`}
                      >
                        {isWithdrawal
                          ? "Retiro"
                          : isAdjustment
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

function archivedAccountKindLabel(kind: Account["kind"]) {
  return kind === "cash" ? "Efectivo" : kind === "pocket" ? "Bolsillo" : "Banco";
}

function ArchivedAccountsModal({
  accounts,
  transactions,
  onRestore,
  onClose,
}: {
  accounts: ArchivedAccount[];
  transactions: Transaction[];
  onRestore: (account: ArchivedAccount) => Promise<void>;
  onClose: () => void;
}) {
  useModalBehavior(onClose);
  const [restoringId, setRestoringId] = useState<string | null>(null),
    [error, setError] = useState("");
  async function restore(account: ArchivedAccount) {
    setRestoringId(account.id);
    setError("");
    try {
      // The parent removes the row (and closes the modal when it was the last one).
      await onRestore(account);
    } catch (reason) {
      console.error("No se pudo restaurar la cuenta", reason);
      setError(readableAppError(reason, `No pudimos restaurar ${account.name}.`));
    } finally {
      setRestoringId(null);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="modal goal-modal goal-history-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="archived-accounts-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">HISTORIAL</p>
            <h3 id="archived-accounts-modal-title">Cuentas eliminadas</h3>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={onClose}
            aria-label="Cerrar cuentas eliminadas"
          >
            <X />
          </button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {accounts.length ? (
          <div className="goal-history-list">
            {accounts.map((account) => (
              <article className="goal-history-row archived-account-row" key={account.id}>
                <span
                  className="account-icon"
                  style={{ color: account.color, background: `${account.color}18` }}
                  aria-hidden="true"
                >
                  <Landmark />
                </span>
                <div className="goal-history-copy">
                  <b>{account.name}</b>
                  <div className="goal-history-meta">
                    <small>{archivedAccountKindLabel(account.kind)}</small>
                    {account.deactivated_at && (
                      <time dateTime={account.deactivated_at}>
                        Eliminada el {goalEntryDate.format(new Date(account.deactivated_at))}
                      </time>
                    )}
                  </div>
                </div>
                <strong>{money.format(accountBalance(account, transactions))}</strong>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => void restore(account)}
                  disabled={restoringId !== null}
                >
                  {restoringId === account.id ? "Restaurando…" : "Restaurar"}
                </button>
              </article>
            ))}
          </div>
        ) : (
          <EmptyState text="No tienes cuentas eliminadas." />
        )}
      </section>
    </div>
  );
}

function SavingsWithdrawModal({
  userId,
  goal,
  accounts,
  transactions,
  savingsAccountIds,
  onClose,
  onSave,
}: {
  userId: string;
  goal: FinancialGoal;
  accounts: Account[];
  transactions: Transaction[];
  savingsAccountIds: Set<string>;
  onClose: () => void;
  onSave: (input: {
    goal_id: string;
    account_id: string;
    amount: number;
    occurred_on: string;
    note: string | null;
  }) => Promise<void>;
}) {
  const pocket = accounts.find((account) => account.id === goal.linked_account_id);
  const pocketBalance = pocket ? accountBalance(pocket, transactions) : 0;
  const destinationAccounts = accounts.filter(
    (account) =>
      account.id !== goal.linked_account_id && !savingsAccountIds.has(account.id),
  );
  const { draft, patchDraft, clearDraft, discardDraft } = useFormDraft(
    userId,
    `savings-withdraw:${goal.id}`,
    {
      accountId: destinationAccounts[0]?.id || "",
      amount: null as number | null,
      date: todayIso,
      note: "",
    },
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useModalBehavior(onClose);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (
      !draft.accountId ||
      draft.amount === null ||
      draft.amount <= 0 ||
      draft.amount > pocketBalance
    )
      return;
    setBusy(true);
    setError("");
    try {
      await onSave({
        goal_id: goal.id,
        account_id: draft.accountId,
        amount: draft.amount,
        occurred_on: draft.date,
        note: draft.note.trim() || null,
      });
      clearDraft();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No pudimos retirar el dinero del ahorro.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="modal goal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="savings-withdraw-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">RETIRO DEL AHORRO</p>
            <h3 id="savings-withdraw-modal-title">Retirar dinero · {goal.name}</h3>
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
            <small>Disponible en el bolsillo</small>
            <b>{money.format(pocketBalance)}</b>
          </div>
        </div>
        <form className="transaction-form" onSubmit={submit}>
          <label>
            Cuenta de destino
            <span className="select-wrap">
              <select
                value={draft.accountId}
                onChange={(event) => patchDraft("accountId", event.target.value)}
                required
              >
                {destinationAccounts.map((account) => (
                  <option key={account.id} value={account.id}>{account.name}</option>
                ))}
              </select>
              <ChevronDown />
            </span>
          </label>
          <label>
            Monto a retirar
            <MoneyInput
              min={1}
              max={pocketBalance}
              value={draft.amount}
              onValueChange={(value) => patchDraft("amount", value)}
              placeholder="$ 0"
              required
              autoFocus
            />
          </label>
          <label>
            Fecha del retiro
            <input
              type="date"
              value={draft.date}
              onChange={(event) => patchDraft("date", event.target.value)}
              required
            />
          </label>
          <label>
            Descripción opcional
            <input
              maxLength={300}
              value={draft.note}
              onChange={(event) => patchDraft("note", event.target.value)}
              placeholder="Ej. Compra o emergencia"
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="draft-form-actions">
            <button
              type="button"
              className="draft-discard-button"
              onClick={discardDraft}
              disabled={busy}
            >
              Descartar
            </button>
            <button
              className="primary-button"
              disabled={
                busy ||
                !draft.accountId ||
                draft.amount === null ||
                draft.amount <= 0 ||
                draft.amount > pocketBalance
              }
            >
              {busy ? "Retirando…" : "Retirar dinero"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function GoalEditModal({
  userId,
  goal,
  contacts,
  onClose,
  onSave,
}: {
  userId: string;
  goal: FinancialGoal;
  contacts: FinancialContact[];
  onClose: () => void;
  onSave: (
    goal: FinancialGoal,
    input: Partial<FinancialGoal>,
  ) => Promise<void>;
}) {
  const { draft, patchDraft, clearDraft, discardDraft } = useFormDraft(
    userId,
    `goal-edit:${goal.id}`,
    {
      name: goal.name,
      target: goal.target_amount as number | null,
      planned: goal.planned_amount as number | null,
      principal: (goal.principal_amount ?? null) as number | null,
      dueDate: goal.due_date || "",
      status: goal.status || ("active" as NonNullable<FinancialGoal["status"]>),
      contactId: goal.counterparty_contact_id || "",
      color: goal.color,
    },
  );
  const [busy, setBusy] = useState(false);
  useModalBehavior(onClose);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (
      draft.target === null ||
      draft.target <= 0 ||
      draft.planned === null ||
      draft.planned < 0
    )
      return;
    setBusy(true);
    try {
      await onSave(goal, {
        name: draft.name.trim(),
        target_amount: draft.target,
        planned_amount: draft.planned,
        principal_amount: draft.principal,
        due_date: draft.dueDate || null,
        status: draft.status,
        counterparty_contact_id: draft.contactId || null,
        color: draft.color,
      });
      clearDraft();
    } finally {
      setBusy(false);
    }
  }
  return (
    <div
      className="modal-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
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
              {planKindLabel(goal.kind)}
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
              value={draft.name}
              onChange={(event) => patchDraft("name", event.target.value)}
              required
            />
          </label>
          <label>
            Valor total de la meta
            <MoneyInput
              min={1}
              value={draft.target}
              onValueChange={(value) => patchDraft("target", value)}
              required
            />
          </label>
          <label>
            {goal.kind === "installment"
              ? "Valor normal de cada cuota"
              : "Ahorro sugerido por aporte"}
            <MoneyInput
              min={0}
              value={draft.planned}
              onValueChange={(value) => patchDraft("planned", value)}
              required
            />
          </label>
          <label>
            Color
            <input
              className="color-input"
              type="color"
              value={draft.color}
              onChange={(event) => patchDraft("color", event.target.value)}
            />
          </label>
          <div className="form-grid">
            <label>
              Contraparte
              <span className="select-wrap">
                <select value={draft.contactId} onChange={(event) => patchDraft("contactId", event.target.value)}>
                  <option value="">Sin contraparte</option>
                  {contacts.map((contact) => <option key={contact.id} value={contact.id}>{contact.name}</option>)}
                </select>
                <ChevronDown />
              </span>
            </label>
            <label>
              Estado
              <span className="select-wrap">
                <select value={draft.status} onChange={(event) => patchDraft("status", event.target.value as NonNullable<FinancialGoal["status"]>)}>
                  <option value="active">Activo</option>
                  <option value="paused">Pausado</option>
                  <option value="completed">Completado</option>
                  <option value="cancelled">Cancelado</option>
                </select>
                <ChevronDown />
              </span>
            </label>
          </div>
          <div className="form-grid">
            <label>
              Principal opcional
              <MoneyInput min={0} value={draft.principal} onValueChange={(value) => patchDraft("principal", value)} />
            </label>
            <label>
              Fecha límite
              <input type="date" value={draft.dueDate} onChange={(event) => patchDraft("dueDate", event.target.value)} />
            </label>
          </div>
          <div className="draft-form-actions">
            <button
              type="button"
              className="draft-discard-button"
              onClick={discardDraft}
              disabled={busy}
            >
              Descartar
            </button>
            <button
              className="primary-button"
              disabled={
                busy ||
                draft.target === null ||
                draft.target <= 0 ||
                draft.planned === null ||
                draft.planned < 0
              }
            >
              {busy ? "Guardando…" : "Guardar objetivo"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function GoalCreateModal({
  userId,
  contacts,
  onCreateContact,
  onClose,
  onSave,
}: {
  userId: string;
  contacts: FinancialContact[];
  onCreateContact: (input: { name: string; email?: string | null }) => Promise<FinancialContact>;
  onClose: () => void;
  onSave: (input: NewFinancialGoalInput) => Promise<void>;
}) {
  const { draft, patchDraft, clearDraft, discardDraft } = useFormDraft(
    userId,
    "goal-create",
    {
      name: "",
      kind: "savings" as FinancialGoal["kind"],
      target: null as number | null,
      planned: null as number | null,
      principal: null as number | null,
      dueDate: "",
      status: "active" as NonNullable<FinancialGoal["status"]>,
      contactId: "",
      newContactName: "",
      newContactEmail: "",
      color: "#3ce28b",
    },
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useModalBehavior(onClose);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (
      !draft.name.trim() ||
      draft.target === null ||
      draft.target <= 0 ||
      draft.planned === null ||
      draft.planned < 0
    )
      return;
    setBusy(true);
    setError("");
    try {
      let contactId = draft.contactId || null;
      if (!contactId && draft.newContactName.trim()) {
        contactId = (
          await onCreateContact({
            name: draft.newContactName,
            email: draft.newContactEmail || null,
          })
        ).id;
      }
      await onSave({
        name: draft.name.trim(),
        kind: draft.kind,
        target_amount: draft.target,
        planned_amount: draft.planned,
        principal_amount: draft.principal,
        due_date: draft.dueDate || null,
        status: draft.status,
        counterparty_contact_id: contactId,
        color: draft.color,
      });
      clearDraft();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "No pudimos crear la meta.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="modal goal-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="goal-create-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">NUEVO PLAN</p>
            <h3 id="goal-create-modal-title">Crear plan financiero</h3>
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
              value={draft.name}
              onChange={(event) => patchDraft("name", event.target.value)}
              placeholder="Ej. Fondo de emergencia"
              required
            />
          </label>
          <label>
            Tipo
            <span className="select-wrap">
              <select
                value={draft.kind}
                onChange={(event) =>
                  patchDraft(
                    "kind",
                    event.target.value as FinancialGoal["kind"],
                  )
                }
              >
                <option value="savings">Plan de ahorro</option>
                <option value="installment">Plan de cuotas</option>
                <option value="purchase_installments">Compra a cuotas</option>
                <option value="loan_receivable">Préstamo por cobrar</option>
                <option value="debt_payable">Deuda por pagar</option>
                <option value="custom">Personalizado</option>
              </select>
              <ChevronDown />
            </span>
          </label>
          <div className="form-grid">
            <label>
              Contraparte registrada
              <span className="select-wrap">
                <select
                  value={draft.contactId}
                  onChange={(event) => patchDraft("contactId", event.target.value)}
                >
                  <option value="">Sin contraparte</option>
                  {contacts.map((contact) => (
                    <option key={contact.id} value={contact.id}>{contact.name}</option>
                  ))}
                </select>
                <ChevronDown />
              </span>
            </label>
            <label>
              O invitar por nombre
              <input
                maxLength={100}
                value={draft.newContactName}
                onChange={(event) => patchDraft("newContactName", event.target.value)}
                placeholder="Nombre de la persona"
                disabled={Boolean(draft.contactId)}
              />
            </label>
          </div>
          {draft.newContactName && !draft.contactId && (
            <label>
              Correo opcional
              <input
                type="email"
                value={draft.newContactEmail}
                onChange={(event) => patchDraft("newContactEmail", event.target.value)}
              />
            </label>
          )}
          <label>
            Valor total
            <MoneyInput
              min={1}
              value={draft.target}
              onValueChange={(value) => patchDraft("target", value)}
              required
            />
          </label>
          <div className="form-grid">
            <label>
              Principal opcional
              <MoneyInput
                min={0}
                value={draft.principal}
                onValueChange={(value) => patchDraft("principal", value)}
              />
            </label>
            <label>
              Fecha límite
              <input
                type="date"
                value={draft.dueDate}
                onChange={(event) => patchDraft("dueDate", event.target.value)}
              />
            </label>
          </div>
          <label>
            Estado
            <span className="select-wrap">
              <select
                value={draft.status}
                onChange={(event) =>
                  patchDraft("status", event.target.value as NonNullable<FinancialGoal["status"]>)
                }
              >
                <option value="active">Activo</option>
                <option value="paused">Pausado</option>
                <option value="completed">Completado</option>
                <option value="cancelled">Cancelado</option>
              </select>
              <ChevronDown />
            </span>
          </label>
          <label>
            {draft.kind === "installment"
              ? "Valor normal de cada cuota"
              : "Ahorro sugerido por aporte"}
            <MoneyInput
              min={0}
              value={draft.planned}
              onValueChange={(value) => patchDraft("planned", value)}
              required
            />
          </label>
          <label>
            Color
            <input
              className="color-input"
              type="color"
              value={draft.color}
              onChange={(event) => patchDraft("color", event.target.value)}
            />
          </label>
          {error && <p className="form-error">{error}</p>}
          <div className="draft-form-actions">
            <button
              type="button"
              className="draft-discard-button"
              onClick={discardDraft}
              disabled={busy}
            >
              Descartar
            </button>
            <button
              className="primary-button"
              disabled={
                busy ||
                !draft.name.trim() ||
                draft.target === null ||
                draft.target <= 0 ||
                draft.planned === null ||
                draft.planned < 0
              }
            >
              {busy ? "Creando…" : "Crear plan"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function SharedGroupModal({ userId, contacts, onClose, onSave }: {
  userId: string;
  contacts: FinancialContact[];
  onClose: () => void;
  onSave: (input: { name: string; description: string | null; contactIds: string[]; guestNames: string[] }) => Promise<void>;
}) {
  const { draft, patchDraft, clearDraft, discardDraft } = useFormDraft(userId, "shared-group", { name: "", description: "", contactIds: [] as string[], guests: "" });
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useModalBehavior(onClose);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.name.trim()) return;
    setBusy(true); setError("");
    try {
      await onSave({
        name: draft.name.trim(),
        description: draft.description.trim() || null,
        contactIds: draft.contactIds,
        guestNames: draft.guests.split(/[\n,]/).map((name) => name.trim()).filter(Boolean),
      });
      clearDraft();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No pudimos crear el grupo."); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal shared-modal" role="dialog" aria-modal="true" aria-labelledby="shared-group-title">
      <div className="modal-header"><div><p className="eyebrow">NUEVO GRUPO</p><h3 id="shared-group-title">Crear gasto compartido</h3></div><button type="button" className="icon-button" onClick={onClose}><X /></button></div>
      <form className="transaction-form" onSubmit={submit}>
        <label>Nombre<input maxLength={100} value={draft.name} onChange={(event) => patchDraft("name", event.target.value)} required /></label>
        <label>Descripción<textarea value={draft.description} onChange={(event) => patchDraft("description", event.target.value)} /></label>
        {contacts.length > 0 && (
          <fieldset className="member-picker">
            <legend>Contactos registrados</legend>
            {contacts.map((contact) => (
              <label key={contact.id}>
                <input
                  type="checkbox"
                  checked={draft.contactIds.includes(contact.id)}
                  onChange={(event) =>
                    patchDraft(
                      "contactIds",
                      event.target.checked
                        ? [...draft.contactIds, contact.id]
                        : draft.contactIds.filter((id) => id !== contact.id),
                    )
                  }
                />
                <span className="member-picker-check" aria-hidden="true">
                  <CheckCircle2 size={17} />
                </span>
                <span className="member-picker-copy">
                  <b>{contact.name}</b>
                  {contact.email && <small>{contact.email}</small>}
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <label>Invitados por nombre<textarea value={draft.guests} onChange={(event) => patchDraft("guests", event.target.value)} placeholder="Un nombre por línea o separados por coma" /></label>
        {error && <p className="form-error">{error}</p>}
        <div className="draft-form-actions"><button type="button" className="draft-discard-button" onClick={discardDraft}>Descartar</button><button className="primary-button" disabled={busy || !draft.name.trim()}>{busy ? "Creando…" : "Crear grupo"}</button></div>
      </form>
    </section>
  </div>;
}

function SharedExpenseModal({ userId, members, accounts, transactions, onClose, onSave }: {
  userId: string;
  members: SharedGroupMember[];
  accounts: Account[];
  transactions: Transaction[];
  onClose: () => void;
  onSave: (input: { expense: Pick<SharedExpense, "title" | "description" | "amount" | "occurred_on" | "split_method" | "metadata">; allocations: Array<{ member_id: string; allocation_value: number }>; initialPayment: Pick<SharedExpensePayment, "member_id" | "amount" | "paid_on" | "note"> | null; paidFromAccountId: string | null }) => Promise<void>;
}) {
  const defaultPayer = members.find((member) => member.role === "admin")?.id || members[0]?.id || "";
  const { draft, patchDraft, clearDraft, discardDraft } = useFormDraft(userId, "shared-expense", { title: "", description: "", amount: null as number | null, date: todayIso, method: "equal" as SharedSplitMethod, values: {} as Record<string, number | null>, payerId: defaultPayer, accountId: accounts[0]?.id || "" });
  const [receiptFile, setReceiptFile] = useState<File | null>(null), [busy, setBusy] = useState(false), [error, setError] = useState("");
  useModalBehavior(onClose);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.title.trim() || !draft.amount || !members.length) return;
    if (draft.payerId && !draft.accountId) { setError("Selecciona la cuenta desde la que se pagó el gasto."); return; }
    const allocations = members.map((member) => ({ member_id: member.id, allocation_value: draft.method === "equal" ? 1 : draft.values[member.id] || 0 }));
    const allocationTotal = allocations.reduce((sum, item) => sum + item.allocation_value, 0);
    if (draft.method !== "equal" && allocations.some((item) => item.allocation_value < 0)) return;
    if (draft.method === "percentage" && Math.abs(allocationTotal - 100) > 0.001) {
      setError("Los porcentajes deben sumar exactamente 100%.");
      return;
    }
    if (draft.method === "fixed" && Math.abs(allocationTotal - draft.amount) > 0.001) {
      setError("Los valores fijos deben sumar exactamente el total del gasto.");
      return;
    }
    if (draft.method === "shares" && allocationTotal <= 0) {
      setError("Añade al menos una participación mayor que cero.");
      return;
    }
    setBusy(true); setError("");
    try {
      await onSave({
        expense: {
          title: draft.title.trim(),
          description: draft.description.trim() || null,
          amount: draft.amount,
          occurred_on: draft.date,
          split_method: draft.method,
          metadata: {
            ...(receiptFile ? { receipt_name: receiptFile.name, receipt_pending: true } : {}),
            payer_member_id: draft.payerId || null,
            payment_pending: !draft.payerId,
          },
        },
        allocations,
        initialPayment: draft.payerId
          ? {
              member_id: draft.payerId,
              amount: draft.amount,
              paid_on: draft.date,
              note: "Pago inicial del gasto",
            }
          : null,
        paidFromAccountId: draft.payerId ? draft.accountId : null,
      });
      clearDraft();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "No pudimos crear el gasto."); }
    finally { setBusy(false); }
  }
  return <div className="modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal shared-modal" role="dialog" aria-modal="true" aria-labelledby="shared-expense-title">
    <div className="modal-header"><div><p className="eyebrow">NUEVO GASTO</p><h3 id="shared-expense-title">Registrar gasto compartido</h3></div><button type="button" className="icon-button" onClick={onClose}><X /></button></div>
    <form className="transaction-form" onSubmit={submit}>
      <label>Concepto<input value={draft.title} onChange={(event) => patchDraft("title", event.target.value)} required /></label>
      <div className="form-grid"><label>Total<MoneyInput min={1} value={draft.amount} onValueChange={(value) => patchDraft("amount", value)} required /></label><label>Fecha<input type="date" value={draft.date} onChange={(event) => patchDraft("date", event.target.value)} required /></label></div>
      <label>Quién pagó el gasto<span className="select-wrap"><select value={draft.payerId} onChange={(event) => patchDraft("payerId", event.target.value)}><option value="">Pendiente: nadie ha pagado</option>{members.map((member) => <option key={member.id} value={member.id}>{member.display_name}</option>)}</select><ChevronDown /></span><small>{draft.payerId ? "Registraremos el total como pagado por esta persona." : "El gasto quedará pendiente de pago al comercio."}</small></label>
      {draft.payerId && <label>El dinero salió de<span className="select-wrap"><select value={draft.accountId} onChange={(event) => patchDraft("accountId", event.target.value)} required><option value="">Selecciona una cuenta</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name} · {money.format(accountBalance(account, transactions))}</option>)}</select><ChevronDown /></span><small>Se creará un solo egreso. Los pagos entre participantes no descontarán dinero otra vez.</small></label>}
      <label>Repartición<span className="select-wrap"><select value={draft.method} onChange={(event) => patchDraft("method", event.target.value as SharedSplitMethod)}><option value="equal">Partes iguales</option><option value="percentage">Porcentaje</option><option value="shares">Participaciones</option><option value="fixed">Valores fijos</option></select><ChevronDown /></span></label>
      {draft.method !== "equal" && <div className="allocation-grid">{members.map((member) => <label key={member.id}>{member.display_name}{draft.method === "fixed" ? <MoneyInput min={0} value={draft.values[member.id] ?? null} onValueChange={(value) => patchDraft("values", { ...draft.values, [member.id]: value })} /> : <input type="number" min="0" step="0.01" value={draft.values[member.id] ?? ""} onChange={(event) => patchDraft("values", { ...draft.values, [member.id]: Number(event.target.value) })} />}</label>)}</div>}
      <label>Descripción<textarea value={draft.description} onChange={(event) => patchDraft("description", event.target.value)} /></label>
      <label className="shared-receipt">Comprobante opcional<input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setReceiptFile(event.target.files?.[0] || null)} /><small>{receiptFile ? receiptFile.name : "No se guarda en borradores."}</small></label>
      {error && <p className="form-error">{error}</p>}
      <div className="draft-form-actions"><button type="button" className="draft-discard-button" onClick={discardDraft}>Descartar</button><button className="primary-button" disabled={busy || !draft.title.trim() || !draft.amount}>{busy ? "Guardando…" : "Guardar gasto"}</button></div>
    </form>
  </section></div>;
}

function SharedPaymentModal({ userId, ledger, editing, onClose, onSave }: { userId: string; ledger: SharedLedger; editing?: SharedExpensePayment; onClose: () => void; onSave: (input: Pick<SharedExpensePayment, "expense_id" | "member_id" | "amount" | "paid_on" | "note">, existing?: SharedExpensePayment) => Promise<void> }) {
  const { draft, patchDraft, clearDraft, discardDraft } = useFormDraft(userId, `shared-payment:${editing?.id || "new"}`, { expenseId: editing?.expense_id || ledger.expenses[0]?.id || "", memberId: editing?.member_id || ledger.members[0]?.id || "", amount: editing?.amount ?? (null as number | null), date: editing?.paid_on || todayIso, note: editing?.note || "" });
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useModalBehavior(onClose);
  async function submit(event: React.FormEvent) { event.preventDefault(); if (!draft.expenseId || !draft.memberId || !draft.amount) return; setBusy(true); setError(""); try { await onSave({ expense_id: draft.expenseId, member_id: draft.memberId, amount: draft.amount, paid_on: draft.date, note: draft.note.trim() || null }, editing); clearDraft(); } catch (reason) { setError(readableAppError(reason, "No pudimos guardar el aporte.")); } finally { setBusy(false); } }
  return <div className="modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal shared-modal"><div className="modal-header"><div><p className="eyebrow">{editing ? "EDITAR APORTE" : "APORTE REAL"}</p><h3>{editing ? "Corregir aporte registrado" : "Registrar pago parcial"}</h3></div><button type="button" className="icon-button" onClick={onClose}><X /></button></div><form className="transaction-form" onSubmit={submit}>
    <label>Gasto<span className="select-wrap"><select value={draft.expenseId} onChange={(event) => patchDraft("expenseId", event.target.value)}>{ledger.expenses.map((expense) => <option key={expense.id} value={expense.id}>{expense.title}</option>)}</select><ChevronDown /></span></label>
    <label>Participante<span className="select-wrap"><select value={draft.memberId} onChange={(event) => patchDraft("memberId", event.target.value)}>{ledger.members.map((member) => <option key={member.id} value={member.id}>{member.display_name}</option>)}</select><ChevronDown /></span></label>
    <div className="form-grid"><label>Monto<MoneyInput min={1} value={draft.amount} onValueChange={(value) => patchDraft("amount", value)} /></label><label>Fecha<input type="date" value={draft.date} onChange={(event) => patchDraft("date", event.target.value)} /></label></div><label>Nota<textarea value={draft.note} onChange={(event) => patchDraft("note", event.target.value)} /></label>{error && <p className="form-error" role="alert">{error}</p>}
    <div className="draft-form-actions"><button type="button" className="draft-discard-button" onClick={editing ? onClose : discardDraft}>{editing ? "Cancelar" : "Descartar"}</button><button className="primary-button" disabled={busy || !draft.amount || !draft.expenseId}>{busy ? "Guardando…" : editing ? "Guardar cambios" : "Guardar aporte"}</button></div>
  </form></section></div>;
}

function SharedSettlementModal({ userId, members, onClose, onSave }: { userId: string; members: SharedGroupMember[]; onClose: () => void; onSave: (input: Pick<SharedSettlement, "expense_id" | "from_member_id" | "to_member_id" | "amount" | "settled_on" | "note">) => Promise<void> }) {
  const { draft, patchDraft, clearDraft, discardDraft } = useFormDraft(userId, "shared-settlement", { from: members[1]?.id || members[0]?.id || "", to: members[0]?.id || "", amount: null as number | null, date: todayIso, note: "" });
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  useModalBehavior(onClose);
  async function submit(event: React.FormEvent) { event.preventDefault(); if (!draft.from || !draft.to || draft.from === draft.to || !draft.amount) return; setBusy(true); setError(""); try { await onSave({ expense_id: null, from_member_id: draft.from, to_member_id: draft.to, amount: draft.amount, settled_on: draft.date, note: draft.note.trim() || null }); clearDraft(); } catch (reason) { setError(readableAppError(reason, "No pudimos registrar el pago entre personas.")); } finally { setBusy(false); } }
  return <div className="modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal shared-modal"><div className="modal-header"><div><p className="eyebrow">LIQUIDACIÓN</p><h3>Pago entre personas</h3></div><button type="button" className="icon-button" onClick={onClose}><X /></button></div><form className="transaction-form" onSubmit={submit}>
    <div className="form-grid"><label>Quién paga<span className="select-wrap"><select value={draft.from} onChange={(event) => patchDraft("from", event.target.value)}>{members.map((member) => <option key={member.id} value={member.id}>{member.display_name}</option>)}</select><ChevronDown /></span></label><label>Quién recibe<span className="select-wrap"><select value={draft.to} onChange={(event) => patchDraft("to", event.target.value)}>{members.map((member) => <option key={member.id} value={member.id}>{member.display_name}</option>)}</select><ChevronDown /></span></label></div>
    <div className="form-grid"><label>Monto<MoneyInput min={1} value={draft.amount} onValueChange={(value) => patchDraft("amount", value)} /></label><label>Fecha<input type="date" value={draft.date} onChange={(event) => patchDraft("date", event.target.value)} /></label></div><label>Nota<textarea value={draft.note} onChange={(event) => patchDraft("note", event.target.value)} /></label>{error && <p className="form-error" role="alert">{error}</p>}
    <div className="draft-form-actions"><button type="button" className="draft-discard-button" onClick={discardDraft}>Descartar</button><button className="primary-button" disabled={busy || !draft.amount || draft.from === draft.to}>{busy ? "Guardando…" : "Registrar pago"}</button></div>
  </form></section></div>;
}

function CapitalTransferModal({
  userId,
  fromAccount,
  accounts,
  transactions,
  onClose,
  onSave,
}: {
  userId: string;
  fromAccount?: Account;
  accounts: Account[];
  transactions: Transaction[];
  onClose: () => void;
  onSave: (input: {
    from_account_id: string;
    to_account_id: string;
    amount: number;
    occurred_on: string;
    note: string | null;
  }) => Promise<void>;
}) {
  const initialSource = fromAccount?.id || accounts[0]?.id || "";
  const { draft, patchDraft, clearDraft, discardDraft } = useFormDraft(
    userId,
    `capital-transfer:${fromAccount?.id || "general"}`,
    { source: initialSource, destination: accounts.find((item) => item.id !== initialSource)?.id || "", amount: null as number | null, date: todayIso, note: "" },
  );
  const selectedSource = fromAccount || accounts.find((item) => item.id === draft.source);
  const destinations = accounts.filter((item) => item.id !== selectedSource?.id);
  const [busy, setBusy] = useState(false), [error, setError] = useState("");
  const available = selectedSource ? accountBalance(selectedSource, transactions) : 0;
  useModalBehavior(onClose);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedSource || !draft.destination || !draft.amount || draft.amount <= 0) return;
    if (draft.amount > available) {
      setError(`Capital disponible: ${money.format(available)}.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSave({
        from_account_id: selectedSource.id,
        to_account_id: draft.destination,
        amount: draft.amount,
        occurred_on: draft.date,
        note: draft.note.trim() || null,
      });
      clearDraft();
    } catch (reason) {
      setError(readableAppError(reason, "No pudimos distribuir el capital."));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="modal-backdrop" onPointerDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="modal" role="dialog" aria-modal="true" aria-labelledby="capital-transfer-title">
        <div className="modal-header">
          <div><p className="eyebrow">TRASLADO INTERNO</p><h3 id="capital-transfer-title">{fromAccount ? `Mover dinero desde ${fromAccount.name}` : "Pasar dinero entre cuentas"}</h3></div>
          <button type="button" className="icon-button" onClick={onClose}><X /></button>
        </div>
        <div className="capital-available"><span>Disponible en {selectedSource?.name || "la cuenta"}</span><b>{money.format(available)}</b></div>
        <form className="transaction-form" onSubmit={submit}>
          {!fromAccount && <label>Cuenta de origen<span className="select-wrap"><select value={draft.source} onChange={(event) => { const source = event.target.value; patchDraft("source", source); patchDraft("destination", accounts.find((item) => item.id !== source)?.id || ""); }}><option value="">Selecciona una cuenta</option>{accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select><ChevronDown /></span></label>}
          <label>Cuenta de destino<span className="select-wrap"><select value={draft.destination} onChange={(event) => patchDraft("destination", event.target.value)}>{destinations.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}</select><ChevronDown /></span></label>
          <div className="form-grid"><label>Monto<MoneyInput min={1} value={draft.amount} onValueChange={(value) => patchDraft("amount", value)} /></label><label>Fecha<input type="date" value={draft.date} onChange={(event) => patchDraft("date", event.target.value)} /></label></div>
          <label>Nota opcional<textarea value={draft.note} onChange={(event) => patchDraft("note", event.target.value)} /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="draft-form-actions"><button type="button" className="draft-discard-button" onClick={discardDraft}>Descartar</button><button className="primary-button" disabled={busy || !selectedSource || !draft.destination || !draft.amount}>{busy ? "Moviendo…" : "Pasar dinero"}</button></div>
        </form>
      </section>
    </div>
  );
}

function AccountModal({
  userId,
  account,
  archivedAccounts,
  onClose,
  onSave,
  onRestoreArchived,
}: {
  userId: string;
  account?: Account;
  archivedAccounts: ArchivedAccount[];
  onClose: () => void;
  onSave: (
    input: Pick<Account, "name" | "kind" | "opening_balance" | "color">,
    existing?: Account,
  ) => Promise<void>;
  onRestoreArchived: (archived: ArchivedAccount) => Promise<void>;
}) {
  const { draft, patchDraft, clearDraft, discardDraft } = useFormDraft(
    userId,
    `account:${account?.id || "new"}`,
    {
      name: account?.name || "",
      kind: account?.kind || ("bank" as Account["kind"]),
      opening: (account?.opening_balance ?? 0) as number | null,
      color: account?.color || "#3ce28b",
    },
  );
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    // Removed account whose name blocks this one: unique(user_id, name) includes inactive rows.
    [archivedConflict, setArchivedConflict] = useState<ArchivedAccount | null>(null);
  useModalBehavior(onClose);
  function findArchivedByName(name: string) {
    return archivedAccounts.find((item) => item.name.trim() === name) ?? null;
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (draft.opening === null) return;
    const name = draft.name.trim();
    setError("");
    setArchivedConflict(null);
    const renaming = !account || account.name.trim() !== name;
    const conflict = renaming ? findArchivedByName(name) : null;
    if (conflict) {
      setArchivedConflict(conflict);
      return;
    }
    setBusy(true);
    try {
      await onSave(
        {
          name,
          kind: draft.kind,
          opening_balance: draft.opening,
          color: draft.color,
        },
        account,
      );
      clearDraft();
    } catch (reason) {
      console.error("No se pudo guardar la cuenta", reason);
      const lateConflict =
        (reason as { code?: string } | null)?.code === "23505"
          ? findArchivedByName(name)
          : null;
      if (lateConflict) setArchivedConflict(lateConflict);
      else setError(readableAppError(reason, "No pudimos guardar la cuenta."));
    } finally {
      setBusy(false);
    }
  }
  async function restoreConflict() {
    if (!archivedConflict) return;
    setBusy(true);
    setError("");
    try {
      await onRestoreArchived(archivedConflict);
      clearDraft();
    } catch (reason) {
      console.error("No se pudo restaurar la cuenta", reason);
      setError(readableAppError(reason, "No pudimos restaurar la cuenta."));
      setBusy(false);
    }
  }
  return (
    <div
      className="modal-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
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
              value={draft.name}
              onChange={(event) => {
                setArchivedConflict(null);
                patchDraft("name", event.target.value);
              }}
              placeholder="Ej. Ahorros"
              required
            />
          </label>
          <label>
            Tipo
            <span className="select-wrap">
              <select
                value={draft.kind}
                onChange={(event) =>
                  patchDraft("kind", event.target.value as Account["kind"])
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
              value={draft.opening}
              onValueChange={(value) => patchDraft("opening", value)}
              required
            />
          </label>
          <label>
            Color
            <input
              className="color-input"
              type="color"
              value={draft.color}
              onChange={(event) => patchDraft("color", event.target.value)}
            />
          </label>
          {archivedConflict && (
            <div className="archived-name-conflict" role="alert">
              {account ? (
                <p>
                  Ya tienes una cuenta eliminada llamada{" "}
                  <b>{archivedConflict.name}</b>. Usa otro nombre o restáurala
                  desde Cuentas eliminadas.
                </p>
              ) : (
                <>
                  <p>
                    Ya tienes una cuenta eliminada llamada{" "}
                    <b>{archivedConflict.name}</b>.
                  </p>
                  <button
                    type="button"
                    className="secondary-button"
                    onClick={() => void restoreConflict()}
                    disabled={busy}
                  >
                    <History size={16} /> {busy ? "Restaurando…" : "Restaurarla"}
                  </button>
                </>
              )}
            </div>
          )}
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="draft-form-actions">
            <button
              type="button"
              className="draft-discard-button"
              onClick={discardDraft}
              disabled={busy}
            >
              Descartar
            </button>
            <button
              className="primary-button"
              disabled={busy || draft.opening === null}
            >
              {busy
                ? "Guardando…"
                : account
                  ? "Guardar cambios"
                  : "Crear cuenta"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

function readableAuthError(reason: unknown, fallback: string) {
  const message = (reason as { message?: string } | null)?.message || "";
  if (/should be different/i.test(message))
    return "La nueva contraseña debe ser diferente a la actual.";
  if (/weak|at least|should contain/i.test(message))
    return "La contraseña es muy débil: usa al menos 8 caracteres con letras y números.";
  if (/already (been )?registered|already exists/i.test(message))
    return "Ese correo ya está registrado en otra cuenta.";
  if (/invalid.*email|email.*invalid/i.test(message))
    return "El correo no es válido.";
  if (/rate limit|too many|security purposes/i.test(message))
    return "Demasiados intentos seguidos. Espera unos minutos e inténtalo de nuevo.";
  if (/reauthentication|recent login/i.test(message))
    return "Por seguridad, cierra sesión, vuelve a entrar e inténtalo de nuevo.";
  return readableAppError(reason, fallback);
}

const PHONE_PATTERN = /^\+?[0-9 ()-]{7,20}$/;

function ProfileModal({
  demoMode,
  email,
  profile,
  fallbackName,
  onClose,
  onProfileSaved,
}: {
  demoMode: boolean;
  email: string;
  profile: UserProfile | null;
  fallbackName: string;
  onClose: () => void;
  onProfileSaved: (profile: UserProfile) => void;
}) {
  useModalBehavior(onClose);
  const [name, setName] = useState(profile?.display_name || fallbackName),
    [phone, setPhone] = useState(profile?.phone || ""),
    [newEmail, setNewEmail] = useState(email),
    [infoBusy, setInfoBusy] = useState(false),
    [infoError, setInfoError] = useState(""),
    [infoMessage, setInfoMessage] = useState("");
  const [password, setPassword] = useState(""),
    [confirmPassword, setConfirmPassword] = useState(""),
    [showPassword, setShowPassword] = useState(false),
    [passwordBusy, setPasswordBusy] = useState(false),
    [passwordError, setPasswordError] = useState(""),
    [passwordMessage, setPasswordMessage] = useState("");

  const trimmedName = name.trim();
  const trimmedPhone = phone.trim();
  const trimmedEmail = newEmail.trim().toLowerCase();
  const emailChanged = !demoMode && trimmedEmail !== email.trim().toLowerCase();
  const infoChanged =
    trimmedName !== (profile?.display_name || fallbackName) ||
    trimmedPhone !== (profile?.phone || "") ||
    emailChanged;

  async function saveInfo(event: React.FormEvent) {
    event.preventDefault();
    setInfoError("");
    setInfoMessage("");
    if (!trimmedName) {
      setInfoError("Escribe tu nombre.");
      return;
    }
    if (trimmedPhone && !PHONE_PATTERN.test(trimmedPhone)) {
      setInfoError("El teléfono solo puede tener números, espacios, guiones, paréntesis y un + inicial (7 a 20 caracteres).");
      return;
    }
    setInfoBusy(true);
    try {
      const nextPhone = trimmedPhone || null;
      if (demoMode || !profile) {
        onProfileSaved({
          id: profile?.id || "demo-owner",
          role: profile?.role || "owner",
          display_name: trimmedName,
          phone: nextPhone,
        });
      } else if (
        trimmedName !== profile.display_name ||
        nextPhone !== (profile.phone || null)
      ) {
        onProfileSaved(
          await updateOwnProfile({ display_name: trimmedName, phone: nextPhone }),
        );
      }
      if (emailChanged) {
        await requestEmailChange(trimmedEmail);
        setInfoMessage(
          `Te enviamos enlaces de confirmación a ${email} y a ${trimmedEmail}. El correo cambiará cuando confirmes en ambos.`,
        );
      } else {
        setInfoMessage("Información personal actualizada.");
      }
    } catch (reason) {
      console.error("No se pudo actualizar el perfil", reason);
      const code = (reason as { code?: string } | null)?.code;
      setInfoError(
        code === "42703"
          ? "Falta aplicar la migración de perfiles editables en Supabase (npm run db:migrate)."
          : readableAuthError(reason, "No pudimos guardar tu información."),
      );
    } finally {
      setInfoBusy(false);
    }
  }

  async function savePassword(event: React.FormEvent) {
    event.preventDefault();
    setPasswordError("");
    setPasswordMessage("");
    if (password.length < 8 || !/[a-z]/i.test(password) || !/\d/.test(password)) {
      setPasswordError("Usa al menos 8 caracteres, con letras y números.");
      return;
    }
    if (password !== confirmPassword) {
      setPasswordError("Las contraseñas no coinciden.");
      return;
    }
    setPasswordBusy(true);
    try {
      await changeOwnPassword(password);
      setPassword("");
      setConfirmPassword("");
      setPasswordMessage("Contraseña actualizada.");
    } catch (reason) {
      console.error("No se pudo cambiar la contraseña", reason);
      setPasswordError(readableAuthError(reason, "No pudimos cambiar la contraseña."));
    } finally {
      setPasswordBusy(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="modal profile-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
      >
        <div className="modal-header">
          <div>
            <p className="eyebrow">MI PERFIL</p>
            <h3 id="profile-modal-title">Información personal</h3>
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
        <form className="transaction-form" onSubmit={saveInfo}>
          <label>
            Nombre
            <input
              maxLength={80}
              value={name}
              onChange={(event) => setName(event.target.value)}
              autoComplete="name"
              required
            />
          </label>
          <label>
            Teléfono <small className="profile-optional">(opcional)</small>
            <input
              type="tel"
              inputMode="tel"
              maxLength={20}
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              autoComplete="tel"
              placeholder="+57 300 000 0000"
            />
          </label>
          {!demoMode && (
            <label>
              Correo electrónico
              <input
                type="email"
                value={newEmail}
                onChange={(event) => setNewEmail(event.target.value)}
                autoComplete="email"
                required
              />
              {emailChanged && (
                <small className="profile-field-hint">
                  Para cambiar el correo tendrás que confirmarlo desde tu correo actual y desde el nuevo.
                </small>
              )}
            </label>
          )}
          {infoError && <p className="form-error" role="alert">{infoError}</p>}
          {infoMessage && <p className="security-inline-message" role="status">{infoMessage}</p>}
          <button className="primary-button" disabled={infoBusy || !infoChanged}>
            {infoBusy ? "Guardando…" : "Guardar cambios"}
          </button>
        </form>
        {!demoMode && (
          <form className="transaction-form profile-password-form" onSubmit={savePassword}>
            <div>
              <p className="eyebrow">SEGURIDAD</p>
              <h4>Cambiar contraseña</h4>
            </div>
            <label>
              Nueva contraseña
              <span className="password-field">
                <input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  autoComplete="new-password"
                  minLength={8}
                  placeholder="Mínimo 8 caracteres"
                  required
                />
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setShowPassword((current) => !current)}
                  aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </span>
            </label>
            <label>
              Confirmar contraseña
              <input
                type={showPassword ? "text" : "password"}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </label>
            {passwordError && <p className="form-error" role="alert">{passwordError}</p>}
            {passwordMessage && <p className="security-inline-message" role="status">{passwordMessage}</p>}
            <button className="primary-button" disabled={passwordBusy || !password}>
              {passwordBusy ? "Actualizando…" : "Cambiar contraseña"}
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

export default App;
