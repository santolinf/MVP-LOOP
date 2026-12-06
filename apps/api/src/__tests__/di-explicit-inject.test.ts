import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// CLAUDE.md: Nest constructor dependencies are always injected with an explicit @Inject(Token).
// Vitest and tsx (esbuild) do not emit `design:paramtypes`, so a parameter without @Inject works in every test and then
// fails at boot in the compiled image ("Nest can't resolve dependencies of ..."). This guard finds it at test time.

const ROOT = join(import.meta.dirname, "..");

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "__tests__" ? [] : sources(path);
    return /\.ts$/.test(name) && !/\.test\.ts$/.test(name) ? [path] : [];
  });
}

const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
const NEXT_CLASS = /\n(?:export\s+)?(?:abstract\s+)?class\s/;
const DECORATED_CLASS = /@(?:Injectable|Controller|Catch)\([^)]*\)\s*(?:export\s+)?(?:default\s+)?class\s+\w+[^{]*\{/g;

/** Splits a parameter list on top-level commas only (generics, objects and calls may contain commas). */
function splitParams(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of list) {
    if ("(<{[".includes(ch)) depth++;
    if (")>}]".includes(ch)) depth--;
    if (ch === "," && depth === 0) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((p) => p.trim()).filter(Boolean);
}

/** Constructor parameters (raw text) of each class Nest instantiates, ignoring other classes in the same file. */
export function injectedParams(source: string): string[] {
  const code = stripComments(source);
  const out: string[] = [];
  for (let d = DECORATED_CLASS.exec(code); d; d = DECORATED_CLASS.exec(code)) {
    const rest = code.slice(d.index + d[0].length);
    const end = rest.search(NEXT_CLASS);
    const body = end >= 0 ? rest.slice(0, end) : rest;
    const ctor = /\bconstructor\s*\(([\s\S]*?)\)\s*\{/.exec(body);
    if (ctor?.[1]?.trim()) out.push(...splitParams(ctor[1]));
  }
  return out;
}

describe("Nest constructors use explicit @Inject", () => {
  it("finds the bug it exists for: an interface-typed parameter without @Inject", () => {
    const bad = `@Injectable()\nexport class S {\n  constructor(\n    @Inject(A) private readonly a: A,\n    private readonly cfg?: Config,\n  ) {}\n}`;
    expect(injectedParams(bad).filter((p) => !p.includes("@Inject("))).toEqual(["private readonly cfg?: Config"]);
  });

  it("ignores comments, plain classes and parameters that are decorated", () => {
    const ok = `export class E extends Error { constructor(readonly n: number) { super("x"); } }\n@Injectable()\nexport class S {\n  // a, comment\n  constructor(@Optional() @Inject(T) private readonly c?: C) {}\n}`;
    expect(injectedParams(ok).filter((p) => !p.includes("@Inject("))).toEqual([]);
  });

  it("every constructor parameter of an injectable class in apps/api has @Inject(...)", () => {
    const offenders: string[] = [];
    for (const file of sources(ROOT)) {
      for (const param of injectedParams(readFileSync(file, "utf8"))) {
        if (!param.includes("@Inject(")) offenders.push(`${file.slice(ROOT.length + 1)}: ${param.replace(/\s+/g, " ")}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
