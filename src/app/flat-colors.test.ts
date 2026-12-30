import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

// Brand rules: never a gradient and never a glow. Every area has one flat colour, and lines are sharp.
const GRADIENT = /gradient|\bbg-(linear|radial|conic)-/i;
const GLOW =
  /shadow-|\bshadow\b|\bblur\b|\bblur-|\bglow|feGaussianBlur|feDropShadow|\bring-(ring|destructive|primary)\/\d/i;

it("no screen, style or picture uses a gradient or a glow", () => {
  const files = ["src", "public"]
    .filter((folder) => existsSync(folder))
    .flatMap((folder) =>
      readdirSync(folder, { recursive: true, encoding: "utf8" }).map((name) => path.join(folder, name)),
    )
    .filter((file) => /\.(tsx?|css|svg|html)$/.test(file) && !file.endsWith("flat-colors.test.ts"));
  expect(files.length).toBeGreaterThan(50);
  const found = (rule: RegExp) => files.filter((file) => rule.test(readFileSync(file, "utf8")));
  expect(found(GRADIENT)).toEqual([]);
  expect(found(GLOW)).toEqual([]);
});
