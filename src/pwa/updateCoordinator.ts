export const PWA_BEFORE_UPDATE_EVENT = "cuentas:pwa-before-update";

const CHANNEL_NAME = "cuentas-pwa-updates";
const STORAGE_KEY = "cuentas:pwa-update-signal";
const source = crypto.randomUUID();

export type PwaUpdateSignal =
  | "update-available"
  | "update-deferred"
  | "update-started";

type SignalMessage = {
  type: PwaUpdateSignal;
  source: string;
  sentAt: number;
};

export type BeforePwaUpdateDetail = {
  waitUntil: (work: Promise<unknown>) => void;
};

type BeforeUpdateHandler = () => void | Promise<void>;
const beforeUpdateHandlers = new Set<BeforeUpdateHandler>();

export function registerBeforePwaUpdate(handler: BeforeUpdateHandler) {
  beforeUpdateHandlers.add(handler);
  return () => beforeUpdateHandlers.delete(handler);
}

export async function prepareForPwaUpdate() {
  const pending: Promise<unknown>[] = [];
  const event = new CustomEvent<BeforePwaUpdateDetail>(PWA_BEFORE_UPDATE_EVENT, {
    cancelable: true,
    detail: {
      waitUntil(work) {
        pending.push(Promise.resolve(work));
      },
    },
  });
  const accepted = window.dispatchEvent(event);
  if (!accepted) return false;

  for (const handler of beforeUpdateHandlers)
    pending.push(Promise.resolve().then(handler));

  const results = await Promise.allSettled(pending);
  return results.every((result) => result.status === "fulfilled");
}

export function publishPwaUpdateSignal(type: PwaUpdateSignal) {
  const message: SignalMessage = { type, source, sentAt: Date.now() };
  if ("BroadcastChannel" in window) {
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channel.postMessage(message);
    channel.close();
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(message));
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // BroadcastChannel remains the preferred coordination path.
  }
}

export function subscribeToPwaUpdateSignals(
  listener: (signal: PwaUpdateSignal) => void,
) {
  const channel =
    "BroadcastChannel" in window ? new BroadcastChannel(CHANNEL_NAME) : null;
  const receive = (message: SignalMessage) => {
    if (message.source !== source) listener(message.type);
  };
  if (channel)
    channel.onmessage = (event: MessageEvent<SignalMessage>) =>
      receive(event.data);

  const onStorage = (event: StorageEvent) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      receive(JSON.parse(event.newValue) as SignalMessage);
    } catch {
      // Ignore malformed data from unrelated scripts.
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    channel?.close();
    window.removeEventListener("storage", onStorage);
  };
}
