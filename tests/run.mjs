// Запуск: npm test. Транспілює src/{parser,scene/stock,data,storage,editor/highlight} у .test-build/ через API TypeScript
// (працює з будь-якою версією typescript) і виконує всі тести. Повна перевірка типів: npm run typecheck.
import ts from "typescript"; import fs from "fs"; import path from "path"; import { fileURLToPath } from "url"; import { spawnSync } from "child_process";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."), src = path.join(root, "src"), out = path.join(root, ".test-build");
fs.rmSync(out, { recursive: true, force: true });
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = [...walk(path.join(src, "parser")), ...walk(path.join(src, "data")), path.join(src, "scene", "stock.ts"), path.join(src, "storage.ts"), path.join(src, "editor", "highlight.ts"), path.join(src, "scene", "toolDims.ts"), path.join(src, "scene", "particles.ts"), path.join(src, "scene", "fixtures.ts"), path.join(src, "playback.ts"), path.join(src, "components", "CncConsole.tsx"), path.join(src, "components", "DialectSelect.tsx")].filter(f => f.endsWith(".ts") || f.endsWith(".tsx"));
for (const f of files) {
  const js = ts.transpileModule(fs.readFileSync(f, "utf8"), { fileName: f, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const dst = path.join(out, path.relative(src, f).replace(/\.tsx?$/, ".js")); fs.mkdirSync(path.dirname(dst), { recursive: true }); fs.writeFileSync(dst, js);
}
fs.writeFileSync(path.join(out, "package.json"), '{"type":"commonjs"}');   // проєкт — ESM, а збірка для тестів — CommonJS
let failed = 0;
for (const t of ["turning", "stock", "presets", "reference", "subprograms", "highlight", "storage", "render", "tools", "playback", "view", "console", "effects_fixtures"]) {
  const r = spawnSync(process.execPath, [path.join(root, "tests", `${t}.test.mjs`)], { stdio: "inherit" });
  if (r.status !== 0) failed++;
}
process.exit(failed ? 1 : 0);
