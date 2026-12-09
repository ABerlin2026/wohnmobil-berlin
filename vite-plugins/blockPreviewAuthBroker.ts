import type { Plugin } from "vite";

/** Dateiname des früheren, unsicheren Preview-Auth-Brokers. */
export const BROKER_MODULE = /[\\/]previewAuthStorage\.[cm]?[tj]sx?(?:\?.*)?$/;

/**
 * Ersatzinhalt: gleiche Export-Signatur, aber ohne jede Token-Weitergabe.
 * Liefert den Storage aus der gehärteten Auth-Umgebung.
 */
export const SAFE_SHIM = [
  'import { resolveAuthOptions } from "@/lib/authEnvironment";',
  "export function brokeredPreviewStorage() {",
  "  return resolveAuthOptions().storage;",
  "}",
  "",
].join("\n");

/**
 * Sicherheitsnetz: Sollte die Datei previewAuthStorage.* durch eine automatische
 * Neugenerierung wieder auftauchen, wird ihr Inhalt beim Bauen durch einen sicheren
 * Ersatz ausgetauscht und eine deutliche Warnung ausgegeben.
 */
export function blockPreviewAuthBroker(): Plugin {
  return {
    name: "block-preview-auth-broker",
    enforce: "pre",
    load(id) {
      if (!BROKER_MODULE.test(id)) return null;
      this.warn(
        "SECURITY: previewAuthStorage wurde wieder erzeugt. Der Preview-Auth-Broker ist deaktiviert; " +
          "der Inhalt wurde durch einen sicheren Ersatz ausgetauscht. Bitte src/integrations/supabase/client.ts prüfen.",
      );
      return SAFE_SHIM;
    },
  };
}
