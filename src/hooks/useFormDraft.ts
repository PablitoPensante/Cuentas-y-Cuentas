import { useCallback, useState } from "react";

const DRAFT_VERSION = "v1";

function draftKey(userId: string, formId: string) {
  return `mis-cuentas:draft:${DRAFT_VERSION}:${userId}:${formId}`;
}

function readDraft<T>(userId: string, formId: string, fallback: T): T {
  try {
    const stored = localStorage.getItem(draftKey(userId, formId));
    return stored ? ({ ...fallback, ...JSON.parse(stored) } as T) : fallback;
  } catch {
    return fallback;
  }
}

export function useFormDraft<T extends object>(
  userId: string,
  formId: string,
  initialValue: T,
) {
  const [draft, setDraftState] = useState<T>(() =>
    readDraft(userId, formId, initialValue),
  );

  const setDraft = useCallback(
    (update: T | ((current: T) => T)) => {
      setDraftState((current) => {
        const next =
          typeof update === "function"
            ? (update as (current: T) => T)(current)
            : update;
        localStorage.setItem(draftKey(userId, formId), JSON.stringify(next));
        return next;
      });
    },
    [formId, userId],
  );

  const patchDraft = useCallback(
    <K extends keyof T>(field: K, value: T[K]) => {
      setDraft((current) => ({ ...current, [field]: value }));
    },
    [setDraft],
  );

  const clearDraft = useCallback(() => {
    localStorage.removeItem(draftKey(userId, formId));
  }, [formId, userId]);

  const discardDraft = useCallback(() => {
    localStorage.removeItem(draftKey(userId, formId));
    setDraftState(initialValue);
  }, [formId, initialValue, userId]);

  return { draft, setDraft, patchDraft, clearDraft, discardDraft };
}
