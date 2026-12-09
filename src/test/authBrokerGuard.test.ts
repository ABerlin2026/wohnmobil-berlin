import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { BROKER_MODULE, SAFE_SHIM, blockPreviewAuthBroker } from "../../vite-plugins/blockPreviewAuthBroker";

const SRC = path.resolve(__dirname, "..");
const CLIENT = path.join(SRC, "integrations/supabase/client.ts");

const sourceFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.(ts|tsx)$/.test(name) ? [full] : [];
  });

/**
 * Schlägt fehl, sobald eine automatische Neugenerierung den unsicheren
 * Preview-Auth-Broker wieder einbaut.
 */
describe("Preview-Auth-Broker bleibt deaktiviert", () => {
  it("client.ts bindet den Broker nicht ein und nutzt die gehärteten Auth-Optionen", () => {
    const code = readFileSync(CLIENT, "utf8");
    expect(code).not.toMatch(/brokeredPreviewStorage/);
    expect(code).not.toMatch(/import[^;]*previewAuthStorage/);
    expect(code).toMatch(/auth:\s*resolveAuthOptions\(\)/);
    expect(code).not.toMatch(/persistSession:\s*true/);
  });

  it("die Broker-Datei existiert nicht mehr", () => {
    expect(existsSync(path.join(SRC, "integrations/supabase/previewAuthStorage.ts"))).toBe(false);
  });

  it("kein Quellcode überträgt Auth-Daten per postMessage", () => {
    const offenders = sourceFiles(SRC).filter((file) => {
      const code = readFileSync(file, "utf8");
      return /lovable-preview-auth|brokeredPreviewStorage|\.postMessage\s*\(/.test(code);
    });
    expect(offenders.map((file) => path.relative(SRC, file))).toEqual([]);
  });

  it("Sicherheitsnetz: eine wieder erzeugte Broker-Datei wird beim Bauen ersetzt", () => {
    const plugin = blockPreviewAuthBroker();
    const warn = vi.fn();
    const load = plugin.load as unknown as (this: { warn: typeof warn }, id: string) => string | null;
    const result = load.call({ warn }, "/app/src/integrations/supabase/previewAuthStorage.ts");
    expect(result).toBe(SAFE_SHIM);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(SAFE_SHIM).not.toMatch(/postMessage|localStorage|lovable-preview-auth/);
    expect(SAFE_SHIM).toMatch(/export function brokeredPreviewStorage/);
    expect(load.call({ warn }, "/app/src/integrations/supabase/client.ts")).toBeNull();
    expect(BROKER_MODULE.test("C:\\app\\src\\previewAuthStorage.ts?v=1")).toBe(true);
  });
});
