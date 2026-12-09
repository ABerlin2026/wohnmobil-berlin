/**
 * @vitest-environment jsdom
 * @vitest-environment-options { "url": "https://wohnmobil-berlin.de/admin/login" }
 */
import { describe, expect, it, vi } from "vitest";

const createClient = vi.hoisted(() => vi.fn(() => ({})));
vi.mock("@supabase/supabase-js", () => ({ createClient }));

describe("Supabase-Client auf der Produktionsdomain (Top-Level)", () => {
  it("nutzt den normalen Speicher, behält bestehende Sitzungen und sendet kein postMessage", async () => {
    expect(window.location.hostname).toBe("wohnmobil-berlin.de");
    const KEY = "sb-testref-auth-token";
    window.localStorage.setItem(KEY, "bestehende-sitzung");
    const postSelf = vi.spyOn(window, "postMessage");
    const postParent = vi.spyOn(window.parent, "postMessage");

    await import("@/integrations/supabase/client");

    const options = (createClient.mock.calls[0] as unknown[])[2] as {
      auth: { persistSession: boolean; autoRefreshToken: boolean; storage: { getItem: (k: string) => unknown; setItem: (k: string, v: string) => unknown } };
    };
    expect(options.auth.persistSession).toBe(true);
    expect(options.auth.autoRefreshToken).toBe(true);
    expect(options.auth.storage.getItem(KEY)).toBe("bestehende-sitzung");
    options.auth.storage.setItem(KEY, "erneuert");
    expect(window.localStorage.getItem(KEY)).toBe("erneuert");
    expect(postSelf).not.toHaveBeenCalled();
    expect(postParent).not.toHaveBeenCalled();
  });
});
