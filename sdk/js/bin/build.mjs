#!/usr/bin/env node
// Compiles widget files and theme layouts written in JSX into the browser's widget
// files and `layout` values.
//
//   node bin/build.mjs --out <dir> <widget.tsx>... [--logic <logic.tsx> --logic-out <file>]
//
// Each source file is bundled with esbuild (the SDK resolved to this copy, JSX in its
// development form so that every element knows where it was written), run once in
// Node, and each widget it exports is written to <dir>/<id>.json, each layout to
// <dir>/<id>.layout.json. Exit status: 0 when everything compiled, 1 on errors, 2 when
// the only problem is that some widgets need logic, which needs the plugin host (not
// available yet). `bundleLogic` bundles a plugin's logic module instead; `--logic` writes
// that bundle to `--logic-out` (the file the manifest's `logic.module` names).
//
// Plain JavaScript, so that Node runs it from an installed package without a build.

import { build } from "esbuild";
import { realpathSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = path.join(root, "src");
/** The package's name, which widget sources import and use as `jsxImportSource`. */
const name = JSON.parse(await readFile(path.join(root, "package.json"), "utf8")).name;
/** The package's name before the product was renamed, which older sources import. */
const earlierName = "@northlight/widgets";

// Stack traces of the bundle then point into the widget's own source.
process.setSourceMapsEnabled(true);

/** Resolves the package's name to this copy's sources, whatever is installed. */
const sdk = {
  name: "sdk",
  setup(b) {
    for (const known of [name, earlierName]) {
      const escaped = known.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
      b.onResolve({ filter: new RegExp(`^${escaped}(/jsx-runtime|/jsx-dev-runtime|/layout)?$`) }, (args) => ({
        path: path.join(src, `${args.path === known ? "index" : args.path.slice(known.length + 1)}.ts`),
      }));
    }
  },
};

/** `file:line:column` relative to `cwd`, or the file alone. */
function where(at, cwd) {
  if (at === undefined) {
    return undefined;
  }
  const file = path.relative(cwd, path.resolve(cwd, at.file));
  return at.line === undefined ? file : `${file}:${at.line}:${at.column}`;
}

/**
 * Compiles `file`. Returns its outcomes: `{ kind: "widget", id, file }`, `{ kind: "layout", id, file }`,
 * `{ kind: "logic", id, what, at }` or `{ kind: "errors", id, problems: [{ message, at }] }`,
 * with every `at` written as `file:line:column` relative to `cwd`.
 */
export async function compileFile(file, cwd = process.cwd()) {
  const source = path.resolve(cwd, file);
  const dir = await mkdtemp(path.join(tmpdir(), "widgets-"));
  try {
    let bundle;
    try {
      bundle = await build({
        stdin: {
          contents: [
            `import * as widgets from ${JSON.stringify(source)};`,
            `import { compileModule } from ${JSON.stringify(path.join(src, "compile.ts"))};`,
            `export default compileModule(widgets, ${JSON.stringify([src + path.sep, dir + path.sep, path.join(root, "bin") + path.sep])});`,
          ].join("\n"),
          resolveDir: cwd,
          sourcefile: "widgets-entry.js",
        },
        absWorkingDir: cwd,
        bundle: true,
        write: false,
        // Source map paths are relative to the bundle, which is written here.
        outfile: path.join(dir, "bundle.mjs"),
        format: "esm",
        platform: "node",
        target: "node22",
        jsx: "automatic",
        jsxDev: true,
        jsxImportSource: name,
        sourcemap: "inline",
        sourcesContent: false,
        logLevel: "silent",
        plugins: [sdk],
      });
    } catch (error) {
      const problems = (error.errors ?? [{ text: String(error) }]).map((e) => ({
        message: e.text,
        at: e.location ? `${path.relative(cwd, path.resolve(cwd, e.location.file))}:${e.location.line}:${e.location.column + 1}` : undefined,
      }));
      return [{ kind: "errors", id: undefined, problems }];
    }
    const out = path.join(dir, "bundle.mjs");
    await writeFile(out, bundle.outputFiles[0].text);
    let outcomes;
    try {
      outcomes = (await import(pathToFileURL(out).href)).default;
    } catch (error) {
      // The module itself threw while it was evaluated, before any widget was compiled.
      const frame = /\((?:file:\/\/)?(\/[^()]*?):(\d+):(\d+)\)/.exec(
        (error.stack ?? "").split("\n").slice(1).find((l) => !l.includes(src) && !l.includes(dir)) ?? "",
      );
      const at = frame ? where({ file: decodeURIComponent(frame[1]), line: frame[2], column: frame[3] }, cwd) : undefined;
      return [{ kind: "errors", id: undefined, problems: [{ message: error.message, at: at ?? path.relative(cwd, source) }] }];
    }
    return outcomes.map((o) =>
      o.kind === "widget" || o.kind === "layout"
        ? o
        : o.kind === "logic"
          ? { ...o, at: where(o.at, cwd) ?? path.relative(cwd, source) }
          : { ...o, problems: o.problems.map((p) => ({ ...p, at: where(p.at, cwd) ?? path.relative(cwd, source) })) },
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Bundles a plugin's logic, the module that exports `logic()`'s `start` and `handle`,
 * into one ES module of source text for the JavaScript plugin host. JSX is in its
 * production form, so the output names no path of the machine it was built on.
 */
export async function bundleLogic(file, cwd = process.cwd()) {
  const result = await build({
    entryPoints: [path.resolve(cwd, file)],
    absWorkingDir: root,
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    target: "es2023",
    jsx: "automatic",
    jsxImportSource: name,
    legalComments: "none",
    logLevel: "silent",
    plugins: [sdk],
  });
  return result.outputFiles[0].text;
}

/**
 * Globals of browsers and Node that the browser's JavaScript plugin host does not
 * define. The host is QuickJS-ng with only the base objects, Date, RegExp, JSON, Proxy,
 * Map and Set, typed arrays and Promise, plus `nl`; a plugin logs, fetches and sets
 * timers through the SDK (`log`, `net.fetch`, browser timers), and a reference to any
 * of these throws a ReferenceError when it runs.
 */
export const ABSENT_GLOBALS = [
  "AbortController",
  "Blob",
  "Buffer",
  "DOMException",
  "Event",
  "EventTarget",
  "FinalizationRegistry",
  "Headers",
  "Intl",
  "MessageChannel",
  "Request",
  "Response",
  "TextDecoder",
  "TextEncoder",
  "URL",
  "URLSearchParams",
  "WeakRef",
  "WebSocket",
  "XMLHttpRequest",
  "atob",
  "btoa",
  "clearInterval",
  "clearTimeout",
  "console",
  "crypto",
  "document",
  "eval",
  "fetch",
  "localStorage",
  "navigator",
  "performance",
  "process",
  "queueMicrotask",
  "require",
  "self",
  "setImmediate",
  "setInterval",
  "setTimeout",
  "structuredClone",
  "window",
];

/**
 * The names of `ABSENT_GLOBALS` that the logic module `file` refers to, sorted. The
 * module is bundled again with each name defined as a marker: esbuild replaces only
 * references to the global itself, never a local of the same name, a property or a
 * method, so the markers left in the output are what the code would look up in the
 * host. A reference behind `typeof` counts too: the bundle cannot tell a guarded one.
 */
export async function absentGlobals(file, cwd = process.cwd()) {
  const marker = "__absent_global_";
  const result = await build({
    entryPoints: [path.resolve(cwd, file)],
    absWorkingDir: root,
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    target: "es2023",
    jsx: "automatic",
    jsxImportSource: name,
    legalComments: "none",
    logLevel: "silent",
    plugins: [sdk],
    define: Object.fromEntries(ABSENT_GLOBALS.map((global) => [global, `${marker}${global}`])),
  });
  const found = new Set();
  for (const match of result.outputFiles[0].text.matchAll(new RegExp(`${marker}(\\w+)`, "g"))) {
    found.add(match[1]);
  }
  return [...found].sort();
}

/**
 * Compiles `files` and writes each widget to `<out>/<id>.json`. With `--logic <module>`,
 * also bundles the plugin's logic, into `<out>/logic.js` or the file `--logic-out`
 * names (then widgets are optional), and writes the files of logic widgets; without it
 * a logic widget is reported and nothing is written. Returns the exit status: 0, 1 for
 * errors, 2 for logic widgets without `--logic`.
 */
export async function main(argv, { cwd = process.cwd(), log = console.error } = {}) {
  const files = [];
  let out;
  let module;
  let logicOut;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--out") {
      out = argv[++i];
    } else if (argv[i] === "--logic") {
      module = argv[++i];
    } else if (argv[i] === "--logic-out") {
      logicOut = argv[++i];
    } else if (argv[i].startsWith("-")) {
      log(`error: unknown option ${argv[i]}`);
      return 1;
    } else {
      files.push(argv[i]);
    }
  }
  const missingValue =
    (argv.includes("--logic") && module === undefined) || (argv.includes("--logic-out") && logicOut === undefined);
  const usage =
    missingValue ||
    (logicOut !== undefined && module === undefined) ||
    (files.length > 0 && out === undefined) ||
    (files.length === 0 && module === undefined) ||
    (module !== undefined && out === undefined && logicOut === undefined);
  if (usage) {
    log("usage: build.mjs --out <dir> [--logic <logic.tsx> [--logic-out <file>]] <widget.tsx>...");
    return 1;
  }
  const widgets = new Map();
  let errors = 0;
  let logic = 0;
  for (const file of files) {
    for (const outcome of await compileFile(file, cwd)) {
      if (outcome.kind === "errors") {
        for (const p of outcome.problems) {
          log(`error: ${p.at}: ${p.message}`);
          errors++;
        }
      } else if (outcome.kind === "logic" && module === undefined) {
        log(
          `logic: ${outcome.at}: widget ${outcome.id} uses ${outcome.what}, so it is a logic widget, ` +
            "which needs the plugin's logic: pass --logic <module>",
        );
        logic++;
      } else {
        const name = outcome.kind === "layout" ? `${outcome.id}.layout.json` : `${outcome.id}.json`;
        if (widgets.has(name)) {
          log(`error: ${file}: ${outcome.kind} id ${outcome.id} is also used in ${widgets.get(name).from}`);
          errors++;
        } else {
          widgets.set(name, { from: file, file: outcome.file });
        }
      }
    }
  }
  let bundle;
  if (module !== undefined) {
    try {
      bundle = await bundleLogic(module, cwd);
    } catch (error) {
      for (const e of error.errors ?? [{ text: String(error) }]) {
        const at = e.location ? `${path.relative(cwd, path.resolve(root, e.location.file))}:${e.location.line}:${e.location.column + 1}` : module;
        log(`error: ${at}: ${e.text}`);
        errors++;
      }
    }
  }
  if (errors > 0 || logic > 0) {
    return errors > 0 ? 1 : 2;
  }
  if (bundle !== undefined) {
    const absent = await absentGlobals(module, cwd);
    if (absent.length > 0) {
      log(
        `warning: ${module}: the logic uses ${absent.join(", ")}, which the browser's plugin host does not ` +
          "define, so that code throws a ReferenceError when it runs; use the SDK's log, net.fetch and timers",
      );
    }
  }
  if (out !== undefined && (files.length > 0 || logicOut === undefined)) {
    const dir = path.resolve(cwd, out);
    await mkdir(dir, { recursive: true });
    for (const [name, { file }] of widgets) {
      await writeFile(path.join(dir, name), `${JSON.stringify(file, null, 2)}\n`);
    }
  }
  if (bundle !== undefined) {
    const file = path.resolve(cwd, logicOut ?? path.join(out, "logic.js"));
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bundle);
  }
  return 0;
}

/** Whether Node was started with this module as its script. Node runs a script from its
 * real path while argv[1] keeps the path it was given, which differs when the SDK is
 * installed as a symbolic link (`npm install <folder>`, `npm link`), so real paths are
 * compared. A path that does not exist names some other script. */
function startedAsScript() {
  if (process.argv[1] === undefined) return false;
  let started;
  try {
    started = realpathSync(process.argv[1]);
  } catch (err) {
    if (err.code === "ENOENT") return false;
    throw err;
  }
  return started === realpathSync(fileURLToPath(import.meta.url));
}

if (startedAsScript()) {
  process.exitCode = await main(process.argv.slice(2));
}
