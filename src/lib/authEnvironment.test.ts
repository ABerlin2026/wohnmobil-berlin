import { describe, expect, it, vi } from "vitest";
import {
  createMemoryStorage,
  createSafeBrowserStorage,
  detectAuthRuntime,
  isAdminAccessBlocked,
  isEmbeddedFrame,
  isLovablePreviewHost,
  resolveAuthOptions,
} from "./authEnvironment";

const fakeStorage = (initial: Record<string, string> = {}) => {
  const data = new Map(Object.entries(initial));
  const api = {
    get length() {
      return data.size;
    },
    key: (i: number) => [...data.keys()][i] ?? null,
    getItem: vi.fn((k: string) => (data.has(k) ? data.get(k)! : null)),
    setItem: vi.fn((k: string, v: string) => void data.set(k, v)),
    removeItem: vi.fn((k: string) => void data.delete(k)),
    clear: () => data.clear(),
  };
  return { api: api as unknown as Storage, data, spies: api };
};

const topLevel = (hostname: string) => {
  const win = { location: { hostname } } as { location: { hostname: string }; self: unknown; top: unknown };
  win.self = win;
  win.top = win;
  return win as never;
};

describe("Host-Erkennung", () => {
  it.each([
    "id-preview--6cffc0ba-9a96-47bb-8fe3-1d7b925d8490.lovable.app",
    "id-preview-1--6cffc0ba-9a96-47bb-8fe3-1d7b925d8490.lovable.app",
    "preview--wohnmobil-berlin.lovable.app",
    "wohnmobil-berlin.lovable.app",
    "6cffc0ba-9a96-47bb-8fe3-1d7b925d8490.lovableproject.com",
    "x.lovableproject-dev.com",
    "lovable.dev",
    "a.gpt-eng.com",
    "a.gptengineer.run",
    "LOVABLE.APP.",
  ])("%s gilt als Lovable-Preview-/Dev-Host", (host) => {
    expect(isLovablePreviewHost(host)).toBe(true);
  });

  it.each([
    "wohnmobil-berlin.de",
    "www.wohnmobil-berlin.de",
    "localhost",
    "127.0.0.1",
    "notlovable.app",
    "lovable.app.evil.example",
    "",
  ])("%s gilt nicht als Preview-Host", (host) => {
    expect(isLovablePreviewHost(host)).toBe(false);
  });
});

describe("Frame-Erkennung", () => {
  it("Top-Level-Fenster ist nicht eingebettet", () => {
    const win = {} as { self: unknown; top: unknown };
    win.self = win;
    win.top = win;
    expect(isEmbeddedFrame(win as never)).toBe(false);
  });

  it("abweichendes top-Fenster ist eingebettet", () => {
    const win = { top: {} } as { self: unknown; top: unknown };
    win.self = win;
    expect(isEmbeddedFrame(win as never)).toBe(true);
  });

  it("verweigerter Zugriff auf top zählt als eingebettet", () => {
    const win = {
      get self() {
        return this;
      },
      get top(): never {
        throw new Error("SecurityError");
      },
    };
    expect(isEmbeddedFrame(win as never)).toBe(true);
  });
});

describe("Auth-Optionen je Umgebung", () => {
  it("Produktionsdomain im Top-Level: persistente Session, Erneuerung an, Admin erlaubt", () => {
    const runtime = detectAuthRuntime(topLevel("wohnmobil-berlin.de"));
    expect(runtime).toEqual({ restricted: false, reasons: [] });
    expect(isAdminAccessBlocked(runtime)).toBe(false);
    const { api, data } = fakeStorage({ "sb-prod-auth-token": "bestehende-sitzung" });
    const options = resolveAuthOptions(runtime, () => api);
    expect(options.persistSession).toBe(true);
    expect(options.autoRefreshToken).toBe(true);
    // bestehende produktive Sitzung bleibt erhalten und lesbar
    expect(options.storage.getItem("sb-prod-auth-token")).toBe("bestehende-sitzung");
    expect(data.has("sb-prod-auth-token")).toBe(true);
  });

  it("lokale Entwicklung (localhost, Top-Level) bleibt nutzbar", () => {
    const runtime = detectAuthRuntime(topLevel("localhost"));
    expect(isAdminAccessBlocked(runtime)).toBe(false);
    expect(resolveAuthOptions(runtime, () => fakeStorage().api).persistSession).toBe(true);
  });

  it("Preview-Host: nur Arbeitsspeicher, keine Persistenz, keine Erneuerung, Admin gesperrt", () => {
    const runtime = detectAuthRuntime(topLevel("id-preview--abc.lovable.app"));
    expect(runtime.reasons).toEqual(["preview-host"]);
    expect(isAdminAccessBlocked(runtime)).toBe(true);
    const { api, data, spies } = fakeStorage({ "sb-old-auth-token": "alte-kopie", "admin-sidebar-collapsed": "1" });
    const options = resolveAuthOptions(runtime, () => api);
    expect(options.persistSession).toBe(false);
    expect(options.autoRefreshToken).toBe(false);
    expect(options.detectSessionInUrl).toBe(false);
    // alte lokale Kopie wird nie gelesen und nie wiederbelebt
    expect(options.storage.getItem("sb-old-auth-token")).toBeNull();
    expect(spies.getItem).not.toHaveBeenCalled();
    // ... sondern entfernt; fremde Schlüssel bleiben
    expect(data.has("sb-old-auth-token")).toBe(false);
    expect(data.get("admin-sidebar-collapsed")).toBe("1");
    // Schreiben landet nur im isolierten Speicher
    options.storage.setItem("sb-old-auth-token", "neu");
    expect(spies.setItem).not.toHaveBeenCalled();
    expect(options.storage.getItem("sb-old-auth-token")).toBe("neu");
  });

  it("eingebettete Produktionsdomain: gesperrt, vorhandene produktive Sitzung wird nicht gelöscht", () => {
    const win = { location: { hostname: "wohnmobil-berlin.de" }, top: {} } as never as { self: unknown };
    win.self = win;
    const runtime = detectAuthRuntime(win as never);
    expect(runtime.reasons).toEqual(["embedded"]);
    const { api, data, spies } = fakeStorage({ "sb-prod-auth-token": "bestehende-sitzung" });
    const options = resolveAuthOptions(runtime, () => api);
    expect(options.persistSession).toBe(false);
    expect(options.autoRefreshToken).toBe(false);
    expect(options.storage.getItem("sb-prod-auth-token")).toBeNull();
    expect(spies.getItem).not.toHaveBeenCalled();
    expect(data.get("sb-prod-auth-token")).toBe("bestehende-sitzung");
  });

  it("zwei In-Memory-Speicher sind voneinander isoliert", () => {
    const a = createMemoryStorage();
    const b = createMemoryStorage();
    a.setItem("k", "v");
    expect(b.getItem("k")).toBeNull();
    a.removeItem("k");
    expect(a.getItem("k")).toBeNull();
  });
});

describe("blockierter Browser-Storage", () => {
  it("wirft nicht und behält Werte für die Seiteninstanz", () => {
    const storage = createSafeBrowserStorage(() => {
      throw new Error("SecurityError: storage blocked");
    });
    expect(storage.getItem("k")).toBeNull();
    expect(() => storage.setItem("k", "v")).not.toThrow();
    expect(storage.getItem("k")).toBe("v");
    expect(() => storage.removeItem("k")).not.toThrow();
    expect(storage.getItem("k")).toBeNull();
  });

  it("fängt Fehler einzelner Zugriffe ab (z. B. Speicher voll)", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    const storage = createSafeBrowserStorage(() => broken);
    expect(() => storage.setItem("k", "v")).not.toThrow();
    expect(storage.getItem("k")).toBe("v");
    expect(() => storage.removeItem("k")).not.toThrow();
  });
});
