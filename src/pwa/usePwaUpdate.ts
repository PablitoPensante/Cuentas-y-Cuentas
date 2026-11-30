import { useEffect, useRef, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import {
  prepareForPwaUpdate,
  publishPwaUpdateSignal,
  subscribeToPwaUpdateSignals,
} from "./updateCoordinator";

const UPDATE_INTERVAL_MS = 60 * 60 * 1000;
const REMIND_LATER_MS = 30 * 60 * 1000;

export function usePwaUpdate() {
  const registration = useRef<ServiceWorkerRegistration | null>(null);
  const [externalUpdate, setExternalUpdate] = useState(false),
    [dismissed, setDismissed] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    immediate: true,
    onRegisteredSW(_serviceWorkerUrl, currentRegistration) {
      registration.current = currentRegistration ?? null;
    },
    onRegisterError(reason) {
      console.error("No se pudo registrar la PWA", reason);
    },
  });

  useEffect(
    () =>
      subscribeToPwaUpdateSignals((signal) => {
        if (signal === "update-available" || signal === "update-started") {
          setExternalUpdate(true);
          if (signal === "update-started") setDismissed(false);
        }
      }),
    [],
  );

  useEffect(() => {
    if (needRefresh) publishPwaUpdateSignal("update-available");
  }, [needRefresh]);

  useEffect(() => {
    const check = () => {
      if (document.visibilityState === "visible")
        void registration.current?.update();
    };
    const interval = window.setInterval(check, UPDATE_INTERVAL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  async function updateNow() {
    setBusy(true);
    setError("");
    try {
      if (!(await prepareForPwaUpdate())) {
        setError("La actualización fue pausada para proteger cambios sin guardar.");
        return;
      }
      publishPwaUpdateSignal("update-started");
      await updateServiceWorker(true);
    } catch (reason) {
      console.error("No se pudo activar la nueva versión", reason);
      setError("No se pudo actualizar. Inténtalo de nuevo cuando tengas conexión.");
    } finally {
      setBusy(false);
    }
  }

  function updateLater() {
    setDismissed(true);
    setError("");
    publishPwaUpdateSignal("update-deferred");
    window.setTimeout(() => setDismissed(false), REMIND_LATER_MS);
  }

  return {
    visible: (needRefresh || externalUpdate) && !dismissed,
    busy,
    error,
    updateNow,
    updateLater,
  };
}
