import { useEffect } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";

const QrRedirect = () => {
  const { source = "flyer" } = useParams();
  const navigate = useNavigate();

  useEffect(() => {
    const key = `qr-scan-${source}`;
    const done = () => navigate("/", { replace: true });
    if (sessionStorage.getItem(key)) return done();
    const timer = setTimeout(done, 2500);
    supabase.functions
      .invoke("qr-scan", { body: { source } })
      .then(({ error }) => {
        // Only mark as reported after a confirmed delivery, so a failed scan is retried on the next visit.
        if (error) console.error("qr-scan failed:", error);
        else sessionStorage.setItem(key, "1");
      })
      .catch((e) => console.error("qr-scan failed:", e))
      .finally(() => {
        clearTimeout(timer);
        done();
      });
    return () => clearTimeout(timer);
  }, [source, navigate]);

  return null;
};

export default QrRedirect;
