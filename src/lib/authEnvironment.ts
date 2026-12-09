/**
 * Auth-Laufzeitumgebung (Security-Härtung).
 *
 * - Normale Top-Level-Produktionsdomain: Standard-Storage (localStorage), Session bleibt erhalten.
 * - Lovable-Preview-/Dev-Host ODER eingebetteter Frame: ausschließlich isolierter
 *   In-Memory-Storage, keine persistente Session, keine automatische Token-Erneuerung,
 *   kein Admin-Zugang.
 *
 * Es gibt bewusst KEINE origin-übergreifende Token-Weitergabe (kein postMessage-Broker).
 */

export const LOVABLE_PREVIEW_ZONES = [
  "lovable.app",
  "lovable.dev",
  "lovableproject.com",
  "lovableproject-dev.com",
  "gpt-eng.com",
  "gptengineer.run",
  "gptengineer.app",
] as const;

export type AuthRestrictionReason = "embedded" | "preview-host";

export interface AuthRuntime {
  restricted: boolean;
  reasons: AuthRestrictionReason[];
}

export interface AuthStorage {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
}

export const isLovablePreviewHost = (hostname: string): boolean => {
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!host) return false;
  return LOVABLE_PREVIEW_ZONES.some((zone) => host === zone || host.endsWith("." + zone));
};

/** Nicht ermittelbar (z. B. cross-origin-Zugriff verweigert) zählt als eingebettet. */
export const isEmbeddedFrame = (win: Pick<Window, "self" | "top">): boolean => {
  try {
    return win.self !== win.top;
  } catch {
    return true;
  }
};

export const detectAuthRuntime = (
  win: (Pick<Window, "self" | "top"> & { location: { hostname: string } }) | undefined =
    typeof window === "undefined" ? undefined : window,
): AuthRuntime => {
  if (!win) return { restricted: false, reasons: [] };
  const reasons: AuthRestrictionReason[] = [];
  if (isEmbeddedFrame(win)) reasons.push("embedded");
  let hostname = "";
  try {
    hostname = win.location.hostname;
  } catch {
    hostname = "";
  }
  if (isLovablePreviewHost(hostname)) reasons.push("preview-host");
  return { restricted: reasons.length > 0, reasons };
};

/** Admin-Login und Admin-Datenansichten sind auf Previews/eingebetteten Frames gesperrt. */
export const isAdminAccessBlocked = (runtime: AuthRuntime = detectAuthRuntime()): boolean =>
  runtime.restricted;

/** Isolierter Speicher: lebt nur in dieser Seiteninstanz, nie auf Platte, nie geteilt. */
export const createMemoryStorage = (): AuthStorage => {
  const data = new Map<string, string>();
  return {
    getItem: (key) => (data.has(key) ? (data.get(key) as string) : null),
    setItem: (key, value) => {
      data.set(key, String(value));
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
};

/**
 * localStorage mit sicherer Behandlung von blockiertem Storage (Privatmodus,
 * Cookie-Sperre): Fehler führen nie zu einem Absturz; Werte, die nicht geschrieben
 * werden können, bleiben nur für diese Seiteninstanz im Speicher.
 */
export const createSafeBrowserStorage = (
  getBackend: () => Storage | undefined = () => window.localStorage,
): AuthStorage => {
  const fallback = createMemoryStorage();
  const backend = (): Storage | undefined => {
    try {
      return getBackend();
    } catch {
      return undefined;
    }
  };
  return {
    getItem: (key) => {
      try {
        const value = backend()?.getItem(key);
        if (value !== null && value !== undefined) return value;
      } catch {
        // blockiert
      }
      return fallback.getItem(key);
    },
    setItem: (key, value) => {
      try {
        const store = backend();
        if (store) {
          store.setItem(key, value);
          fallback.removeItem(key);
          return;
        }
      } catch {
        // blockiert oder voll
      }
      fallback.setItem(key, value);
    },
    removeItem: (key) => {
      fallback.removeItem(key);
      try {
        backend()?.removeItem(key);
      } catch {
        // blockiert
      }
    },
  };
};

const STALE_SESSION_KEY = /^sb-.+-auth-token(?:\.\d+|-code-verifier|-user)?$/;

/**
 * Entfernt alte lokale Session-Kopien – ausschließlich auf Lovable-Preview-Hosts,
 * deren Speicher von der Produktionsdomain getrennt ist. Die Werte werden dabei
 * weder gelesen noch verwendet. Produktive Sessions bleiben unberührt.
 */
export const purgeStalePreviewSessions = (getBackend: () => Storage | undefined): number => {
  let removed = 0;
  try {
    const store = getBackend();
    if (!store) return 0;
    const keys: string[] = [];
    for (let i = 0; i < store.length; i += 1) {
      const key = store.key(i);
      if (key && STALE_SESSION_KEY.test(key)) keys.push(key);
    }
    for (const key of keys) {
      store.removeItem(key);
      removed += 1;
    }
  } catch {
    // blockiert – nichts zu tun, der Speicher wird ohnehin nicht gelesen
  }
  return removed;
};

export interface ResolvedAuthOptions {
  storage: AuthStorage;
  persistSession: boolean;
  autoRefreshToken: boolean;
  detectSessionInUrl: boolean;
}

export const resolveAuthOptions = (
  runtime: AuthRuntime = detectAuthRuntime(),
  getBackend: () => Storage | undefined = () =>
    typeof window === "undefined" ? undefined : window.localStorage,
): ResolvedAuthOptions => {
  if (runtime.restricted) {
    if (runtime.reasons.includes("preview-host")) purgeStalePreviewSessions(getBackend);
    return {
      storage: createMemoryStorage(),
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    };
  }
  return {
    storage: createSafeBrowserStorage(getBackend),
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  };
};
