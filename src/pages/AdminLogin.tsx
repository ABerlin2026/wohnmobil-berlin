import { FormEvent, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import PageSEO from "@/components/PageSEO";
import { isAdminAccessBlocked } from "@/lib/authEnvironment";

const AdminLogin = () => {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isAdminAccessBlocked()) return;
    let active = true;
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (active && !error && data.session) navigate("/admin", { replace: true });
      })
      .catch(() => {
        // keine Sitzung ermittelbar – Formular bleibt sichtbar
      });
    return () => {
      active = false;
    };
  }, [navigate]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    // Zweite Schutzschicht zusätzlich zu AdminAccessGate: nie auf Vorschau/Frame anmelden.
    if (isAdminAccessBlocked()) {
      setError("Die Anmeldung ist nur auf der offiziellen Website möglich.");
      return;
    }
    setLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
      else if (!data?.session) setError("Anmeldung fehlgeschlagen. Bitte erneut versuchen.");
      else navigate("/admin", { replace: true });
    } catch {
      setError("Anmeldung fehlgeschlagen. Bitte prüfe die Internetverbindung und versuche es erneut.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <PageSEO title="Admin Login" description="Interner Admin-Bereich" canonical="https://wohnmobil-berlin.de/admin/login" noindex />
      <main className="min-h-screen flex items-center justify-center bg-background p-6">
        <form
          onSubmit={submit}
          className="w-full max-w-sm space-y-4 rounded-2xl border border-border bg-card p-6 shadow-sm"
        >
          <h1 className="text-xl font-semibold text-foreground">Admin-Login</h1>
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground">E-Mail</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground">Passwort</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            {loading ? "Anmelden…" : "Anmelden"}
          </button>
        </form>
      </main>
    </>
  );
};

export default AdminLogin;
