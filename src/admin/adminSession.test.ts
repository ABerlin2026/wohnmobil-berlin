import { QueryClient } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ signOut: vi.fn(), getSession: vi.fn() }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth } }));

import {
  ACTIVE_TENANT_KEY,
  LOGOUT_FAILED_MESSAGE,
  LOGOUT_PENDING_KEY,
  __resetAdminSessionForTests,
  adminSignOut,
  getAdminSessionState,
} from "./adminSession";

const seeded = () => {
  const queryClient = new QueryClient();
  queryClient.setQueryData(["customers"], [{ id: "1", name: "Vertraulich" }]);
  return queryClient;
};

describe("adminSignOut", () => {
  beforeEach(() => {
    __resetAdminSessionForTests();
    auth.signOut.mockReset();
    auth.getSession.mockReset();
    window.sessionStorage.clear();
    window.localStorage.clear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("sperrt und leert Daten sofort – noch bevor der Server antwortet", async () => {
    const queryClient = seeded();
    let release!: (value: { error: null }) => void;
    auth.signOut.mockReturnValue(new Promise((resolve) => (release = resolve)));
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });

    const run = adminSignOut(queryClient);
    await Promise.resolve();
    expect(getAdminSessionState().status).toBe("pending");
    expect(queryClient.getQueryData(["customers"])).toBeUndefined();

    release({ error: null });
    await expect(run).resolves.toBe(true);
  });

  it("Supabase-Fehler: kein Erfolg, Ansicht bleibt gesperrt, Daten sind geleert", async () => {
    const queryClient = seeded();
    window.localStorage.setItem(ACTIVE_TENANT_KEY, "tenant-1");
    auth.signOut.mockResolvedValue({ error: { message: "network", status: 0 } });
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "u" } } }, error: null });

    await expect(adminSignOut(queryClient)).resolves.toBe(false);
    expect(getAdminSessionState()).toEqual({ status: "failed", message: LOGOUT_FAILED_MESSAGE });
    expect(queryClient.getQueryData(["customers"])).toBeUndefined();
    expect(window.sessionStorage.getItem(LOGOUT_PENDING_KEY)).toBe("1");
  });

  it("geworfene Ausnahme wird wie ein Fehlschlag behandelt", async () => {
    auth.signOut.mockRejectedValue(new TypeError("Failed to fetch"));
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "u" } } }, error: null });
    await expect(adminSignOut(seeded())).resolves.toBe(false);
    expect(getAdminSessionState().status).toBe("failed");
  });

  it("fehlerfreier Aufruf, aber Sitzung noch vorhanden: kein Erfolg", async () => {
    auth.signOut.mockResolvedValue({ error: null });
    auth.getSession.mockResolvedValue({ data: { session: { user: { id: "u" } } }, error: null });
    await expect(adminSignOut(seeded())).resolves.toBe(false);
    expect(getAdminSessionState().status).toBe("failed");
  });

  it("erneuter Versuch nach Fehlschlag führt zur bestätigten Abmeldung", async () => {
    const queryClient = seeded();
    window.localStorage.setItem(ACTIVE_TENANT_KEY, "tenant-1");
    auth.signOut.mockResolvedValueOnce({ error: { message: "network" } });
    auth.getSession.mockResolvedValueOnce({ data: { session: { user: { id: "u" } } }, error: null });
    await adminSignOut(queryClient);

    auth.signOut.mockResolvedValueOnce({ error: null });
    auth.getSession.mockResolvedValueOnce({ data: { session: null }, error: null });
    await expect(adminSignOut(queryClient)).resolves.toBe(true);

    expect(getAdminSessionState().status).toBe("signedOut");
    expect(window.sessionStorage.getItem(LOGOUT_PENDING_KEY)).toBeNull();
    expect(window.localStorage.getItem(ACTIVE_TENANT_KEY)).toBeNull();
    expect(auth.signOut).toHaveBeenCalledTimes(2);
  });

  it("bleibt nach einem Neuladen gesperrt, solange die Abmeldung offen ist", async () => {
    window.sessionStorage.setItem(LOGOUT_PENDING_KEY, "1");
    vi.resetModules();
    const fresh = await import("./adminSession");
    expect(fresh.getAdminSessionState().status).toBe("failed");
  });
});
