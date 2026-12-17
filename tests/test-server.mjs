// Test harness: spawns the MCP server and speaks JSON-RPC over stdio
// the way Muse / Hermes / Claude Code / Claude Desktop / Codex do.
// Run from the repo root:  node tests/test-server.mjs   (or: npm test)
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import assert from "node:assert";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const serverPath = path.join(repoRoot, "mcp", "charstudio-mcp-server.mjs");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "charstudio-test-"));

const proc = spawn("node", [serverPath], {
  env: { ...process.env, CHARSTUDIO_OUTPUT_DIR: root },
  stdio: ["pipe", "pipe", "pipe"]
});
let stderr = "";
proc.stderr.on("data", (d) => { stderr += d; });

let buf = "";
const waiters = new Map();
proc.stdout.setEncoding("utf8");
proc.stdout.on("data", (chunk) => {
  buf += chunk;
  let nl;
  while ((nl = buf.indexOf("\n")) >= 0) {
    const line = buf.slice(0, nl).trim();
    buf = buf.slice(nl + 1);
    if (!line) continue;
    const msg = JSON.parse(line);
    if (waiters.has(msg.id)) { waiters.get(msg.id)(msg); waiters.delete(msg.id); }
  }
});
let nextId = 1;
function rpc(method, params) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    waiters.set(id, resolve);
    setTimeout(() => reject(new Error("timeout " + method)), 5000);
    proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
}
function notify(method, params) {
  proc.stdin.write(JSON.stringify({ jsonrpc: "2.0", method, params }) + "\n");
}
const call = (name, args) => rpc("tools/call", { name, arguments: args });
const results = [];
function check(name, cond, extra = "") {
  results.push([name, !!cond, extra]);
  assert(cond, name + " " + extra);
}

// 1. Modern stateless discovery (2026-07-28 clients probe this first)
let r = await rpc("server/discover", {});
check("server/discover resultType", r.result.resultType === "complete");
check("server/discover versions", r.result.supportedVersions.includes("2026-07-28") && r.result.supportedVersions.includes("2024-11-05"));
check("server/discover serverInfo", r.result._meta["io.modelcontextprotocol/serverInfo"].name === "character-studio-3d");

// 2. Legacy initialize (Claude Code / Codex / Hermes / Muse stdio)
r = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "claude-code", version: "test" } });
check("initialize negotiates 2025-06-18", r.result.protocolVersion === "2025-06-18");
check("initialize serverInfo", r.result.serverInfo.version === "1.0.0");
notify("notifications/initialized", {});

// 3. tools/list with annotations + strict schemas
r = await rpc("tools/list", {});
const names = r.result.tools.map((t) => t.name);
check("tools/list 5 tools", JSON.stringify(names) === JSON.stringify([
  "list_character_presets", "list_character_items", "get_character_recipe",
  "build_character_recipe", "generate_character_glb"]), names.join(","));
check("readOnly annotations", r.result.tools[0].annotations.readOnlyHint === true && r.result.tools[4].annotations.destructiveHint === true);
check("additionalProperties false", r.result.tools.every((t) => t.inputSchema.additionalProperties === false));

// 4. Catalog counts, verified against index.html
r = await call("list_character_presets", {});
check("26 presets", r.result.structuredContent.count === 26 && r.result.structuredContent.total === 26);
r = await call("list_character_presets", { group: "nusantara" });
check("8 nusantara presets", r.result.structuredContent.count === 8);
r = await call("list_character_presets", { query: "hujan" });
check("query hujan finds kurir_hujan", r.result.structuredContent.presets.some((p) => p.id === "kurir_hujan"));
r = await call("list_character_presets", { group: "mars" });
check("unknown group isError", r.result.isError === true);
r = await call("list_character_items", {});
const cat = r.result.structuredContent;
check("89 items / 10 categories", cat.catalogTotal === 89 && Object.keys(cat.categories).length === 10,
  JSON.stringify(Object.fromEntries(Object.entries(cat.categories).map(([k, v]) => [k, v.length]))));
check("benda = 24 props", cat.categories.benda.length === 24);
check("7 poses / 7 expressions / 12 manpu",
  cat.poses.length === 7 && cat.expressions.length === 7 && cat.manpu.length === 12);
r = await call("list_character_items", { category: "topi" });
check("topi = 13", r.result.structuredContent.count === 13);
r = await call("list_character_items", { category: "rambut" });
check("unknown category isError", r.result.isError === true);

// 5. Preset recipe + unknown preset (no silent fallback)
r = await call("get_character_recipe", { preset: "penjual_bakso" });
const bakso = r.result.structuredContent.recipe;
check("bakso recipe slots", bakso.equipped.tangan_kanan === "mangkok_bakso" && bakso.equipped.leher === "handuk" && bakso.pose === "ramah_melambai");
check("bakso recipe calibration complete", Object.keys(bakso.calibration).length === 7);
r = await call("get_character_recipe", { preset: "penjual_bakso2" });
check("unknown preset isError + suggestion", r.result.isError === true && r.result.content[0].text.includes("penjual_bakso"));

// 6. Build recipe: overrides, customization clears preset, validation errors
r = await call("build_character_recipe", {
  preset: "ojol", pose: "berlari", expr: "kaget",
  equipped: { tangan_kiri: "kardus" }, colors: { luaran: "#0D9488" },
  manpu: ["keringat"], bubbleText: "Gas!"
});
const built = r.result.structuredContent.recipe;
check("build overrides applied", built.pose === "berlari" && built.equipped.tangan_kiri === "kardus" && built.colors.luaran === "#0d9488");
check("customized recipe clears preset id", built.preset === "");
r = await call("build_character_recipe", { preset: "ojol" });
check("pure preset keeps preset id", r.result.structuredContent.recipe.preset === "ojol");
for (const [label, args] of [
  ["unknown item", { equipped: { topi: "topi_roket" } }],
  ["item in wrong slot", { equipped: { topi: "megafon" } }],
  ["unknown pose", { pose: "terbang" }],
  ["unknown expr", { expr: "ngakak" }],
  ["unknown manpu", { manpu: ["api"] }],
  ["bad color", { colors: { baju: "merah" } }],
  ["calibration out of range", { calibration: { topi: { s: 3 } } }],
  ["unknown calibration slot", { calibration: { rambut: { x: 0 } } }],
  ["unknown argument", { shell: "rm -rf" }],
  ["recipe unknown key", { recipe: JSON.parse('{"preset":"ojol","__proto__":{"polluted":true}}') }]
]) {
  r = await call("build_character_recipe", args);
  check("rejected: " + label, r.result.isError === true, r.result.content[0].text);
}
check("no prototype pollution", ({}).polluted === undefined);

// 7. Save recipe JSON + overwrite protection
r = await call("build_character_recipe", { preset: "dokter", outputPath: "recipes/dokter.json" });
check("recipe save ok", r.result.isError === false, r.result.content[0].text);
const savedRecipe = JSON.parse(fs.readFileSync(path.join(root, "recipes/dokter.json"), "utf8"));
check("saved recipe is dokter", savedRecipe.preset === "dokter" && savedRecipe.equipped.leher === "stetoskop");
r = await call("build_character_recipe", { preset: "dokter", outputPath: "recipes/dokter.json" });
check("recipe overwrite refused", r.result.isError === true && r.result.content[0].text.includes("already exists"));

// 8. Example recipes in the repo validate through the server
for (const f of fs.readdirSync(path.join(repoRoot, "examples")).filter((x) => x.endsWith(".json"))) {
  const recipe = JSON.parse(fs.readFileSync(path.join(repoRoot, "examples", f), "utf8"));
  r = await call("build_character_recipe", { recipe });
  check("example valid: " + f, r.result.isError === false, r.result.content[0].text);
}

// 9. Generate GLB + verify binary structure
r = await call("generate_character_glb", { preset: "penjual_bakso", outputPath: "assets/bakso.glb" });
check("generate ok", r.result.isError === false, r.result.content[0].text);
const glbPath = path.join(root, "assets/bakso.glb");
const glb = fs.readFileSync(glbPath);
check("GLB magic glTF", glb.readUInt32LE(0) === 0x46546C67);
check("GLB version 2", glb.readUInt32LE(4) === 2);
check("GLB length field = file size", glb.readUInt32LE(8) === glb.length);
const jsonLen = glb.readUInt32LE(12);
check("GLB JSON chunk type", glb.readUInt32LE(16) === 0x4E4F534A);
const gltf = JSON.parse(glb.slice(20, 20 + jsonLen).toString("utf8"));
check("glTF asset extras MIT + preset", gltf.asset.extras.license === "MIT" && gltf.asset.extras.preset === "penjual_bakso");
check("glTF named slot nodes", gltf.nodes.some((n) => n.name === "topi_peci") &&
  gltf.nodes.some((n) => n.name === "tangan_kanan_mangkok_bakso"));
check("glTF POSITION accessor min/max + feet at Y=0",
  gltf.accessors.every((a) => a.type !== "VEC3" || a.min === undefined || a.min[1] >= -0.001));
const binOff = 20 + jsonLen;
check("GLB BIN chunk type", glb.readUInt32LE(binOff + 4) === 0x004E4942);
check("GLB buffer byteLength fits", gltf.buffers[0].byteLength <= glb.length - binOff - 8);
check("triangles reported > 1000", r.result.structuredContent.triangles > 1000,
  String(r.result.structuredContent.triangles));

// 10. Every preset generates a valid GLB; determinism for same recipe
r = await call("list_character_presets", {});
let allOk = true;
for (const p of r.result.structuredContent.presets) {
  const rr = await call("generate_character_glb", { preset: p.id, outputPath: "all/" + p.id + ".glb" });
  const f = path.join(root, "all", p.id + ".glb");
  if (rr.result.isError || !fs.existsSync(f) || fs.readFileSync(f).readUInt32LE(0) !== 0x46546C67) {
    allOk = false; console.error("preset GLB failed:", p.id, rr.result.content[0].text);
  }
}
check("all 26 presets generate valid GLB", allOk);
r = await call("generate_character_glb", { preset: "ojol", outputPath: "ojol-a.glb" });
r = await call("generate_character_glb", { preset: "ojol", outputPath: "ojol-b.glb" });
check("deterministic bytes", fs.readFileSync(path.join(root, "ojol-a.glb"))
  .equals(fs.readFileSync(path.join(root, "ojol-b.glb"))));

// 11. Overwrite protection + scale validation
r = await call("generate_character_glb", { preset: "ojol", outputPath: "ojol-a.glb" });
check("glb overwrite refused by default", r.result.isError === true);
r = await call("generate_character_glb", { preset: "ojol", outputPath: "ojol-a.glb", overwrite: true });
check("overwrite:true works", r.result.isError === false);
r = await call("generate_character_glb", { preset: "ojol", outputPath: "x.glb", scale: 99 });
check("scale out of range rejected", r.result.isError === true);

// 12. Path traversal / absolute escape / wrong extension / symlink
for (const [label, p] of [
  ["dotdot escape", "../evil.glb"],
  ["nested escape", "assets/../../evil.glb"],
  ["absolute escape", "/tmp/charstudio-evil.glb"],
  ["wrong extension", "assets/evil.js"],
  ["no extension", "assets/evil"]
]) {
  r = await call("generate_character_glb", { preset: "ojol", outputPath: p });
  check("blocked: " + label, r.result.isError === true, r.result.content[0].text);
}
check("no evil file written", !fs.existsSync("/tmp/charstudio-evil.glb") &&
  !fs.existsSync(path.join(root, "..", "evil.glb")));
fs.symlinkSync(os.tmpdir(), path.join(root, "linkdir"));
r = await call("generate_character_glb", { preset: "ojol", outputPath: "linkdir/charstudio-evil2.glb" });
check("blocked: symlinked parent", r.result.isError === true, r.result.content[0].text);
check("no symlinked write", !fs.existsSync(path.join(os.tmpdir(), "charstudio-evil2.glb")));
const linkFile = path.join(root, "link.glb");
fs.symlinkSync(path.join(root, "ojol-a.glb"), linkFile);
r = await call("generate_character_glb", { preset: "dokter", outputPath: "link.glb", overwrite: true });
check("blocked: symlinked file", r.result.isError === true, r.result.content[0].text);

// 13. Unknown tool / modern stateless / version gate / ping / unknown method
r = await call("delete_everything", {});
check("unknown tool isError", r.result.isError === true);
r = await rpc("tools/call", {
  name: "list_character_presets", arguments: { limit: 2 },
  _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientInfo": { name: "codex", version: "test" } }
});
check("modern call resultType complete", r.result.resultType === "complete" && r.result.structuredContent.count === 2);
r = await rpc("tools/list", { _meta: { "io.modelcontextprotocol/protocolVersion": "2099-01-01" } });
check("unsupported version -32022", r.error && r.error.code === -32022);
r = await rpc("ping", {});
check("ping ok", r.result !== undefined);
r = await rpc("resources/list", {});
check("unknown method -32601", r.error && r.error.code === -32601);

// 14. index.html embeds the standalone server byte-for-byte
const html = fs.readFileSync(path.join(repoRoot, "index.html"), "utf8");
const m = html.match(/const MCP_SERVER_CODE = ("(?:[^"\\]|\\.)*");/);
check("index.html embeds MCP_SERVER_CODE", !!m);
check("embedded server == mcp/charstudio-mcp-server.mjs",
  m && JSON.parse(m[1]) === fs.readFileSync(serverPath, "utf8"));
check("index.html has Claude + Codex tabs",
  html.includes('data-mcptab="claude"') && html.includes('data-mcptab="codex"'));
check("index.html CDN pinned", html.includes("cdn.tailwindcss.com/3.4.17") && html.includes("three@0.160.0"));

proc.stdin.end();
await new Promise((res) => proc.on("exit", res));
check("stderr banner only, stdout pure JSON-RPC", stderr.includes("zero-dependency"));
fs.rmSync(root, { recursive: true, force: true });

for (const [name, ok, extra] of results) console.log((ok ? "PASS" : "FAIL") + "  " + name + (extra ? "  [" + extra + "]" : ""));
console.log("\n" + results.filter((x) => x[1]).length + "/" + results.length + " checks passed");
if (results.some((x) => !x[1])) process.exit(1);
