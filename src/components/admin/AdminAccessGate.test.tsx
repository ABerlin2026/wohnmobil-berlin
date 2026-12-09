import { QueryClient, QueryClientProvider, useQueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  blocked: false,
  authCallback: null as null | ((event: string, session: unknown) => void),
  auth: {
    signOut: vi.fn(),
    getSession: vi.fn(),
    signInWithPassword: vi.fn(),
    onAuthStateChange: vi.fn(),
  },
}));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { auth: mocks.auth } }));
vi.mock("@/lib/authEnvironment", () => ({ isAdminAccessBlocked: () => mocks.blocked }));

import AdminAccessGate from "./AdminAccessGate";
import AdminLogin from "@/pages/AdminLogin";
import { __resetAdminSessionForTests, adminSignOut } from "@/admin/adminSession";

const Secret = () => {
  const queryClient = useQueryClient();
  return (
    <div>
      <p>GEHEIME KUNDENDATEN</p>
      <button onClick={() => void adminSignOut(queryClient)}>Abmelden</button>
    </div>
  );
};

const renderApp = (start: string, queryClient = new QueryClient()) =>
  render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[start]}>
        <Routes>
          <Route path="/admin/login" element={<AdminAccessGate><AdminLogin /></AdminAccessGate>} />
          <Route path="/admin/*" element={<AdminAccessGate><Secret /></AdminAccessGate>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );

describe("AdminAccessGate", () => {
  beforeEach(() => {
    __resetAdminSessionForTests();
    mocks.blocked = false;
    mocks.authCallback = null;
    Object.values(mocks.auth).forEach((fn) => fn.mockReset());
    mocks.auth.onAuthStateChange.mockImplementation((cb: (event: string, session: unknown) => void) => {
      mocks.authCallback = cb;
      return { data: { subscription: { unsubscribe: vi.fn() } } };
    });
    mocks.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    window.sessionStorage.clear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("Vorschau/Frame: kein Login-Formular, kein Passwort-Login, Hinweis auf offizielle Website", () => {
    mocks.blocked = true;
    renderApp("/admin/login");
    expect(screen.getByText("Verwaltung hier nicht verfügbar")).toBeInTheDocument();
    expect(screen.getByRole("link").getAttribute("href")).toBe("https://wohnmobil-berlin.de/admin/login");
    expect(document.querySelector('input[type="password"]')).toBeNull();
    expect(mocks.auth.signInWithPassword).not.toHaveBeenCalled();
    expect(mocks.auth.getSession).not.toHaveBeenCalled();
  });

  it("Vorschau/Frame: Admin-Datenansichten werden nicht gerendert", () => {
    mocks.blocked = true;
    renderApp("/admin/kunden");
    expect(screen.queryByText("GEHEIME KUNDENDATEN")).toBeNull();
    expect(document.querySelector('meta[name="robots"]')?.getAttribute("content")).toContain("noindex");
    expect(document.querySelector('meta[name="referrer"]')?.getAttribute("content")).toBe("no-referrer");
  });

  it("fehlgeschlagene Abmeldung: Daten weg, Fehlermeldung, keine Weiterleitung, Retry funktioniert", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["rentals"], ["vertraulich"]);
    mocks.auth.signOut.mockResolvedValueOnce({ error: { message: "network" } });
    mocks.auth.getSession.mockResolvedValue({ data: { session: { user: { id: "u" } } }, error: null });
    renderApp("/admin/kunden", queryClient);

    fireEvent.click(screen.getByText("Abmelden"));
    // sofort gesperrt, noch während die Abmeldung läuft
    expect(screen.queryByText("GEHEIME KUNDENDATEN")).toBeNull();

    expect(await screen.findByRole("alert")).toHaveTextContent("Die Abmeldung konnte nicht bestätigt werden");
    expect(screen.queryByText("GEHEIME KUNDENDATEN")).toBeNull();
    expect(screen.queryByText("Admin-Login")).toBeNull();
    expect(queryClient.getQueryData(["rentals"])).toBeUndefined();

    mocks.auth.signOut.mockResolvedValueOnce({ error: null });
    mocks.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
    fireEvent.click(screen.getByText("Abmeldung erneut versuchen"));

    expect(await screen.findByText("Admin-Login")).toBeInTheDocument();
    expect(mocks.auth.signOut).toHaveBeenCalledTimes(2);
  });

  it("Auth-Ereignis SIGNED_OUT (z. B. anderer Tab): Daten geleert, zurück zur Anmeldung", async () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["rentals"], ["vertraulich"]);
    renderApp("/admin/kunden", queryClient);
    expect(screen.getByText("GEHEIME KUNDENDATEN")).toBeInTheDocument();

    act(() => mocks.authCallback?.("SIGNED_OUT", null));

    await waitFor(() => expect(queryClient.getQueryData(["rentals"])).toBeUndefined());
    expect(screen.queryByText("GEHEIME KUNDENDATEN")).toBeNull();
  });
});

describe("AdminLogin", () => {
  beforeEach(() => {
    __resetAdminSessionForTests();
    mocks.blocked = false;
    Object.values(mocks.auth).forEach((fn) => fn.mockReset());
    mocks.auth.onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe: vi.fn() } } });
    mocks.auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  });

  const submit = () => {
    fireEvent.change(document.querySelector('input[type="email"]')!, { target: { value: "test@example.com" } });
    fireEvent.change(document.querySelector('input[type="password"]')!, { target: { value: "geheim" } });
    fireEvent.click(screen.getByRole("button", { name: "Anmelden" }));
  };

  it("Login-Fehler: Meldung sichtbar, keine Weiterleitung in die Verwaltung", async () => {
    mocks.auth.signInWithPassword.mockResolvedValue({ data: { session: null }, error: { message: "Invalid login credentials" } });
    renderApp("/admin/login");
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid login credentials");
    expect(screen.queryByText("GEHEIME KUNDENDATEN")).toBeNull();
  });

  it("Netzwerkfehler beim Login wird abgefangen", async () => {
    mocks.auth.signInWithPassword.mockRejectedValue(new TypeError("Failed to fetch"));
    renderApp("/admin/login");
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Anmeldung fehlgeschlagen");
    expect(screen.queryByText("GEHEIME KUNDENDATEN")).toBeNull();
  });

  it("erfolgreicher Login führt in die Verwaltung", async () => {
    mocks.auth.signInWithPassword.mockResolvedValue({ data: { session: { user: { id: "u" } } }, error: null });
    renderApp("/admin/login");
    submit();
    expect(await screen.findByText("GEHEIME KUNDENDATEN")).toBeInTheDocument();
  });
});
