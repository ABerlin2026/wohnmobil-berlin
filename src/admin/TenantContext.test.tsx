import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Result = { data: unknown; error: null };
const mocks = vi.hoisted(() => ({
  authCallback: null as null | ((event: string, session: unknown) => void),
  getSession: vi.fn(),
  results: {} as Record<string, Promise<Result>>,
}));

vi.mock("@/integrations/supabase/client", () => {
  const builder = (table: string) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      order: () => chain,
      then: (resolve: (value: Result) => unknown, reject: (reason: unknown) => unknown) =>
        mocks.results[table].then(resolve, reject),
    };
    return chain;
  };
  return {
    supabase: {
      from: (table: string) => builder(table),
      auth: {
        getSession: mocks.getSession,
        onAuthStateChange: (cb: (event: string, session: unknown) => void) => {
          mocks.authCallback = cb;
          return { data: { subscription: { unsubscribe: () => {} } } };
        },
      },
    },
  };
});

import { TenantProvider, useTenant } from "./TenantContext";

const Probe = () => {
  const { session, tenant, role, loading } = useTenant();
  return (
    <p data-testid="probe">
      {loading ? "lädt" : "fertig"}|{session ? "angemeldet" : "abgemeldet"}|{tenant?.name ?? "kein-mandant"}|{role ?? "keine-rolle"}
    </p>
  );
};

const session = { user: { id: "user-1" } };
const tenantRow = { id: "t1", name: "Testmandant", slug: "wohnmobil-berlin" };

describe("TenantProvider – verspätete Antworten", () => {
  beforeEach(() => {
    mocks.authCallback = null;
    mocks.getSession.mockReset();
    window.localStorage.clear();
  });

  it("zeigt Mandantendaten im Normalfall an", async () => {
    mocks.getSession.mockResolvedValue({ data: { session }, error: null });
    mocks.results = {
      user_roles: Promise.resolve({ data: [], error: null }),
      tenant_members: Promise.resolve({ data: [{ tenant_id: "t1", role: "tenant_admin" }], error: null }),
      tenants: Promise.resolve({ data: [tenantRow], error: null }),
    };
    render(<TenantProvider><Probe /></TenantProvider>);
    await waitFor(() => expect(screen.getByTestId("probe")).toHaveTextContent("fertig|angemeldet|Testmandant"));
  });

  it("eine Antwort, die erst nach der Abmeldung eintrifft, blendet keine Daten wieder ein", async () => {
    mocks.getSession.mockResolvedValue({ data: { session }, error: null });
    let releaseTenants!: (value: Result) => void;
    mocks.results = {
      user_roles: Promise.resolve({ data: [{ role: "admin" }], error: null }),
      tenant_members: Promise.resolve({ data: [{ tenant_id: "t1", role: "tenant_admin" }], error: null }),
      tenants: new Promise<Result>((resolve) => (releaseTenants = resolve)),
    };
    render(<TenantProvider><Probe /></TenantProvider>);
    await waitFor(() => expect(mocks.authCallback).not.toBeNull());
    await act(async () => {
      await Promise.resolve();
    });

    // Abmeldung, während die Mandanten-Abfrage noch läuft
    await act(async () => {
      mocks.authCallback?.("SIGNED_OUT", null);
    });
    expect(screen.getByTestId("probe")).toHaveTextContent("fertig|abgemeldet|kein-mandant|keine-rolle");

    // verspätete Antwort trifft ein
    await act(async () => {
      releaseTenants({ data: [tenantRow], error: null });
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(screen.getByTestId("probe")).toHaveTextContent("fertig|abgemeldet|kein-mandant|keine-rolle");
  });
});
