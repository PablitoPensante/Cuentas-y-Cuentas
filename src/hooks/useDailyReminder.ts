import { useCallback, useEffect, useRef, useState } from "react";

const DEFAULT_HOUR = "20:00";
const REMINDER_TEXT =
  "Revisa si te falta registrar algún ingreso o egreso de hoy";

type ReminderPreferences = {
  enabled: boolean;
  hour: string;
  lastShownDate?: string;
};

export type NotificationPermissionState =
  | NotificationPermission
  | "unsupported";

export type DailyReminderController = {
  enabled: boolean;
  hour: string;
  permission: NotificationPermissionState;
  notice: string;
  setEnabled: (enabled: boolean) => void;
  setHour: (hour: string) => void;
  requestPermission: () => Promise<void>;
  dismissNotice: () => void;
};

function storageKey(userId: string) {
  return `mis-cuentas:daily-reminder:${userId}`;
}

function readPreferences(userId: string | null): ReminderPreferences {
  if (!userId) return { enabled: false, hour: DEFAULT_HOUR };
  try {
    const stored = JSON.parse(
      localStorage.getItem(storageKey(userId)) || "null",
    ) as Partial<ReminderPreferences> | null;
    return {
      enabled: Boolean(stored?.enabled),
      hour: /^([01]\d|2[0-3]):[0-5]\d$/.test(stored?.hour || "")
        ? stored!.hour!
        : DEFAULT_HOUR,
      lastShownDate: stored?.lastShownDate,
    };
  } catch {
    return { enabled: false, hour: DEFAULT_HOUR };
  }
}

function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function permissionState(): NotificationPermissionState {
  return "Notification" in window ? Notification.permission : "unsupported";
}

export function useDailyReminder(
  userId: string | null,
): DailyReminderController {
  const [preferences, setPreferences] = useState<ReminderPreferences>(() =>
      readPreferences(userId),
    ),
    [permission, setPermission] =
      useState<NotificationPermissionState>(permissionState),
    [notice, setNotice] = useState("");
  const activeUserRef = useRef(userId);

  useEffect(() => {
    activeUserRef.current = userId;
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setPreferences(readPreferences(userId));
      setPermission(permissionState());
      setNotice("");
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const savePreferences = useCallback(
    (update: (current: ReminderPreferences) => ReminderPreferences) => {
      if (!userId) return;
      setPreferences((current) => {
        const next = update(current);
        localStorage.setItem(storageKey(userId), JSON.stringify(next));
        return next;
      });
    },
    [userId],
  );

  const setEnabled = useCallback(
    (enabled: boolean) => {
      savePreferences((current) => ({ ...current, enabled }));
    },
    [savePreferences],
  );

  const setHour = useCallback(
    (hour: string) => {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hour)) return;
      savePreferences((current) => ({ ...current, hour }));
    },
    [savePreferences],
  );

  const requestPermission = useCallback(async () => {
    if (!("Notification" in window)) {
      setPermission("unsupported");
      setNotice(
        "Este navegador no admite notificaciones. El recordatorio aparecerá dentro de la aplicación.",
      );
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result === "denied")
        setNotice(
          "Las notificaciones están bloqueadas. El recordatorio aparecerá dentro de la aplicación.",
        );
    } catch {
      setNotice(
        "No se pudo solicitar el permiso. El recordatorio aparecerá dentro de la aplicación.",
      );
    }
  }, []);

  useEffect(() => {
    if (!userId || !preferences.enabled) return;
    const activeUserId = userId;
    let timerId: number | undefined;
    let active = true;

    function showReminderIfDue() {
      if (!active || activeUserRef.current !== activeUserId) return;
      const current = readPreferences(activeUserId);
      if (!current.enabled) return;
      const now = new Date();
      const [hours, minutes] = current.hour.split(":").map(Number);
      const due = new Date(now);
      due.setHours(hours, minutes, 0, 0);
      const today = localDateKey(now);
      if (now < due || current.lastShownDate === today) return;

      const next = { ...current, lastShownDate: today };
      localStorage.setItem(storageKey(activeUserId), JSON.stringify(next));
      setPreferences(next);

      if ("Notification" in window && Notification.permission === "granted") {
        try {
          const notification = new Notification("Mis cuentas", {
            body: REMINDER_TEXT,
            icon: `${import.meta.env.BASE_URL}pwa-192.png`,
            tag: `mis-cuentas-daily-${activeUserId}-${today}`,
          });
          notification.onclick = () => {
            window.focus();
            notification.close();
          };
        } catch {
          setNotice(REMINDER_TEXT);
        }
      } else {
        setNotice(REMINDER_TEXT);
      }
    }

    function scheduleNextCheck() {
      window.clearTimeout(timerId);
      showReminderIfDue();
      const now = new Date();
      const current = readPreferences(activeUserId);
      const [hours, minutes] = current.hour.split(":").map(Number);
      const nextCheck = new Date(now);
      nextCheck.setHours(hours, minutes, 0, 0);
      if (nextCheck <= now) nextCheck.setDate(nextCheck.getDate() + 1);
      timerId = window.setTimeout(
        scheduleNextCheck,
        Math.max(1000, nextCheck.getTime() - now.getTime()),
      );
    }

    function handleVisibilityChange() {
      if (document.visibilityState === "visible") {
        setPermission(permissionState());
        scheduleNextCheck();
      }
    }

    function handleFocus() {
      setPermission(permissionState());
      scheduleNextCheck();
    }

    scheduleNextCheck();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);
    return () => {
      active = false;
      window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [preferences.enabled, preferences.hour, userId]);

  return {
    enabled: preferences.enabled,
    hour: preferences.hour,
    permission,
    notice,
    setEnabled,
    setHour,
    requestPermission,
    dismissNotice: () => setNotice(""),
  };
}
