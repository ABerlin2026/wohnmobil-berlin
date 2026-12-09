import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const PUBLIC = path.resolve(__dirname, "../../public");
const robots = readFileSync(path.join(PUBLIC, "robots.txt"), "utf8");
const sitemap = readFileSync(path.join(PUBLIC, "sitemap.xml"), "utf8");

interface Group {
  agents: string[];
  allow: string[];
  disallow: string[];
}

const parseGroups = (text: string): Group[] => {
  const groups: Group[] = [];
  let current: Group | null = null;
  let lastWasAgent = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const match = line.match(/^([A-Za-z-]+)\s*:\s*(.*)$/);
    if (!match) continue;
    const field = match[1].toLowerCase();
    const value = match[2].trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], allow: [], disallow: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
      continue;
    }
    lastWasAgent = false;
    if (field === "allow" && current) current.allow.push(value);
    if (field === "disallow" && current) current.disallow.push(value);
  }
  return groups;
};

const groups = parseGroups(robots);
const groupFor = (agent: string) => groups.find((group) => group.agents.includes(agent.toLowerCase()));

describe("robots.txt", () => {
  it.each(["*", "OAI-SearchBot", "PerplexityBot", "Claude-SearchBot"])(
    "%s darf die öffentliche Website lesen, aber nicht /admin und /unsubscribe",
    (agent) => {
      const group = groupFor(agent);
      expect(group, `Gruppe für ${agent} fehlt`).toBeDefined();
      expect(group!.allow).toContain("/");
      expect(group!.disallow).toContain("/admin");
      expect(group!.disallow).toContain("/unsubscribe");
      expect(group!.disallow).not.toContain("/");
    },
  );

  it.each(["GPTBot", "ClaudeBot", "Google-Extended"])("%s (KI-Training) ist vollständig ausgeschlossen", (agent) => {
    const group = groupFor(agent);
    expect(group, `Gruppe für ${agent} fehlt`).toBeDefined();
    expect(group!.disallow).toContain("/");
    expect(group!.allow).toEqual([]);
  });

  it("jede erlaubende Gruppe schließt /admin und /unsubscribe aus", () => {
    const allowing = groups.filter((group) => group.allow.length > 0);
    expect(allowing.length).toBeGreaterThan(0);
    for (const group of allowing) {
      expect(group.disallow, group.agents.join(",")).toEqual(expect.arrayContaining(["/admin", "/unsubscribe"]));
    }
  });

  it("Googlebot und Bingbot haben keine eigene, sperrende Gruppe", () => {
    expect(groupFor("Googlebot")).toBeUndefined();
    expect(groupFor("Bingbot")).toBeUndefined();
  });

  it("nennt die Sitemap", () => {
    expect(robots).toMatch(/^Sitemap:\s*https:\/\/wohnmobil-berlin\.de\/sitemap\.xml\s*$/m);
  });
});

describe("sitemap.xml", () => {
  const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);

  it("enthält weder /unsubscribe noch /admin", () => {
    expect(locs.filter((loc) => /\/(unsubscribe|admin)(\/|$|\?)/.test(loc))).toEqual([]);
  });

  it("enthält weiterhin die öffentlichen Seiten", () => {
    expect(locs).toEqual(
      expect.arrayContaining([
        "https://wohnmobil-berlin.de/",
        "https://wohnmobil-berlin.de/wohnmobil-brandenburg",
        "https://wohnmobil-berlin.de/reisetipps",
        "https://wohnmobil-berlin.de/impressum",
      ]),
    );
    expect(locs.length).toBe(11);
  });
});

describe("llms.txt", () => {
  it("bleibt öffentlich vorhanden", () => {
    expect(existsSync(path.join(PUBLIC, "llms.txt"))).toBe(true);
  });
});
