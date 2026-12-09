/**
 * @vitest-environment jsdom
 * @vitest-environment-options { "url": "https://id-preview--6cffc0ba-9a96-47bb-8fe3-1d7b925d8490.lovable.app/admin/login" }
 */
import { describe, expect, it, vi } from "vitest";

const createClient = vi.hoisted(() => vi.fn(() => ({})));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

describe("Supabase-Client auf einem Lovable-Preview-Host", () => {
  it("überträgt kein Token per postMessage und belebt keine alte Sitzung wieder", async () => {
    expect(window.location.hostname).toContain("lovable.app");
    const KEY = "sb-testref-auth-token";
    window.localStorage.setItem(KEY, JSON.stringify({ access_token: "alt", refresh_token: "alt" }));

    const postSelf = vi.spyOn(window, "postMessage");
    const postParent = vi.spyOn(window.parent, "postMessage");
    const addListener = vi.spyOn(window, "addEventListener");
    const read = vi.spyOn(Storage.prototype, "getItem");

    await import("@/integrations/supabase/client");

    expect(createClient).toHaveBeenCalledTimes(1);
    const auth = (createClient.mock.calls[0] as unknown[])[2] as {
      auth: {
        persistSession: boolean;
        autoRefreshToken: boolean;
        detectSessionInUrl: boolean;
        storage: { getItem: (k: string) => unknown; setItem: (k: string, v: string) => unknown; removeItem: (k: string) => unknown };
      };
    };
    expect(auth.auth.persistSession).toBe(false);
    expect(auth.auth.autoRefreshToken).toBe(false);
    expect(auth.auth.detectSessionInUrl).toBe(false);

    // Lesen, Schreiben und Entfernen wie es die Auth-Bibliothek tut
    expect(await auth.auth.storage.getItem(KEY)).toBeNull();
    await auth.auth.storage.setItem(KEY, "neu");
    await auth.auth.storage.removeItem(KEY);
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(postSelf).not.toHaveBeenCalled();
    expect(postParent).not.toHaveBeenCalled();
    expect(addListener.mock.calls.some(([type]) => type === "message")).toBe(false);
    // die alte lokale Kopie wurde nie gelesen ...
    expect(read.mock.calls.some(([key]) => key === KEY)).toBe(false);
    read.mockRestore();
    // ... und nichts wurde dauerhaft gespeichert
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });
});
