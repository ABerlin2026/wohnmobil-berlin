import { PropsWithChildren, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { Loader2, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { isAdminAccessBlocked } from "@/lib/authEnvironment";
import {
  acknowledgeAdminSignedOut,
  adminSignOut,
  clearAdminData,
  markAdminSignedOut,
  useAdminSession,
} from "@/admin/adminSession";

export const ADMIN_URL = "https://wohnmobil-berlin.de/admin/login";

/** noindex + kein Referrer für alle internen Seiten, bei jedem Seitenwechsel neu gesetzt. */
const useSensitivePageMeta = (pathname: string) => {
  useEffect(() => {
    let robots = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.setAttribute("name", "robots");
      document.head.appendChild(robots);
    }
    robots.setAttribute("content", "noindex, nofollow");

    const referrer = document.createElement("meta");
    referrer.setAttribute("name", "referrer");
    referrer.setAttribute("content", "no-referrer");
    document.head.appendChild(referrer);

    return () => {
      referrer.remove();
      robots?.setAttribute(
        "content",
        "index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1",
      );
    };
  }, [pathname]);
};

const Panel = ({ children }: PropsWithChildren) => (
  <main className="flex min-h-screen items-center justify-center bg-background p-6">
    <div className="w-full max-w-md space-y-4 rounded-2xl border border-border bg-card p-6 text-center">
      {children}
    </div>
  </main>
);

/**
 * Umschließt ALLE Admin-Routen (Login, Chatbot-Statistik, Verwaltung):
 * 1. Auf Lovable-Vorschauen und in eingebetteten Frames gibt es weder Login noch Daten.
 * 2. Während bzw. nach einer nicht bestätigten Abmeldung bleiben die Ansichten gesperrt.
 * 3. Auth-Ereignisse (Abmeldung, auch aus einem anderen Tab) leeren Daten sofort.
 */
const AdminAccessGate = ({ children }: PropsWithChildren) => {
  const blocked = isAdminAccessBlocked();
  const { status, message } = useAdminSession();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  useSensitivePageMeta(pathname);

  useEffect(() => {
    if (blocked) return;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_OUT") return;
      markAdminSignedOut(queryClient);
      clearAdminData(queryClient);
      if (window.location.pathname !== "/admin/login") navigate("/admin/login", { replace: true });
    });
    return () => data.subscription.unsubscribe();
  }, [blocked, navigate, queryClient]);

  useEffect(() => {
    if (status !== "signedOut") return;
    acknowledgeAdminSignedOut();
    navigate("/admin/login", { replace: true });
  }, [status, navigate]);

  if (blocked) {
    return (
      <Panel>
        <ShieldAlert className="mx-auto h-10 w-10 text-primary" />
        <h1 className="text-xl font-semibold text-foreground">Verwaltung hier nicht verfügbar</h1>
        <p className="text-sm text-muted-foreground" style={{ textAlign: "center", hyphens: "manual" }}>
          Aus Sicherheitsgründen ist die Anmeldung zur Verwaltung in der Vorschau und in
          eingebetteten Ansichten gesperrt. Bitte öffne die Verwaltung direkt auf der offiziellen
          Website.
        </p>
        <a
          href={ADMIN_URL}
          target="_top"
          rel="noopener noreferrer"
          className="inline-block rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
        >
          Zur Verwaltung auf wohnmobil-berlin.de
        </a>
      </Panel>
    );
  }

  if (status === "pending" || status === "signedOut") {
    return (
      <Panel>
        <Loader2 className="mx-auto h-6 w-6 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground" style={{ textAlign: "center" }}>
          Abmeldung läuft…
        </p>
      </Panel>
    );
  }

  if (status === "failed") {
    return (
      <Panel>
        <ShieldAlert className="mx-auto h-10 w-10 text-destructive" />
        <h1 className="text-xl font-semibold text-foreground">Abmeldung nicht bestätigt</h1>
        <p role="alert" className="text-sm text-destructive" style={{ textAlign: "center", hyphens: "manual" }}>
          {message}
        </p>
        <button
          onClick={() => void adminSignOut(queryClient)}
          className="w-full rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
        >
          Abmeldung erneut versuchen
        </button>
      </Panel>
    );
  }

  return <>{children}</>;
};

export default AdminAccessGate;
