# Character Studio — 3D Mascot & Explainer Character Generator

![Character Studio lineup: Petugas Lapangan, Penjual Bakso, Driver Ojol, Dokter, Mahasiswi Hijab, and Kurir Hujan mascots generated as GLB by the Character Studio MCP server](docs/thumbnail.png)

*Thumbnail: six costume presets generated headless as `.glb` by this repo's
MCP server (`generate_character_glb`) and rendered from those files — the
simplified procedural mascot. Open the same recipes in the studio page for
the full-detail model.*

Procedural 3D mascot generator for explainer videos, stickers, and games:
**26 costume presets** (Nusantara-first — Penjual Bakso, Driver Ojol, Kurir
Hujan, Petugas Lapangan, Mahasiswi Hijab, …), **89 items in 10 categories**
(baju, luaran, bawahan, sepatu, topi, kacamata, masker, tas, leher, and 24
hand props), **7 poses**, **7 expressions**, and **12 manpu** comic effects.

Two ways to use it, one recipe format:

1. **Studio page** (`index.html`) — visual editor (Three.js): dress the
   character, pose it, add a speech bubble, then export a binary `.glb`,
   a transparent die-cut sticker `.png`, or a recipe `.json`. Works on
   GitHub Pages and as a local file; CDN libraries are version-pinned
   (Three.js 0.160.0, Tailwind 3.4.17).
2. **MCP server** (`mcp/charstudio-mcp-server.mjs`) — the same catalog for
   AI agents. One stdio file works in **Muse, Hermes, Claude Code, Claude
   Desktop, and Codex**. No `npm install`, no network, no API key.

- **License: MIT** (`LICENSE`), © 2026 Rama Nararya Anuraga (SAVOSARENTEAM).
  The server is **zero-dependency** — only Node.js built-ins — so the MCP
  package stays MIT-only. See `THIRD_PARTY_NOTICES.md` for the studio
  page's CDN components.
- Requires **Node.js ≥ 18** for the MCP server.
- Tools: `list_character_presets`, `list_character_items`,
  `get_character_recipe`, `build_character_recipe`,
  `generate_character_glb`.

## Honest scope of the headless GLB

`generate_character_glb` writes a valid glTF 2.0 binary built from colored
primitives: a simplified mascot (one named node per equipment slot, recipe
pose, feet at Y=0, ~1.9 m at scale 1, ~6–8k triangles). It is **not**
byte-identical to the studio's detailed model — fabric patterns
(batik/flanel), manpu effects, and the speech bubble are studio/2D features
and are not baked in, and there is no skeleton/animation (static posed
mesh, like the studio's own GLB export). The **recipe JSON is the source of
truth**: build it with the agent, then open it in `index.html`
(Resep .JSON → Terapkan JSON) for the full-detail GLB or sticker PNG.

## Security model

- Writes are confined to `CHARSTUDIO_OUTPUT_DIR`
  (default `./charstudio-output` under the launch working directory).
  `../` escapes, absolute paths outside the root, symlinked targets, and
  non-`.glb`/`.json` outputs are rejected.
- Existing files are **never overwritten** unless the call passes
  `overwrite: true`.
- Unknown preset/item/pose/expression/manpu IDs and unknown arguments are
  errors with suggestions — never silent fallbacks. stdout is JSON-RPC
  only; logs go to stderr.
- The studio page validates pasted recipe JSON against the same catalog
  before applying it.

Replace the two placeholders below everywhere:
`/ABSOLUTE/PATH/TO/character-3d-studio/mcp/charstudio-mcp-server.mjs` and
`/ABSOLUTE/PATH/TO/your-project/charstudio-output`.
Ready-made files live in `configs/`.

## Claude Code

```bash
claude mcp add --scope user --env CHARSTUDIO_OUTPUT_DIR=/ABSOLUTE/PATH/TO/your-project/charstudio-output --transport stdio charstudio -- node /ABSOLUTE/PATH/TO/character-3d-studio/mcp/charstudio-mcp-server.mjs
claude mcp list
```

Or commit a project `.mcp.json` (see `configs/claude-code.mcp.json`).
Inside a session, `/mcp` shows the server and its tools.

## Claude Desktop

Settings → Developer → Edit Config, paste `configs/claude-desktop.json`
into `claude_desktop_config.json`
(macOS `~/Library/Application Support/Claude/`, Windows `%APPDATA%\Claude\`,
Linux `~/.config/Claude/`), then quit and reopen the app completely.
Use absolute paths; on Windows double the backslashes in JSON.

## Codex

```bash
codex mcp add charstudio --env CHARSTUDIO_OUTPUT_DIR=/ABSOLUTE/PATH/TO/your-project/charstudio-output -- node /ABSOLUTE/PATH/TO/character-3d-studio/mcp/charstudio-mcp-server.mjs
codex mcp list
```

Or append `configs/codex-config.toml` to `~/.codex/config.toml`
(or `<repo>/.codex/config.toml` for a trusted project). The CLI, IDE
extension, and desktop app share this configuration.

## Hermes

Append `configs/hermes-config.yaml` to `~/.hermes/config.yaml`
(JSON variant: `configs/hermes.json`).

## Muse

Use `configs/muse-mcp.json` as the `mcp.json` stdio entry. No HTTP
gateway is needed; stdio is the supported transport for every client here.

## Example prompts

- “List the Nusantara presets, then generate Driver Ojol as
  `characters/ojol.glb`.”
- “Build a Kurir Hujan variant with a red umbrella and kaget expression,
  save the recipe to `recipes/kurir.json`, and generate the GLB.”
- “Make a lineup: Penjual Bakso, Dokter, and Mahasiswi Hijab as separate
  `.glb` files in `characters/`.”

Example recipes are in `examples/` (`ojol.recipe.json`,
`penjual-bakso.recipe.json`, `kurir-hujan-custom.recipe.json`).

## Tests

```bash
node tests/test-server.mjs   # or: npm test
```

Spawns the server over stdio and checks the protocol (legacy `initialize`
+ stateless `server/discover`), catalog counts, recipe validation, GLB
structure for all 26 presets, determinism, overwrite/traversal/symlink
protection, and that `index.html` embeds the standalone server
byte-for-byte.

## Agent skill

`skill/SKILL.md` + `skill/skill.yaml` package this tool as an agent skill
(when to use it, safe workflow, catalog summary, Godot integration notes).

---

## Ringkasan Bahasa Indonesia

Character Studio adalah generator maskot 3D prosedural buatan
Rama Nararya Anuraga (SAVOSARENTEAM), lisensi MIT: 26 preset kostum
(Nusantara + profesi), 89 barang dalam 10 kategori, 7 pose, 7 ekspresi,
12 efek manpu. Buka `index.html` untuk editor visualnya — ekspor .GLB,
sticker .PNG transparan, atau resep .JSON. Atau pakai server MCP
zero-dependency (`mcp/charstudio-mcp-server.mjs`, cukup Node.js ≥ 18,
tanpa `npm install`) dari Muse, Hermes, Claude Code/Desktop, dan Codex:
agen bisa me-list preset/barang, membangun & memvalidasi resep, dan
menulis .glb maskot prosedural langsung ke folder
`CHARSTUDIO_OUTPUT_DIR` (tidak menimpa file lama kecuali
`overwrite: true`). GLB headless adalah versi sederhana; resep JSON yang
sama dibuka di studio untuk model detail penuh + PNG transparan.
