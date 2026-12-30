import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { createTranslator } from "next-intl";
import { describe, expect, it } from "vitest";
import { LEGAL } from "@/content/legal";
import { operator } from "@/content/operator";
import { MESSAGES } from "@/i18n/messages";
import { REASONS } from "@/lib/reasons";
import { TIKTOK_PRIVACY } from "@/platforms";

type Tree = { [key: string]: string | Tree };

function flat(tree: Tree, before = ""): Record<string, string> {
  return Object.assign(
    {},
    ...Object.entries(tree).map(([k, v]) => (typeof v === "string" ? { [before + k]: v } : flat(v, `${before}${k}.`))),
  );
}
const en = flat(MESSAGES.en);
const km = flat(MESSAGES.km);

/** All .ts and .tsx files in a folder, without the tests. */
function sources(folder: string): string[] {
  return readdirSync(path.join("src", folder), { recursive: true, encoding: "utf8" })
    .filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."))
    .map((f) => readFileSync(path.join("src", folder, f), "utf8"));
}

describe("messages", () => {
  it("has the same keys in both languages, and no empty text", () => {
    expect(Object.keys(km).sort()).toEqual(Object.keys(en).sort());
    expect([...Object.entries(en), ...Object.entries(km)].filter(([, v]) => !v.trim())).toEqual([]);
  });

  it("uses the same values in both languages, and every text can be read", () => {
    const names = (text: string) => [...new Set([...text.matchAll(/[{<](\w+)[},>]/g)].map((m) => m[1]))].sort();
    for (const key of Object.keys(en)) {
      expect(names(km[key]), key).toEqual(names(en[key]));
    }
    const values = new Proxy({}, { get: () => 1, has: () => true, ownKeys: () => [] });
    for (const locale of ["en", "km"] as const) {
      const errors: string[] = [];
      const t = createTranslator({
        locale,
        messages: MESSAGES[locale] as Tree,
        onError: (e) => errors.push(e.message),
      });
      for (const key of Object.keys(en)) {
        const tags = Object.fromEntries(names(en[key]).map((n) => [n, en[key].includes(`</${n}>`) ? () => "" : 1]));
        t.rich(key as never, { ...values, ...tags } as never);
      }
      expect(errors).toEqual([]);
    }
  });

  it("has words for every reason and every TikTok privacy choice", () => {
    expect(REASONS.filter((r) => !km[`reasons.${r}`])).toEqual([]);
    expect(TIKTOK_PRIVACY.filter((p) => !km[`compose.tiktokPrivacy.${p}`])).toEqual([]);
  });

  it("has words for every problem in the code", () => {
    const used = new Set<string>();
    // The admin pages and the log in screens have their own words.
    const code = ["platforms", "core/media", "core/posts", "core/accounts", "app/api/accounts", "app/api/me"].flatMap(
      sources,
    );
    code.push(readFileSync("src/core/http.ts", "utf8"));
    code.push(...["api", "upload"].map((f) => readFileSync(`src/lib/${f}.ts`, "utf8")), ...sources("components"));
    for (const text of code) {
      for (const m of text.matchAll(/(?:UserError\(\d+, |problem\(\d+, |\bkey: |&& )"([a-z]\w+)"(?! in )/g))
        used.add(m[1]);
      for (const m of text.matchAll(/^ {2}(?:\d+|[A-Z_]+): "(\w+)",$/gm)) used.add(m[1]);
      for (const m of text.matchAll(/(?:refine\(.*|\$\/, )"([a-z]\w+)"\)/g)) used.add(m[1]);
    }
    for (const nav of ["home", "newPost", "posts", "accounts", "settings"]) used.delete(nav); // the menu
    expect(used.size).toBeGreaterThan(40);
    expect([...used].filter((k) => !km[`problems.${k}`])).toEqual([]);
  });
});

describe("legal pages", () => {
  it("have the same parts in English and Khmer", () => {
    const shape = (language: "en" | "km") =>
      Object.values(LEGAL[language](operator())).map((page) =>
        page.sections.map((s) =>
          s.blocks.map((b) => {
            const [[kind, value]] = Object.entries(b) as [string, string | string[] | { rows: string[][] }][];
            return [kind, typeof value === "string" ? 1 : "rows" in value ? value.rows.length : value.length];
          }),
        ),
      );
    expect(shape("km")).toEqual(shape("en"));
  });

  it("show a missing fact in brackets", () => {
    expect(JSON.stringify(LEGAL.en({ ...operator(), email: "[contact email]" }))).toContain("[contact email]");
  });
});
