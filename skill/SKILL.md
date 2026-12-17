---
name: character-3d-studio
description: Generate 3D mascot / explainer characters (26 Nusantara-first costume presets — penjual bakso, ojol, kurir hujan, dokter, mahasiswi hijab — 89 items, 7 poses, 7 expressions) as GLB + recipe JSON with Rama's Character Studio and its MIT zero-dependency MCP server. Use when a video, sticker set, game, or thumbnail needs an Indonesian explainer mascot — before buying stock mascots or hand-modelling one.
---

> **Muse note:** Tool buatan user sendiri — Character Studio, 3D Mascot & Explainer Character Generator, MIT © 2026 Rama Nararya Anuraga (SAVOSARENTEAM). Repo: https://github.com/aryanara20/character-3d-studio — studio `index.html`, MCP server `mcp/charstudio-mcp-server.mjs`, configs `configs/`, contoh resep `examples/`. Skill ini di `~/workspace/custom-skills/character-3d-studio/`. Screenshot/lineup dulu untuk dinilai user sebelum integrasi ke video/game; file hanya setelah dia bilang cocok.

# Character 3D Studio

## Kapan dipakai
- Maskot explainer/sticker untuk video (Bedah Film, Tips, drama, kids): satu karakter konsisten beda kostum/pose/ekspresi per adegan.
- NPC/maskot game chibi Indonesia (bakso, ojol, kurir, petani, guru) sebagai GLB statis berpose.
- Thumbnail/poster: lineup beberapa preset sekaligus.

Jangan pakai untuk karakter yang harus beranimasi rig/skeleton (GLB statis tanpa skeleton, pose dibakar), close-up realistis, atau rambut detail — katalog tidak punya kategori rambut; penutup kepala ada di `topi` (peci, blangkon, hijab, helm, caping, dll).

## Cara aman
1. **Audit teks dulu.** Baca HTML/kode server sebagai teks; jangan jalankan script tak dikenal dari unduhan. Studio memuat Three.js 0.160.0 + Tailwind 3.4.17 ter-pin dari CDN.
2. **Jalur MCP (sudah terbukti, 75/75 test):** server `charstudio-mcp-server.mjs` zero-dependency (Node built-ins saja, tanpa `npm install`), dual-era `initialize` + `server/discover`, tulis hanya ke `CHARSTUDIO_OUTPUT_DIR` (default `./charstudio-output`), tanpa overwrite kecuali `overwrite:true`, ID/argumen tak dikenal ditolak dengan saran. Tools: `list_character_presets`, `list_character_items`, `get_character_recipe`, `build_character_recipe`, `generate_character_glb`. Jalankan hanya server dari repo yang sudah diaudit.
3. **Jalur manual:** user membuka `index.html`, pilih kostum/barang, atur pose/ekspresi/manpu/bubble, ekspor GLB/PNG transparan/resep JSON. Tab Ekspor → MCP Bridge berisi server yang sama persis (byte-per-byte) + config Muse/Hermes/Claude/Codex + payload tool-call karakter yang sedang tampil.
4. **Resep JSON = sumber kebenaran.** Simpan resep di repo project; GLB/PNG bisa di-generate ulang kapan pun. Resep dari MCP dibuka di studio lewat Resep .JSON → Terapkan JSON (divalidasi ketat terhadap katalog), dan sebaliknya.

## Jujur soal GLB headless
`generate_character_glb` menghasilkan maskot prosedural sederhana dari primitif berwarna (±6–8 ribu tris, ±1,9 m di scale 1, kaki di Y=0, satu node bernama per slot: `topi_peci`, `tangan_kanan_mangkok_bakso`, dst). Bukan model detail studio: pola batik/flanel, efek manpu, dan bubble teks adalah fitur studio/2D dan tidak dibakar ke GLB. Untuk model detail penuh atau sticker PNG transparan, buka resepnya di `index.html` dan ekspor dari sana.

## Katalog (terverifikasi dari kode)
- **26 preset kostum** — Nusantara (8): petugas_lapangan, penjual_bakso, kurir_hujan, pelajar, petani, ojol, pendekar (Budaya Jawa), mahasiswi_hijab. Profesi (14): pekerja_kantor, dokter, koki, guru, polisi, wisudawan, barista, pemadam, astronot, montir, programmer, reporter, podcaster, atlet. Umum (4): sultan, liburan, rebahan, belanja.
- **89 item, 10 kategori:** baju 12, luaran 8, bawahan 6, sepatu 5, topi 13, kacamata 5, masker 5 (termasuk kumis), tas 4, leher 7, benda 24 (megafon, laptop, payung, mangkok_bakso, kardus, bendera, dll). Slot resep 11: kategori di atas minus benda, plus `tangan_kanan`/`tangan_kiri` yang mengambil item benda.
- **7 pose:** marah_menunjuk, ramah_melambai, santai, berpikir, siap_kerja, berlari, tpose. **7 ekspresi:** marah, senang, kaget, bingung, datar, mengantuk, percaya_diri. **12 manpu:** marah, uap, murung, kilau, tanya, pusing, keringat, hati, merona, kaget, ide, tidur.
- Warna per slot bisa di-override (`colors: {slot: "#rrggbb"}`); kalibrasi halus per slot topi/kacamata/masker/leher/tas/tangan (`x,y,z` ±0,15, `r` ±45°, `s` 0,7–1,35) ikut diterapkan ke GLB headless.
- Mengganti equipped/colors membersihkan ID preset di resep (jadi custom); ganti pose/ekspresi/manpu/bubble mempertahankan ID preset.

Pilihan cepat: explainer marah-marah → petugas_lapangan (megafon, marah_menunjuk); kuliner → penjual_bakso; pengiriman/hujan → ojol atau kurir_hujan; edukasi → guru/pelajar/mahasiswi_hijab; kantor/deadline → pekerja_kantor/programmer.

## Integrasi Godot / video
- GLB statis: impor sebagai MeshInstance3D, skala seragam dari `scale` (0,1–5) atau di editor; pivot kaki di Y=0 jadi langsung nempel lantai. Animasi gerak pakai tween node (bobbing, squash) — tidak ada skeleton.
- Varian adegan = generate ulang GLB per pose/ekspresi dari resep yang sama, atau ekspor PNG transparan dari studio untuk overlay 2D.
- Lineup banyak karakter: satu file per preset, nama file dari ID preset; deterministik — resep sama menghasilkan byte GLB sama.
- Kredit di README/deskripsi: "Characters generated with Character Studio by Rama Nararya Anuraga (SAVOSARENTEAM), MIT."

## Lisensi & kredit
MIT © 2026 Rama Nararya Anuraga (SAVOSARENTEAM) — studio, server, katalog, dan aset hasil generate bebas dipakai komersial. Third-party UI studio (Three.js, Tailwind — MIT; font Plus Jakarta Sans/Inter/JetBrains Mono — OFL; lihat `THIRD_PARTY_NOTICES.md`) tidak ikut ke aset ekspor.
