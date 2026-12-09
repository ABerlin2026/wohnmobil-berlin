import type { QueryClient } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";
import { supabase } from "@/integrations/supabase/client";

/**
 * Gemeinsamer Abmelde-Ablauf für alle Admin-Bereiche.
 *
 * idle      – normaler Betrieb
 * pending   – Abmeldung läuft, Admin-Ansichten sind bereits gesperrt
 * failed    – Abmeldung nicht bestätigt: Ansichten bleiben gesperrt, erneuter Versuch möglich
 * signedOut – Abmeldung bestätigt, Weiterleitung zur Anmeldung
 *
 * Hinweis: Die Sperre ist eine Schutzschicht der Oberfläche. Maßgeblich bleiben die
 * serverseitigen Zugriffsregeln (RLS). Bereits ausgestellte Zugriffstoken laufen
 * serverseitig erst mit ihrer regulären Gültigkeit ab.
 */
export type AdminSessionStatus = "idle" | "pending" | "failed" | "signedOut";

export interface AdminSessionState {
  status: AdminSessionStatus;
  message: string | null;
}

export const LOGOUT_PENDING_KEY = "admin:logoutPending";
export const ACTIVE_TENANT_KEY = "admin:activeTenant";
export const LOGOUT_FAILED_MESSAGE =
  "Die Abmeldung konnte nicht bestätigt werden. Du bist möglicherweise noch angemeldet. " +
  "Die Verwaltung bleibt gesperrt – bitte prüfe die Internetverbindung und versuche es erneut.";

const readFlag = (): boolean => {
  try {
    return typeof window !== "undefined" && window.sessionStorage.getItem(LOGOUT_PENDING_KEY) === "1";
  } catch {
    return false;
  }
};

const writeFlag = (on: boolean) => {
  try {
    if (on) window.sessionStorage.setItem(LOGOUT_PENDING_KEY, "1");
    else window.sessionStorage.removeItem(LOGOUT_PENDING_KEY);
  } catch {
    // Storage blockiert – die Sperre gilt dann für diese Seiteninstanz
  }
};

let state: AdminSessionState = readFlag()
  ? { status: "failed", message: LOGOUT_FAILED_MESSAGE }
  : { status: "idle", message: null };
const listeners = new Set<() => void>();

const setState = (next: AdminSessionState) => {
  state = next;
  listeners.forEach((listener) => listener());
};

export const getAdminSessionState = (): AdminSessionState => state;

export const subscribeAdminSession = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useAdminSession = (): AdminSessionState =>
  useSyncExternalStore(subscribeAdminSession, getAdminSessionState, getAdminSessionState);

/** Verwirft laufende Abfragen und leert alle zwischengespeicherten Admin-Daten. */
export const clearAdminData = (queryClient: QueryClient) => {
  void queryClient.cancelQueries();
  queryClient.clear();
};

const clearAdminLocalState = () => {
  try {
    window.localStorage.removeItem(ACTIVE_TENANT_KEY);
  } catch {
    // Storage blockiert
  }
};

/** Bestätigte Abmeldung (auch durch ein Auth-Ereignis aus einem anderen Tab). */
export const markAdminSignedOut = (queryClient: QueryClient) => {
  clearAdminData(queryClient);
  clearAdminLocalState();
  writeFlag(false);
  if (state.status === "pending" || state.status === "failed") {
    setState({ status: "signedOut", message: null });
  }
};

/** Nach der Weiterleitung zur Anmeldung wieder in den Normalzustand. */
export const acknowledgeAdminSignedOut = () => {
  if (state.status === "signedOut") setState({ status: "idle", message: null });
};

let inFlight: Promise<boolean> | null = null;

/**
 * Meldet ab. Die Ansichten werden sofort gesperrt und die Daten geleert – noch bevor
 * der Server antwortet. Erfolg wird nur gemeldet, wenn der Supabase-Aufruf fehlerfrei
 * war ODER nachweislich keine Sitzung mehr vorhanden ist.
 */
export const adminSignOut = (queryClient: QueryClient): Promise<boolean> => {
  if (inFlight) return inFlight;
  inFlight = (async () => {
    setState({ status: "pending", message: null });
    writeFlag(true);
    clearAdminData(queryClient);

    let failed = false;
    try {
      const { error } = await supabase.auth.signOut();
      if (error) failed = true;
    } catch {
      failed = true;
    }

    // Gegenprüfung: Besteht lokal noch eine Sitzung?
    let sessionStillPresent = failed;
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error) sessionStillPresent = true;
      else sessionStillPresent = Boolean(data.session);
    } catch {
      sessionStillPresent = true;
    }

    clearAdminData(queryClient);

    if (sessionStillPresent) {
      console.error("Admin-Abmeldung nicht bestätigt.");
      setState({ status: "failed", message: LOGOUT_FAILED_MESSAGE });
      return false;
    }

    clearAdminLocalState();
    writeFlag(false);
    setState({ status: "signedOut", message: null });
    return true;
  })().finally(() => {
    inFlight = null;
  });
  return inFlight;
};

/** Nur für Tests. */
export const __resetAdminSessionForTests = () => {
  inFlight = null;
  state = { status: "idle", message: null };
  listeners.clear();
};
