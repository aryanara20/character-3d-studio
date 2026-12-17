#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Copyright (c) 2026 Rama Nararya Anuraga (SAVOSARENTEAM)
//
// Character Studio - 3D Mascot & Explainer Character Generator MCP Server v1.0.0
// Zero-dependency Model Context Protocol server over stdio.
// Works with Muse, Hermes, Claude Code, Claude Desktop, and Codex:
// every client launches this same file as a local stdio subprocess.
//
// License note: this file is MIT and imports only Node.js built-ins
// (node:fs, node:path, node:crypto). It intentionally does NOT depend on
// @modelcontextprotocol/sdk, so no third-party license (the SDK v2 line
// is Apache-2.0) is pulled into the package and npm install is not
// required. See LICENSE and THIRD_PARTY_NOTICES.md.
//
// What it does, honestly:
// - The catalog below (26 costume presets, 89 items in 10 categories,
//   7 poses, 7 expressions, 12 manpu comic effects) is copied from the
//   Character Studio web page (index.html), so recipes built here load
//   in the studio unchanged, and studio recipes validate here.
// - generate_character_glb writes a valid glTF 2.0 binary (.glb) built
//   headless from colored primitives: a simplified procedural mascot
//   (head, torso, arms in the recipe pose, legs, shoes, hat, glasses,
//   mask, bag, neck item, hand props) with one named node per slot.
//   It is NOT byte-identical to the studio's detailed model: patterns
//   (batik/flanel), manpu effects, and the speech bubble are 2D/studio
//   features and are not baked into the GLB. For the full-detail model
//   or a transparent sticker PNG, open the recipe in index.html and
//   export there. The recipe JSON is the source of truth either way.
//
// Security model:
// - stdout carries JSON-RPC only; all logging goes to stderr.
// - File writes are confined to CHARSTUDIO_OUTPUT_DIR (default:
//   ./charstudio-output under the working directory the client launched
//   the server from). Absolute paths and ".." escapes outside that root
//   are rejected, symlinked targets are refused, and existing files are
//   never overwritten unless the caller passes overwrite: true.
// - Only .glb (generate_character_glb) and .json (build_character_recipe
//   with outputPath) outputs are allowed. Inputs are schema-checked
//   server-side; unknown preset/item/pose/expression/manpu IDs and
//   unknown argument keys are errors, never silent fallbacks.
// - No network access, no shell execution, no eval.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const SERVER_INFO = { name: "character-studio-3d", title: "Character Studio - 3D Mascot Generator", version: "1.0.0" };
const SUPPORTED_VERSIONS = ["2026-07-28", "2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const LEGACY_FALLBACK_VERSION = "2025-06-18";
const MAX_LINE_BYTES = 1024 * 1024;
const OUTPUT_ROOT = path.resolve(process.env.CHARSTUDIO_OUTPUT_DIR || path.join(process.cwd(), "charstudio-output"));

// ---------------------------------------------------------------------------
// Catalog copied from index.html (Character Studio). IDs are stable: recipes
// reference items by these IDs, so do not rename them.
// ---------------------------------------------------------------------------
const CATALOG = {
  "baju": [
    {
      "id": "batik",
      "name": "Batik",
      "color": "#854D27",
      "tags": "batik, nusantara, rt, formal, jawa",
      "group": "nusantara"
    },
    {
      "id": "kemeja",
      "name": "Kemeja polos",
      "color": "#E2E8F0",
      "tags": "kantor, formal, pegawai, guru, wawancara",
      "group": "profesi"
    },
    {
      "id": "medis",
      "name": "Baju medis",
      "color": "#0D9488",
      "tags": "dokter, perawat, medis, rumah sakit, klinik",
      "group": "profesi"
    },
    {
      "id": "kaos",
      "name": "Kaos santai",
      "color": "#3B82F6",
      "tags": "santai, kasual, bakso, sehari-hari",
      "group": "all"
    },
    {
      "id": "hoodie",
      "name": "Hoodie",
      "color": "#374151",
      "tags": "programmer, dingin, mahasiswa, gamer",
      "group": "all"
    },
    {
      "id": "jas_hujan",
      "name": "Jas hujan",
      "color": "#EAB308",
      "tags": "hujan, kehujanan, kurir, basah, badai",
      "group": "all"
    },
    {
      "id": "flanel",
      "name": "Kemeja flanel",
      "color": "#B91C1C",
      "tags": "barista, kafe, kotak, santai",
      "group": "all"
    },
    {
      "id": "sma",
      "name": "Seragam SMA",
      "color": "#F8FAFC",
      "tags": "pelajar, sekolah, sma, murid",
      "group": "nusantara"
    },
    {
      "id": "dress_bunga",
      "name": "Dress bunga",
      "color": "#FB7185",
      "tags": "liburan, bunga, santai, manis",
      "group": "all"
    },
    {
      "id": "piyama",
      "name": "Piyama",
      "color": "#60A5FA",
      "tags": "tidur, rumah, malam, rebahan",
      "group": "all"
    },
    {
      "id": "olahraga",
      "name": "Baju olahraga",
      "color": "#EF4444",
      "tags": "atlet, lari, sehat, sport",
      "group": "profesi"
    },
    {
      "id": "astronot",
      "name": "Baju astronot",
      "color": "#F1F5F9",
      "tags": "astronot, luar angkasa, sains",
      "group": "profesi"
    }
  ],
  "luaran": [
    {
      "id": "rompi_lapangan",
      "name": "Rompi lapangan",
      "color": "#EA580C",
      "openFront": true,
      "tags": "lapangan, proyek, rt, parkir, oranye",
      "group": "profesi"
    },
    {
      "id": "celemek",
      "name": "Celemek",
      "color": "#D97706",
      "openFront": false,
      "tags": "koki, masak, dapur, barista, restoran",
      "group": "profesi"
    },
    {
      "id": "jas_dokter",
      "name": "Jas dokter",
      "color": "#FFFFFF",
      "openFront": true,
      "tags": "dokter, lab, ilmuwan, medis",
      "group": "profesi"
    },
    {
      "id": "blazer",
      "name": "Blazer / Jas",
      "color": "#1E293B",
      "openFront": true,
      "tags": "kantor, bos, ceo, presenter, formal",
      "group": "profesi"
    },
    {
      "id": "jaket_ojol",
      "name": "Jaket ojol",
      "color": "#16A34A",
      "openFront": true,
      "tags": "ojol, kurir, antar, paket, nusantara",
      "group": "nusantara"
    },
    {
      "id": "cardigan",
      "name": "Cardigan",
      "color": "#78350F",
      "openFront": true,
      "tags": "guru, dosen, hangat, santai",
      "group": "all"
    },
    {
      "id": "jaket_pemadam",
      "name": "Jaket pemadam",
      "color": "#DC2626",
      "openFront": true,
      "tags": "pemadam, api, darurat, penyelamat",
      "group": "profesi"
    },
    {
      "id": "toga",
      "name": "Jubah toga",
      "color": "#18181B",
      "openFront": false,
      "tags": "wisuda, sarjana, lulus, kampus",
      "group": "profesi"
    }
  ],
  "bawahan": [
    {
      "id": "celana_panjang",
      "name": "Celana panjang",
      "color": "#1E293B",
      "tags": "kantor, formal, rapi, kerja",
      "group": "all"
    },
    {
      "id": "jeans",
      "name": "Celana jeans",
      "color": "#1E40AF",
      "tags": "santai, kasual, montir, jalan",
      "group": "all"
    },
    {
      "id": "celana_medis",
      "name": "Celana medis",
      "color": "#0F766E",
      "tags": "dokter, medis, perawat",
      "group": "profesi"
    },
    {
      "id": "celana_kargo",
      "name": "Celana kargo",
      "color": "#57534E",
      "tags": "lapangan, proyek, kurir",
      "group": "profesi"
    },
    {
      "id": "celana_pendek",
      "name": "Celana pendek",
      "color": "#475569",
      "tags": "olahraga, rumah, liburan",
      "group": "all"
    },
    {
      "id": "sarung",
      "name": "Sarung",
      "color": "#065F46",
      "tags": "sarung, nusantara, jawa, ronda",
      "group": "nusantara"
    }
  ],
  "sepatu": [
    {
      "id": "pantofel",
      "name": "Pantofel",
      "color": "#18181B",
      "tags": "kantor, formal, bos",
      "group": "profesi"
    },
    {
      "id": "sneakers",
      "name": "Sneakers",
      "color": "#E2E8F0",
      "tags": "santai, jalan, kurir, mahasiswa",
      "group": "all"
    },
    {
      "id": "boots",
      "name": "Boots",
      "color": "#78350F",
      "tags": "proyek, hujan, montir, pemadam",
      "group": "profesi"
    },
    {
      "id": "sandal",
      "name": "Sandal",
      "color": "#0EA5E9",
      "tags": "rumah, bakso, santai, nusantara",
      "group": "nusantara"
    },
    {
      "id": "sport",
      "name": "Sepatu sport",
      "color": "#EF4444",
      "tags": "atlet, lari, olahraga",
      "group": "profesi"
    }
  ],
  "topi": [
    {
      "id": "peci",
      "name": "Peci",
      "color": "#18181B",
      "topY": 1.08,
      "tags": "peci, nusantara, rt, bapak, indonesia",
      "group": "nusantara"
    },
    {
      "id": "baseball",
      "name": "Topi baseball",
      "color": "#1E293B",
      "topY": 1.04,
      "tags": "montir, santai, kurir, jalan",
      "group": "all"
    },
    {
      "id": "helm_proyek",
      "name": "Helm proyek",
      "color": "#FACC15",
      "topY": 1.08,
      "tags": "proyek, konstruksi, arsitek, lapangan",
      "group": "profesi"
    },
    {
      "id": "topi_koki",
      "name": "Topi koki",
      "color": "#FFFFFF",
      "topY": 1.32,
      "tags": "koki, chef, masak, dapur",
      "group": "profesi"
    },
    {
      "id": "caping",
      "name": "Caping petani",
      "color": "#D4A373",
      "topY": 1.24,
      "tags": "petani, sawah, desa, nusantara",
      "group": "nusantara"
    },
    {
      "id": "blangkon",
      "name": "Blangkon",
      "color": "#78350F",
      "topY": 1.04,
      "tags": "jawa, blangkon, adat, nusantara",
      "group": "nusantara"
    },
    {
      "id": "kupluk",
      "name": "Kupluk (Beanie)",
      "color": "#DC2626",
      "topY": 1.12,
      "tags": "dingin, barista, kreatif, santai",
      "group": "all"
    },
    {
      "id": "hijab",
      "name": "Hijab / Kerudung",
      "color": "#BE185D",
      "topY": 1.04,
      "tags": "hijab, kerudung, muslimah, sopan, nusantara",
      "group": "nusantara"
    },
    {
      "id": "helm_ojol",
      "name": "Helm ojol",
      "color": "#16A34A",
      "topY": 1.08,
      "tags": "ojol, kurir, motor, paket, nusantara",
      "group": "nusantara"
    },
    {
      "id": "wisuda",
      "name": "Topi wisuda",
      "color": "#18181B",
      "topY": 1.14,
      "tags": "wisuda, sarjana, toga, lulus",
      "group": "profesi"
    },
    {
      "id": "polisi",
      "name": "Topi polisi",
      "color": "#1E293B",
      "topY": 1.14,
      "tags": "polisi, satpam, keamanan, hukum",
      "group": "profesi"
    },
    {
      "id": "koboi",
      "name": "Topi koboi",
      "color": "#78350F",
      "topY": 1.18,
      "tags": "koboi, petualang, barat, santai",
      "group": "all"
    },
    {
      "id": "mahkota",
      "name": "Mahkota",
      "color": "#F59E0B",
      "topY": 1.16,
      "tags": "sultan, raja, juara, kaya",
      "group": "all"
    }
  ],
  "kacamata": [
    {
      "id": "pelindung",
      "name": "Kacamata pelindung",
      "color": "#FACC15",
      "tags": "lab, proyek, medis, aman, ilmuwan",
      "group": "profesi"
    },
    {
      "id": "hitam",
      "name": "Kacamata hitam",
      "color": "#09090B",
      "tags": "keren, sultan, liburan, gaya",
      "group": "all"
    },
    {
      "id": "bulat",
      "name": "Kacamata bulat",
      "color": "#18181B",
      "tags": "pintar, dosen, pelajar, programmer",
      "group": "profesi"
    },
    {
      "id": "kotak",
      "name": "Kacamata kotak",
      "color": "#27272A",
      "tags": "kantor, serius, formal, kerja",
      "group": "profesi"
    },
    {
      "id": "baca",
      "name": "Kacamata baca",
      "color": "#78350F",
      "tags": "bapak, senior, guru, baca",
      "group": "all"
    }
  ],
  "masker": [
    {
      "id": "masker_medis",
      "name": "Masker medis",
      "color": "#38BDF8",
      "tags": "dokter, medis, sehat, polusi",
      "group": "profesi"
    },
    {
      "id": "masker_kain",
      "name": "Masker kain",
      "color": "#18181B",
      "tags": "ojol, kurir, motor, debu",
      "group": "all"
    },
    {
      "id": "n95",
      "name": "Masker N95",
      "color": "#F8FAFC",
      "tags": "medis, proyek, aman, polusi",
      "group": "profesi"
    },
    {
      "id": "respirator",
      "name": "Respirator",
      "color": "#334155",
      "tags": "pemadam, lab, kimia, proyek",
      "group": "profesi"
    },
    {
      "id": "kumis",
      "name": "Kumis / Jenggot",
      "color": "#27272A",
      "tags": "bapak, bakso, rt, senior, nusantara",
      "group": "nusantara"
    }
  ],
  "tas": [
    {
      "id": "ransel",
      "name": "Tas ransel",
      "color": "#2563EB",
      "tags": "sekolah, kuliah, kerja, travel",
      "group": "all"
    },
    {
      "id": "box_kurir",
      "name": "Box kurir",
      "color": "#16A34A",
      "tags": "ojol, kurir, paket, makanan",
      "group": "nusantara"
    },
    {
      "id": "selempang",
      "name": "Tas selempang",
      "color": "#78350F",
      "tags": "santai, reporter, jalan, kurir",
      "group": "all"
    },
    {
      "id": "tas_pinggang",
      "name": "Tas pinggang",
      "color": "#18181B",
      "tags": "pedagang, bakso, pasar, santai",
      "group": "nusantara"
    }
  ],
  "leher": [
    {
      "id": "id_card",
      "name": "Kartu identitas",
      "color": "#2563EB",
      "tags": "kantor, pegawai, medis, panitia",
      "group": "profesi"
    },
    {
      "id": "dasi",
      "name": "Dasi",
      "color": "#DC2626",
      "tags": "kantor, bos, formal, ceo",
      "group": "profesi"
    },
    {
      "id": "dasi_kupu",
      "name": "Dasi kupu-kupu",
      "color": "#18181B",
      "tags": "pesta, profesor, pelayan",
      "group": "profesi"
    },
    {
      "id": "stetoskop",
      "name": "Stetoskop",
      "color": "#334155",
      "tags": "dokter, medis, klinik, rumah sakit",
      "group": "profesi"
    },
    {
      "id": "syal",
      "name": "Syal",
      "color": "#E11D48",
      "tags": "dingin, hujan, liburan",
      "group": "all"
    },
    {
      "id": "handuk",
      "name": "Handuk leher",
      "color": "#F8FAFC",
      "tags": "bakso, pedagang, olahraga, nusantara",
      "group": "nusantara"
    },
    {
      "id": "kalung",
      "name": "Kalung emas",
      "color": "#FBBF24",
      "tags": "sultan, kaya, gaya",
      "group": "all"
    }
  ],
  "benda": [
    {
      "id": "megafon",
      "name": "Megafon",
      "color": "#EF4444",
      "tags": "pengumuman, rt, lapangan, demo",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.04,
          0.05
        ],
        "rot": [
          0.15,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "laptop",
      "name": "Laptop",
      "color": "#94A3B8",
      "tags": "kantor, kerja, programmer, belajar",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.06,
          0.08
        ],
        "rot": [
          0.15,
          -0.2,
          0
        ],
        "type": "cradle"
      }
    },
    {
      "id": "mikrofon",
      "name": "Mikrofon",
      "color": "#334155",
      "tags": "pidato, reporter, mc, wawancara",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.04,
          0.02
        ],
        "rot": [
          0.25,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "mug",
      "name": "Mug",
      "color": "#2563EB",
      "tags": "kopi, teh, kantor, begadang",
      "group": "all",
      "grip": {
        "pos": [
          0,
          0.02,
          0.06
        ],
        "rot": [
          0,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "payung",
      "name": "Payung",
      "color": "#2563EB",
      "tags": "hujan, kehujanan, basah, teduh",
      "group": "all",
      "grip": {
        "pos": [
          0,
          0.02,
          0.02
        ],
        "rot": [
          -0.25,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "hp",
      "name": "Smartphone",
      "color": "#18181B",
      "tags": "hp, chat, ojol, konten, berita",
      "group": "all",
      "grip": {
        "pos": [
          0,
          0.04,
          0.04
        ],
        "rot": [
          0.35,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "buku",
      "name": "Buku",
      "color": "#16A34A",
      "tags": "belajar, sekolah, guru, dosen",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.05,
          0.06
        ],
        "rot": [
          0.25,
          0,
          0
        ],
        "type": "cradle"
      }
    },
    {
      "id": "clipboard",
      "name": "Clipboard",
      "color": "#B45309",
      "tags": "cek, data, dokter, proyek",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.05,
          0.06
        ],
        "rot": [
          0.35,
          0,
          0
        ],
        "type": "cradle"
      }
    },
    {
      "id": "kopi_cup",
      "name": "Kopi Cup",
      "color": "#D97706",
      "tags": "kopi, barista, kafe, santai",
      "group": "all",
      "grip": {
        "pos": [
          0,
          0.03,
          0.04
        ],
        "rot": [
          0,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "tas_belanja",
      "name": "Tas Belanja",
      "color": "#EC4899",
      "tags": "belanja, pasar, promo, diskon",
      "group": "all",
      "grip": {
        "pos": [
          0,
          -0.14,
          0.02
        ],
        "rot": [
          0,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "koper",
      "name": "Koper",
      "color": "#475569",
      "tags": "bisnis, kantor, bos, travel",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          -0.16,
          0.02
        ],
        "rot": [
          0,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "kardus",
      "name": "Kardus Paket",
      "color": "#D97706",
      "tags": "kurir, paket, kirim, logistik",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.08,
          0.08
        ],
        "rot": [
          0,
          0,
          0
        ],
        "type": "cradle"
      }
    },
    {
      "id": "sapu",
      "name": "Sapu",
      "color": "#A16207",
      "tags": "bersih, rumah, petugas",
      "group": "all",
      "grip": {
        "pos": [
          0,
          0,
          0.03
        ],
        "rot": [
          0.2,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "spatula",
      "name": "Spatula",
      "color": "#94A3B8",
      "tags": "koki, masak, dapur, chef",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.04,
          0.02
        ],
        "rot": [
          0.2,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "palu",
      "name": "Palu",
      "color": "#78350F",
      "tags": "tukang, proyek, bangun, hakim",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.04,
          0.02
        ],
        "rot": [
          0.25,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "kunci_inggris",
      "name": "Kunci Inggris",
      "color": "#64748B",
      "tags": "montir, bengkel, servis",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.04,
          0.02
        ],
        "rot": [
          0.2,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "kamera",
      "name": "Kamera",
      "color": "#18181B",
      "tags": "foto, konten, wisata, wartawan",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.04,
          0.06
        ],
        "rot": [
          0,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "senter",
      "name": "Senter",
      "color": "#FACC15",
      "tags": "malam, ronda, gelap, detektif",
      "group": "all",
      "grip": {
        "pos": [
          0,
          0.02,
          0.06
        ],
        "rot": [
          1.5707963267948966,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "bendera",
      "name": "Bendera",
      "color": "#DC2626",
      "tags": "merdeka, indonesia, semangat, lomba",
      "group": "nusantara",
      "grip": {
        "pos": [
          0,
          0.06,
          0.02
        ],
        "rot": [
          0.1,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "piala",
      "name": "Piala",
      "color": "#F59E0B",
      "tags": "juara, menang, sukses, wisuda",
      "group": "all",
      "grip": {
        "pos": [
          0,
          0.06,
          0.04
        ],
        "rot": [
          0,
          0,
          0
        ],
        "type": "cradle"
      }
    },
    {
      "id": "mangkok_bakso",
      "name": "Mangkok Bakso",
      "color": "#F8FAFC",
      "tags": "bakso, makan, kuliner, pedagang",
      "group": "nusantara",
      "grip": {
        "pos": [
          0,
          0.07,
          0.08
        ],
        "rot": [
          0,
          0,
          0
        ],
        "type": "cradle"
      }
    },
    {
      "id": "papan_tulis",
      "name": "Papan Tulis",
      "color": "#1E293B",
      "tags": "guru, kelas, edukasi, info",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.08,
          0.05
        ],
        "rot": [
          0.1,
          0,
          0
        ],
        "type": "cradle"
      }
    },
    {
      "id": "mic_podcast",
      "name": "Mic Podcast",
      "color": "#18181B",
      "tags": "podcast, studio, konten, siaran",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.05,
          0.04
        ],
        "rot": [
          0.2,
          0,
          0
        ],
        "type": "handle"
      }
    },
    {
      "id": "stetoskop_hand",
      "name": "Stetoskop Genggam",
      "color": "#334155",
      "tags": "dokter, periksa, medis",
      "group": "profesi",
      "grip": {
        "pos": [
          0,
          0.02,
          0.04
        ],
        "rot": [
          0.3,
          0,
          0
        ],
        "type": "handle"
      }
    }
  ]
};
const PRESETS = [
  {
    "id": "petugas_lapangan",
    "name": "Petugas Lapangan",
    "group": "nusantara",
    "tags": "rt, lapangan, rompi, peci, batik, megafon, marah",
    "cfg": {
      "baju": "batik",
      "luaran": "rompi_lapangan",
      "bawahan": "celana_panjang",
      "sepatu": "pantofel",
      "topi": "peci",
      "kacamata": "",
      "masker": "",
      "tas": "",
      "leher": "",
      "tangan_kanan": "megafon",
      "tangan_kiri": "",
      "pose": "marah_menunjuk",
      "expr": "marah",
      "bubble": "Kok bisa?"
    }
  },
  {
    "id": "penjual_bakso",
    "name": "Penjual Bakso",
    "group": "nusantara",
    "tags": "bakso, pedagang, kuliner, handuk, mangkok, kumis",
    "cfg": {
      "baju": "kaos",
      "luaran": "",
      "bawahan": "jeans",
      "sepatu": "sandal",
      "topi": "peci",
      "kacamata": "",
      "masker": "kumis",
      "tas": "tas_pinggang",
      "leher": "handuk",
      "tangan_kanan": "mangkok_bakso",
      "tangan_kiri": "",
      "pose": "ramah_melambai",
      "expr": "senang",
      "bubble": "Bakso hangat!"
    }
  },
  {
    "id": "pekerja_kantor",
    "name": "Pekerja Kantor",
    "group": "profesi",
    "tags": "kantor, pegawai, karyawan, laptop, dasi, rapat",
    "cfg": {
      "baju": "kemeja",
      "luaran": "blazer",
      "bawahan": "celana_panjang",
      "sepatu": "pantofel",
      "topi": "",
      "kacamata": "kotak",
      "masker": "",
      "tas": "",
      "leher": "id_card",
      "tangan_kanan": "laptop",
      "tangan_kiri": "",
      "pose": "siap_kerja",
      "expr": "datar",
      "bubble": "Deadline hari ini!"
    }
  },
  {
    "id": "dokter",
    "name": "Dokter / Perawat",
    "group": "profesi",
    "tags": "dokter, perawat, medis, sibuk, stetoskop, masker",
    "cfg": {
      "baju": "medis",
      "luaran": "jas_dokter",
      "bawahan": "celana_medis",
      "sepatu": "sneakers",
      "topi": "",
      "kacamata": "pelindung",
      "masker": "masker_medis",
      "tas": "",
      "leher": "stetoskop",
      "tangan_kanan": "clipboard",
      "tangan_kiri": "",
      "pose": "siap_kerja",
      "expr": "senang",
      "bubble": "Jaga kesehatan!"
    }
  },
  {
    "id": "koki",
    "name": "Koki / Chef",
    "group": "profesi",
    "tags": "koki, chef, masak, dapur, celemek, spatula",
    "cfg": {
      "baju": "kemeja",
      "luaran": "celemek",
      "bawahan": "celana_panjang",
      "sepatu": "pantofel",
      "topi": "topi_koki",
      "kacamata": "",
      "masker": "",
      "tas": "",
      "leher": "",
      "tangan_kanan": "spatula",
      "tangan_kiri": "",
      "pose": "ramah_melambai",
      "expr": "senang",
      "bubble": "Siap saji!"
    }
  },
  {
    "id": "kurir_hujan",
    "name": "Kurir Hujan",
    "group": "nusantara",
    "tags": "kurir, hujan, kehujanan, basah, jas hujan, payung, paket",
    "cfg": {
      "baju": "jas_hujan",
      "luaran": "",
      "bawahan": "celana_kargo",
      "sepatu": "boots",
      "topi": "helm_ojol",
      "kacamata": "",
      "masker": "masker_kain",
      "tas": "box_kurir",
      "leher": "",
      "tangan_kanan": "payung",
      "tangan_kiri": "kardus",
      "pose": "berlari",
      "expr": "bingung",
      "manpu": [
        "keringat"
      ],
      "bubble": "Hujan deras!"
    }
  },
  {
    "id": "pelajar",
    "name": "Pelajar SMA",
    "group": "nusantara",
    "tags": "pelajar, sekolah, sma, buku, ransel, belajar",
    "cfg": {
      "baju": "sma",
      "luaran": "",
      "bawahan": "celana_panjang",
      "sepatu": "sneakers",
      "topi": "",
      "kacamata": "bulat",
      "masker": "",
      "tas": "ransel",
      "leher": "dasi",
      "tangan_kanan": "buku",
      "tangan_kiri": "",
      "pose": "berpikir",
      "expr": "bingung",
      "bubble": "Ujian besok?!"
    }
  },
  {
    "id": "guru",
    "name": "Guru / Dosen",
    "group": "profesi",
    "tags": "guru, dosen, mengajar, sekolah, papan tulis",
    "cfg": {
      "baju": "kemeja",
      "luaran": "cardigan",
      "bawahan": "celana_panjang",
      "sepatu": "pantofel",
      "topi": "",
      "kacamata": "baca",
      "masker": "",
      "tas": "",
      "leher": "",
      "tangan_kanan": "papan_tulis",
      "tangan_kiri": "",
      "pose": "siap_kerja",
      "expr": "senang",
      "bubble": "Ada pertanyaan?"
    }
  },
  {
    "id": "polisi",
    "name": "Polisi / Satpam",
    "group": "profesi",
    "tags": "polisi, satpam, keamanan, hukum, senter",
    "cfg": {
      "baju": "kemeja",
      "luaran": "rompi_lapangan",
      "bawahan": "celana_panjang",
      "sepatu": "boots",
      "topi": "polisi",
      "kacamata": "hitam",
      "masker": "",
      "tas": "",
      "leher": "id_card",
      "tangan_kanan": "senter",
      "tangan_kiri": "",
      "pose": "marah_menunjuk",
      "expr": "percaya_diri",
      "bubble": "Tertib ya!"
    }
  },
  {
    "id": "petani",
    "name": "Petani Nusantara",
    "group": "nusantara",
    "tags": "petani, sawah, caping, desa, nusantara",
    "cfg": {
      "baju": "kaos",
      "luaran": "",
      "bawahan": "celana_pendek",
      "sepatu": "boots",
      "topi": "caping",
      "kacamata": "",
      "masker": "",
      "tas": "",
      "leher": "handuk",
      "tangan_kanan": "sapu",
      "tangan_kiri": "",
      "pose": "ramah_melambai",
      "expr": "senang",
      "bubble": "Panen raya!"
    }
  },
  {
    "id": "ojol",
    "name": "Driver Ojol",
    "group": "nusantara",
    "tags": "ojol, ojek, kurir, motor, paket, hp",
    "cfg": {
      "baju": "kaos",
      "luaran": "jaket_ojol",
      "bawahan": "jeans",
      "sepatu": "sneakers",
      "topi": "helm_ojol",
      "kacamata": "",
      "masker": "masker_kain",
      "tas": "box_kurir",
      "leher": "",
      "tangan_kanan": "hp",
      "tangan_kiri": "",
      "pose": "siap_kerja",
      "expr": "senang",
      "bubble": "Sesuai titik ya!"
    }
  },
  {
    "id": "pendekar",
    "name": "Budaya Jawa",
    "group": "nusantara",
    "tags": "jawa, blangkon, batik, sarung, adat, nusantara",
    "cfg": {
      "baju": "batik",
      "luaran": "",
      "bawahan": "sarung",
      "sepatu": "sandal",
      "topi": "blangkon",
      "kacamata": "",
      "masker": "kumis",
      "tas": "",
      "leher": "",
      "tangan_kanan": "bendera",
      "tangan_kiri": "",
      "pose": "ramah_melambai",
      "expr": "percaya_diri",
      "bubble": "Sugeng rawuh!"
    }
  },
  {
    "id": "wisudawan",
    "name": "Wisudawan",
    "group": "profesi",
    "tags": "wisuda, sarjana, lulus, toga, piala",
    "cfg": {
      "baju": "kemeja",
      "luaran": "toga",
      "bawahan": "celana_panjang",
      "sepatu": "pantofel",
      "topi": "wisuda",
      "kacamata": "",
      "masker": "",
      "tas": "",
      "leher": "dasi",
      "tangan_kanan": "piala",
      "tangan_kiri": "",
      "pose": "ramah_melambai",
      "expr": "senang",
      "manpu": [
        "kilau"
      ],
      "bubble": "Akhirnya lulus!"
    }
  },
  {
    "id": "barista",
    "name": "Barista Kafe",
    "group": "profesi",
    "tags": "barista, kopi, kafe, celemek, flanel",
    "cfg": {
      "baju": "flanel",
      "luaran": "celemek",
      "bawahan": "jeans",
      "sepatu": "sneakers",
      "topi": "kupluk",
      "kacamata": "bulat",
      "masker": "",
      "tas": "",
      "leher": "",
      "tangan_kanan": "kopi_cup",
      "tangan_kiri": "",
      "pose": "ramah_melambai",
      "expr": "senang",
      "bubble": "Kopi susu satu!"
    }
  },
  {
    "id": "pemadam",
    "name": "Pemadam Kebakaran",
    "group": "profesi",
    "tags": "pemadam, api, darurat, helm, respirator",
    "cfg": {
      "baju": "kaos",
      "luaran": "jaket_pemadam",
      "bawahan": "celana_kargo",
      "sepatu": "boots",
      "topi": "helm_proyek",
      "kacamata": "pelindung",
      "masker": "respirator",
      "tas": "",
      "leher": "",
      "tangan_kanan": "palu",
      "tangan_kiri": "",
      "pose": "siap_kerja",
      "expr": "percaya_diri",
      "bubble": "Siap siaga!"
    }
  },
  {
    "id": "astronot",
    "name": "Astronot",
    "group": "profesi",
    "tags": "astronot, luar angkasa, sains, roket",
    "cfg": {
      "baju": "astronot",
      "luaran": "",
      "bawahan": "celana_panjang",
      "sepatu": "boots",
      "topi": "helm_proyek",
      "kacamata": "pelindung",
      "masker": "",
      "tas": "ransel",
      "leher": "",
      "tangan_kanan": "bendera",
      "tangan_kiri": "",
      "pose": "ramah_melambai",
      "expr": "kaget",
      "manpu": [
        "kilau"
      ],
      "bubble": "Menuju bintang!"
    }
  },
  {
    "id": "mahasiswi_hijab",
    "name": "Mahasiswi Hijab",
    "group": "nusantara",
    "tags": "hijab, kerudung, mahasiswi, kuliah, laptop, ramah",
    "cfg": {
      "baju": "kemeja",
      "luaran": "cardigan",
      "bawahan": "celana_panjang",
      "sepatu": "sneakers",
      "topi": "hijab",
      "kacamata": "bulat",
      "masker": "",
      "tas": "ransel",
      "leher": "",
      "tangan_kanan": "laptop",
      "tangan_kiri": "",
      "pose": "siap_kerja",
      "expr": "senang",
      "bubble": "Semangat kuliah!"
    }
  },
  {
    "id": "montir",
    "name": "Montir Bengkel",
    "group": "profesi",
    "tags": "montir, bengkel, servis, kunci inggris",
    "cfg": {
      "baju": "kaos",
      "luaran": "",
      "bawahan": "jeans",
      "sepatu": "boots",
      "topi": "baseball",
      "kacamata": "pelindung",
      "masker": "",
      "tas": "",
      "leher": "",
      "tangan_kanan": "kunci_inggris",
      "tangan_kiri": "",
      "pose": "siap_kerja",
      "expr": "percaya_diri",
      "bubble": "Beres bos!"
    }
  },
  {
    "id": "programmer",
    "name": "Programmer",
    "group": "profesi",
    "tags": "programmer, coding, hoodie, laptop, kopi, pusing",
    "cfg": {
      "baju": "hoodie",
      "luaran": "",
      "bawahan": "jeans",
      "sepatu": "sneakers",
      "topi": "",
      "kacamata": "kotak",
      "masker": "",
      "tas": "",
      "leher": "",
      "tangan_kanan": "laptop",
      "tangan_kiri": "mug",
      "pose": "berpikir",
      "expr": "bingung",
      "manpu": [
        "pusing"
      ],
      "bubble": "Kok error lagi?"
    }
  },
  {
    "id": "reporter",
    "name": "Reporter TV",
    "group": "profesi",
    "tags": "reporter, berita, mikrofon, wawancara",
    "cfg": {
      "baju": "kemeja",
      "luaran": "blazer",
      "bawahan": "celana_panjang",
      "sepatu": "pantofel",
      "topi": "",
      "kacamata": "",
      "masker": "",
      "tas": "",
      "leher": "id_card",
      "tangan_kanan": "mikrofon",
      "tangan_kiri": "",
      "pose": "siap_kerja",
      "expr": "senang",
      "bubble": "Breaking news!"
    }
  },
  {
    "id": "podcaster",
    "name": "Podcaster",
    "group": "profesi",
    "tags": "podcast, konten, kreator, mic, kopi",
    "cfg": {
      "baju": "hoodie",
      "luaran": "",
      "bawahan": "jeans",
      "sepatu": "sneakers",
      "topi": "kupluk",
      "kacamata": "",
      "masker": "",
      "tas": "",
      "leher": "",
      "tangan_kanan": "mic_podcast",
      "tangan_kiri": "kopi_cup",
      "pose": "siap_kerja",
      "expr": "senang",
      "bubble": "Welcome back!"
    }
  },
  {
    "id": "sultan",
    "name": "Sultan Kaya",
    "group": "all",
    "tags": "sultan, kaya, mahkota, emas, bos",
    "cfg": {
      "baju": "kemeja",
      "luaran": "blazer",
      "bawahan": "celana_panjang",
      "sepatu": "pantofel",
      "topi": "mahkota",
      "kacamata": "hitam",
      "masker": "",
      "tas": "",
      "leher": "kalung",
      "tangan_kanan": "koper",
      "tangan_kiri": "",
      "pose": "santai",
      "expr": "percaya_diri",
      "manpu": [
        "kilau"
      ],
      "bubble": "Gampang itu!"
    }
  },
  {
    "id": "atlet",
    "name": "Atlet Lari",
    "group": "profesi",
    "tags": "atlet, lari, olahraga, sport, sehat",
    "cfg": {
      "baju": "olahraga",
      "luaran": "",
      "bawahan": "celana_pendek",
      "sepatu": "sport",
      "topi": "baseball",
      "kacamata": "",
      "masker": "",
      "tas": "",
      "leher": "handuk",
      "tangan_kanan": "piala",
      "tangan_kiri": "",
      "pose": "berlari",
      "expr": "senang",
      "manpu": [
        "keringat"
      ],
      "bubble": "Ayo lari!"
    }
  },
  {
    "id": "liburan",
    "name": "Turis Liburan",
    "group": "all",
    "tags": "liburan, wisata, kamera, bunga, santai",
    "cfg": {
      "baju": "dress_bunga",
      "luaran": "",
      "bawahan": "celana_pendek",
      "sepatu": "sandal",
      "topi": "koboi",
      "kacamata": "hitam",
      "masker": "",
      "tas": "selempang",
      "leher": "",
      "tangan_kanan": "kamera",
      "tangan_kiri": "",
      "pose": "ramah_melambai",
      "expr": "senang",
      "manpu": [
        "hati"
      ],
      "bubble": "Liburan yuk!"
    }
  },
  {
    "id": "rebahan",
    "name": "Tim Rebahan",
    "group": "all",
    "tags": "tidur, piyama, ngantuk, rumah, santai",
    "cfg": {
      "baju": "piyama",
      "luaran": "",
      "bawahan": "celana_pendek",
      "sepatu": "sandal",
      "topi": "",
      "kacamata": "",
      "masker": "",
      "tas": "",
      "leher": "",
      "tangan_kanan": "mug",
      "tangan_kiri": "",
      "pose": "santai",
      "expr": "mengantuk",
      "manpu": [
        "tidur"
      ],
      "bubble": "5 menit lagi..."
    }
  },
  {
    "id": "belanja",
    "name": "Pemburu Diskon",
    "group": "all",
    "tags": "belanja, diskon, promo, tas belanja",
    "cfg": {
      "baju": "kaos",
      "luaran": "cardigan",
      "bawahan": "jeans",
      "sepatu": "sneakers",
      "topi": "",
      "kacamata": "hitam",
      "masker": "",
      "tas": "selempang",
      "leher": "syal",
      "tangan_kanan": "tas_belanja",
      "tangan_kiri": "hp",
      "pose": "berlari",
      "expr": "kaget",
      "manpu": [
        "kilau"
      ],
      "bubble": "Diskon 90%!"
    }
  }
];
const MANPU = [
  {
    "id": "marah",
    "label": "Marah"
  },
  {
    "id": "uap",
    "label": "Uap"
  },
  {
    "id": "murung",
    "label": "Murung"
  },
  {
    "id": "kilau",
    "label": "Kilau"
  },
  {
    "id": "tanya",
    "label": "Tanya"
  },
  {
    "id": "pusing",
    "label": "Pusing"
  },
  {
    "id": "keringat",
    "label": "Keringat"
  },
  {
    "id": "hati",
    "label": "Hati"
  },
  {
    "id": "merona",
    "label": "Merona"
  },
  {
    "id": "kaget",
    "label": "Kaget"
  },
  {
    "id": "ide",
    "label": "Ide"
  },
  {
    "id": "tidur",
    "label": "Tidur"
  }
];
const SWATCHES = ["#18181B", "#FFFFFF", "#E11D48", "#EA580C", "#F59E0B", "#16A34A", "#0D9488", "#2563EB", "#4F46E5", "#7C3AED", "#92400E", "#64748B"];
const POSES = [
  { id: "marah_menunjuk", name: "Marah menunjuk" },
  { id: "ramah_melambai", name: "Ramah melambai" },
  { id: "santai", name: "Santai" },
  { id: "berpikir", name: "Berpikir" },
  { id: "siap_kerja", name: "Siap kerja" },
  { id: "berlari", name: "Berlari" },
  { id: "tpose", name: "T-Pose (Rig)" }
];
const EXPRESSIONS = [
  { id: "marah", name: "Marah" },
  { id: "senang", name: "Senang" },
  { id: "kaget", name: "Kaget" },
  { id: "bingung", name: "Bingung" },
  { id: "datar", name: "Datar" },
  { id: "mengantuk", name: "Mengantuk" },
  { id: "percaya_diri", name: "Percaya diri" }
];
// Recipe equipment slots -> catalog category each slot draws from.
const SLOT_CATEGORY = {
  baju: "baju", luaran: "luaran", bawahan: "bawahan", sepatu: "sepatu",
  topi: "topi", kacamata: "kacamata", masker: "masker", tas: "tas",
  leher: "leher", tangan_kanan: "benda", tangan_kiri: "benda"
};
const CAL_SLOTS = ["topi", "kacamata", "masker", "leher", "tas", "tangan_kanan", "tangan_kiri"];
const PRESET_BY_ID = new Map(PRESETS.map((p) => [p.id, p]));

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------
class ToolError extends Error {}

function isPlainObject(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function checkArgs(args, allowed, required) {
  if (!isPlainObject(args)) throw new ToolError("arguments must be an object.");
  for (const key of Object.keys(args)) {
    if (!allowed.includes(key)) {
      throw new ToolError("Unknown argument '" + key + "'. Allowed: " + allowed.join(", ") + ".");
    }
  }
  for (const key of required) {
    if (args[key] === undefined) throw new ToolError("Missing required argument '" + key + "'.");
  }
}

function checkString(v, name, maxLen) {
  if (typeof v !== "string" || v.length > (maxLen || 256)) {
    throw new ToolError(name + " must be a string of at most " + (maxLen || 256) + " characters.");
  }
  return v;
}

function checkBool(v, name) {
  if (typeof v !== "boolean") throw new ToolError(name + " must be a boolean.");
  return v;
}

function suggest(id, validIds) {
  const near = validIds.filter((x) => x.includes(id) || id.includes(x)).slice(0, 5);
  return near.length ? " Did you mean: " + near.join(", ") + "?" : "";
}

function findPreset(presetId) {
  checkString(presetId, "preset", 64);
  const p = PRESET_BY_ID.get(presetId);
  if (!p) {
    throw new ToolError(
      "Unknown preset '" + presetId + "'." + suggest(presetId, PRESETS.map((x) => x.id)) +
      " Call list_character_presets to see all " + PRESETS.length + " valid IDs."
    );
  }
  return p;
}

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;
function hexToRgb(hex, fallback) {
  const h = HEX_COLOR.test(hex || "") ? hex : fallback;
  return [
    parseInt(h.slice(1, 3), 16) / 255,
    parseInt(h.slice(3, 5), 16) / 255,
    parseInt(h.slice(5, 7), 16) / 255
  ];
}

// ---------------------------------------------------------------------------
// Recipe schema (identical to the studio's getRecipe() / Apply JSON):
// { preset, pose, expr, equipped{11 slots}, colors{slot:#rrggbb},
//   manpu[], bubbleText, calibration{7 slots:{x,y,z,r,s}} }
// ---------------------------------------------------------------------------
function defaultCalibration() {
  const cal = {};
  for (const slot of CAL_SLOTS) cal[slot] = { x: 0, y: 0, z: 0, r: 0, s: 1 };
  return cal;
}

function validateRecipe(recipe) {
  if (!isPlainObject(recipe)) throw new ToolError("recipe must be an object.");
  checkArgs(recipe,
    ["preset", "pose", "expr", "equipped", "colors", "manpu", "bubbleText", "calibration"], []);
  const clean = {
    preset: "", pose: "santai", expr: "senang",
    equipped: {}, colors: {}, manpu: [], bubbleText: "",
    calibration: defaultCalibration()
  };
  for (const slot of Object.keys(SLOT_CATEGORY)) clean.equipped[slot] = "";

  if (recipe.preset !== undefined && recipe.preset !== "") {
    clean.preset = findPreset(recipe.preset).id;
  }
  if (recipe.pose !== undefined) {
    checkString(recipe.pose, "recipe.pose", 32);
    if (!POSES.some((p) => p.id === recipe.pose)) {
      throw new ToolError("Unknown pose '" + recipe.pose + "'." +
        suggest(recipe.pose, POSES.map((p) => p.id)) +
        " Valid: " + POSES.map((p) => p.id).join(", ") + ".");
    }
    clean.pose = recipe.pose;
  }
  if (recipe.expr !== undefined) {
    checkString(recipe.expr, "recipe.expr", 32);
    if (!EXPRESSIONS.some((e) => e.id === recipe.expr)) {
      throw new ToolError("Unknown expr '" + recipe.expr + "'." +
        suggest(recipe.expr, EXPRESSIONS.map((e) => e.id)) +
        " Valid: " + EXPRESSIONS.map((e) => e.id).join(", ") + ".");
    }
    clean.expr = recipe.expr;
  }
  if (recipe.equipped !== undefined) {
    if (!isPlainObject(recipe.equipped)) throw new ToolError("recipe.equipped must be an object.");
    checkArgs(recipe.equipped, Object.keys(SLOT_CATEGORY), []);
    for (const [slot, itemId] of Object.entries(recipe.equipped)) {
      if (itemId === "") continue;
      checkString(itemId, "recipe.equipped." + slot, 64);
      const cat = SLOT_CATEGORY[slot];
      if (!CATALOG[cat].some((x) => x.id === itemId)) {
        throw new ToolError(
          "Unknown item '" + itemId + "' for slot '" + slot + "' (category '" + cat + "')." +
          suggest(itemId, CATALOG[cat].map((x) => x.id)) +
          " Call list_character_items with category '" + cat + "' for valid IDs."
        );
      }
      clean.equipped[slot] = itemId;
    }
  }
  if (recipe.colors !== undefined) {
    if (!isPlainObject(recipe.colors)) throw new ToolError("recipe.colors must be an object.");
    checkArgs(recipe.colors, Object.keys(SLOT_CATEGORY), []);
    for (const [slot, hex] of Object.entries(recipe.colors)) {
      if (!HEX_COLOR.test(hex || "")) {
        throw new ToolError("recipe.colors." + slot + " must be a #rrggbb hex color.");
      }
      clean.colors[slot] = hex.toLowerCase();
    }
  }
  if (recipe.manpu !== undefined) {
    if (!Array.isArray(recipe.manpu)) throw new ToolError("recipe.manpu must be an array.");
    for (const id of recipe.manpu) {
      checkString(id, "recipe.manpu[]", 32);
      if (!MANPU.some((m) => m.id === id)) {
        throw new ToolError("Unknown manpu '" + id + "'." +
          suggest(id, MANPU.map((m) => m.id)) +
          " Valid: " + MANPU.map((m) => m.id).join(", ") + ".");
      }
      if (!clean.manpu.includes(id)) clean.manpu.push(id);
    }
  }
  if (recipe.bubbleText !== undefined) {
    clean.bubbleText = checkString(recipe.bubbleText, "recipe.bubbleText", 120);
  }
  if (recipe.calibration !== undefined) {
    if (!isPlainObject(recipe.calibration)) throw new ToolError("recipe.calibration must be an object.");
    checkArgs(recipe.calibration, CAL_SLOTS, []);
    const ranges = { x: [-0.15, 0.15], y: [-0.15, 0.15], z: [-0.15, 0.15], r: [-45, 45], s: [0.7, 1.35] };
    for (const [slot, cal] of Object.entries(recipe.calibration)) {
      if (!isPlainObject(cal)) throw new ToolError("recipe.calibration." + slot + " must be an object.");
      checkArgs(cal, Object.keys(ranges), []);
      for (const [axis, v] of Object.entries(cal)) {
        if (typeof v !== "number" || !Number.isFinite(v) || v < ranges[axis][0] || v > ranges[axis][1]) {
          throw new ToolError(
            "recipe.calibration." + slot + "." + axis + " must be a number between " +
            ranges[axis][0] + " and " + ranges[axis][1] + " (studio slider range).");
        }
        clean.calibration[slot][axis] = v;
      }
    }
  }
  return clean;
}

function presetRecipe(preset) {
  const cfg = preset.cfg || {};
  const equipped = {};
  for (const slot of Object.keys(SLOT_CATEGORY)) equipped[slot] = cfg[slot] || "";
  return validateRecipe({
    preset: preset.id,
    pose: cfg.pose || "santai",
    expr: cfg.expr || "senang",
    equipped: equipped,
    colors: {},
    manpu: cfg.manpu || [],
    bubbleText: cfg.bubble || "",
    calibration: defaultCalibration()
  });
}

// Merge call arguments into one validated recipe: start from `recipe` if
// given, else from the named preset, else blank; then apply overrides.
const RECIPE_ARG_KEYS = ["recipe", "preset", "pose", "expr", "equipped", "colors", "manpu", "bubbleText", "calibration"];
function buildRecipe(args) {
  let base;
  if (args.recipe !== undefined) base = validateRecipe(args.recipe);
  else if (args.preset !== undefined && args.preset !== "") base = presetRecipe(findPreset(args.preset));
  else base = validateRecipe({});
  const merged = JSON.parse(JSON.stringify(base));
  let identityChanged = false;
  if (args.preset !== undefined && args.recipe !== undefined) {
    merged.preset = args.preset === "" ? "" : findPreset(args.preset).id;
  }
  for (const key of ["pose", "expr", "manpu", "bubbleText"]) {
    if (args[key] !== undefined) { merged[key] = args[key]; }
  }
  if (args.equipped !== undefined) {
    if (!isPlainObject(args.equipped)) throw new ToolError("equipped must be an object.");
    Object.assign(merged.equipped, args.equipped);
    identityChanged = true;
  }
  if (args.colors !== undefined) {
    if (!isPlainObject(args.colors)) throw new ToolError("colors must be an object.");
    Object.assign(merged.colors, args.colors);
    identityChanged = true;
  }
  if (args.calibration !== undefined) {
    if (!isPlainObject(args.calibration)) throw new ToolError("calibration must be an object.");
    for (const [slot, cal] of Object.entries(args.calibration)) {
      if (!CAL_SLOTS.includes(slot)) {
        throw new ToolError("Unknown calibration slot '" + slot + "'. Valid: " + CAL_SLOTS.join(", ") + ".");
      }
      if (!isPlainObject(cal)) throw new ToolError("calibration." + slot + " must be an object.");
      Object.assign(merged.calibration[slot], cal);
    }
  }
  // Changing equipment/colors makes it a custom character, so the preset
  // ID is cleared (the studio does the same). Pose/expression/manpu/bubble/
  // calibration tweaks keep the preset ID for provenance.
  if (identityChanged) merged.preset = "";
  return validateRecipe(merged);
}

function itemColor(recipe, slot, fallback) {
  if (recipe.colors[slot]) return recipe.colors[slot];
  const cat = SLOT_CATEGORY[slot];
  const item = CATALOG[cat].find((x) => x.id === recipe.equipped[slot]);
  return (item && item.color) || fallback;
}

// ---------------------------------------------------------------------------
// Safe output paths: confined to OUTPUT_ROOT, extension-checked,
// symlink-refusing, no overwrite unless explicitly requested.
// ---------------------------------------------------------------------------
function resolveOutput(outputPath, extension) {
  checkString(outputPath, "outputPath", 512);
  if (outputPath.length === 0) throw new ToolError("outputPath must be a non-empty string.");
  if (outputPath.includes("\0")) throw new ToolError("outputPath must not contain NUL bytes.");
  if (path.extname(outputPath).toLowerCase() !== extension) {
    throw new ToolError("outputPath must end with '" + extension + "', got '" + outputPath + "'.");
  }
  const resolved = path.resolve(OUTPUT_ROOT, outputPath);
  const rel = path.relative(OUTPUT_ROOT, resolved);
  if (rel === "" || rel === ".." || rel.startsWith(".." + path.sep) || path.isAbsolute(rel)) {
    throw new ToolError(
      "outputPath '" + outputPath + "' escapes the allowed output directory (" + OUTPUT_ROOT + "). " +
      "Use a path inside it, or set CHARSTUDIO_OUTPUT_DIR in the MCP client config to widen the root."
    );
  }
  return resolved;
}

function writeFileSafely(resolved, data, overwrite) {
  fs.mkdirSync(OUTPUT_ROOT, { recursive: true });
  const parent = path.dirname(resolved);
  fs.mkdirSync(parent, { recursive: true });
  // Re-check after mkdir so a symlinked parent cannot smuggle the write out.
  const realRoot = fs.realpathSync(OUTPUT_ROOT);
  const realParent = fs.realpathSync(parent);
  const relParent = path.relative(realRoot, realParent);
  if (relParent === ".." || relParent.startsWith(".." + path.sep) || path.isAbsolute(relParent)) {
    throw new ToolError("Refusing to write through a symlinked directory that leaves " + OUTPUT_ROOT + ".");
  }
  let stat = null;
  try { stat = fs.lstatSync(resolved); } catch (e) { if (e.code !== "ENOENT") throw e; }
  if (stat && stat.isSymbolicLink()) {
    throw new ToolError("Refusing to write to a symbolic link: " + resolved);
  }
  if (stat && !stat.isFile()) {
    throw new ToolError("outputPath exists and is not a regular file: " + resolved);
  }
  if (stat && !overwrite) {
    throw new ToolError(
      "File already exists: " + resolved + ". Pass overwrite: true to replace it, or choose another outputPath."
    );
  }
  // Atomic write: temp file in the same directory, then rename.
  const tmp = path.join(parent, ".charstudio-" + crypto.randomBytes(6).toString("hex") + ".tmp");
  try {
    fs.writeFileSync(tmp, data, { flag: "wx" });
    fs.renameSync(tmp, resolved);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch (ignore) { /* temp may not exist */ }
    throw e;
  }
  return resolved;
}

// ---------------------------------------------------------------------------
// Procedural glTF 2.0 binary (.GLB) mascot builder. Pure Node, Y-up,
// feet at Y=0, vertex colors, one named node per equipment slot,
// no textures, no skeleton/animation (static posed mesh, like the
// studio's own GLB export). Simplified primitives - see header note.
// ---------------------------------------------------------------------------
function buildCharacterGLB(recipe, scale) {
  const parts = []; // {name, pos[], norm[], col[], idx[]}
  let cur = null;
  let xform = null; // {cx,cy,cz,dx,dy,dz,s,cos,sin} calibration transform

  function beginPart(name) {
    cur = { name: name, pos: [], norm: [], col: [], idx: [] };
    parts.push(cur);
  }
  function pushVert(x, y, z, nx, ny, nz, rgb) {
    if (xform) {
      const lx = (x - xform.cx) * xform.s, ly = (y - xform.cy) * xform.s, lz = (z - xform.cz) * xform.s;
      x = xform.cx + lx * xform.cos - ly * xform.sin + xform.dx;
      y = xform.cy + lx * xform.sin + ly * xform.cos + xform.dy;
      z = xform.cz + lz + xform.dz;
      const tx = nx * xform.cos - ny * xform.sin;
      ny = nx * xform.sin + ny * xform.cos;
      nx = tx;
    }
    cur.pos.push(x * scale, y * scale, z * scale);
    cur.norm.push(nx, ny, nz);
    cur.col.push(rgb[0], rgb[1], rgb[2]);
    return cur.pos.length / 3 - 1;
  }
  function quad(a, b, c, d) { cur.idx.push(a, b, c, a, c, d); }

  function ellipsoid(cx, cy, cz, rx, ry, rz, rgb, latSegs, lonSegs, phiMax) {
    latSegs = latSegs || 14; lonSegs = lonSegs || 20; phiMax = phiMax || Math.PI;
    const base = cur.pos.length / 3;
    for (let i = 0; i <= latSegs; i++) {
      const phi = (i / latSegs) * phiMax;
      for (let j = 0; j <= lonSegs; j++) {
        const th = (j / lonSegs) * Math.PI * 2;
        const nx = Math.sin(phi) * Math.cos(th), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(th);
        pushVert(cx + nx * rx, cy + ny * ry, cz + nz * rz, nx, ny, nz, rgb);
      }
    }
    const stride = lonSegs + 1;
    for (let i = 0; i < latSegs; i++) for (let j = 0; j < lonSegs; j++) {
      const a = base + i * stride + j, b = a + 1, c = a + stride, d = c + 1;
      quad(a, c, d, b);
    }
  }
  function box(cx, cy, cz, sx, sy, sz, rgb, rotZ, rotX) {
    const hx = sx / 2, hy = sy / 2, hz = sz / 2;
    const faces = [
      { n: [0, 0, 1], c: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
      { n: [0, 0, -1], c: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
      { n: [1, 0, 0], c: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
      { n: [-1, 0, 0], c: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
      { n: [0, 1, 0], c: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
      { n: [0, -1, 0], c: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] }
    ];
    const czr = Math.cos(rotZ || 0), szr = Math.sin(rotZ || 0);
    const cxr = Math.cos(rotX || 0), sxr = Math.sin(rotX || 0);
    const rot = (v) => {
      let x = v[0], y = v[1], z = v[2];
      const y1 = y * cxr - z * sxr, z1 = y * sxr + z * cxr; y = y1; z = z1;
      const x2 = x * czr - y * szr, y2 = x * szr + y * czr; x = x2; y = y2;
      return [x, y, z];
    };
    for (const f of faces) {
      const n = rot(f.n);
      const ids = f.c.map((c) => {
        const p = rot(c);
        return pushVert(cx + p[0], cy + p[1], cz + p[2], n[0], n[1], n[2], rgb);
      });
      quad(ids[0], ids[1], ids[2], ids[3]);
    }
  }
  function cylinderBetween(p0, p1, r0, r1, rgb, segs, capEnd) {
    segs = segs || 14;
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
    const len = Math.hypot(dx, dy, dz) || 1;
    const tx = dx / len, ty = dy / len, tz = dz / len;
    let rx = Math.abs(ty) < 0.9 ? -tz : 1, ry = 0, rz = Math.abs(ty) < 0.9 ? tx : 0;
    const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; rz /= rl;
    const fx = ty * rz - tz * ry, fy = tz * rx - tx * rz, fz = tx * ry - ty * rx;
    const base = cur.pos.length / 3;
    for (let ring = 0; ring < 2; ring++) {
      const px = ring ? p1[0] : p0[0], py = ring ? p1[1] : p0[1], pz = ring ? p1[2] : p0[2];
      const r = ring ? r1 : r0;
      for (let j = 0; j <= segs; j++) {
        const th = (j / segs) * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
        const nx = rx * cs + fx * sn, ny = ry * cs + fy * sn, nz = rz * cs + fz * sn;
        pushVert(px + nx * r, py + ny * r, pz + nz * r, nx, ny, nz, rgb);
      }
    }
    const stride = segs + 1;
    for (let j = 0; j < segs; j++) {
      const a = base + j, b = a + 1, c = a + stride, d = c + 1;
      quad(a, c, d, b);
    }
    if (capEnd) {
      const center = pushVert(p1[0], p1[1], p1[2], tx, ty, tz, rgb);
      for (let j = 0; j < segs; j++) {
        cur.idx.push(center, base + stride + j + 1, base + stride + j);
      }
    }
  }
  function cone(cx, cy, cz, r, h, rgb, segs) {
    cylinderBetween([cx, cy - h / 2, cz], [cx, cy + h / 2, cz], r, 0.001, rgb, segs || 20, false);
  }
  function torus(cx, cy, cz, R, r, rgb, rotX) {
    const segs = 24, tube = 10, base = cur.pos.length / 3;
    const cxr = Math.cos(rotX || 0), sxr = Math.sin(rotX || 0);
    for (let i = 0; i <= segs; i++) {
      const u = (i / segs) * Math.PI * 2;
      for (let j = 0; j <= tube; j++) {
        const v = (j / tube) * Math.PI * 2;
        const ringR = R + r * Math.cos(v);
        let x = ringR * Math.cos(u), y = ringR * Math.sin(u), z = r * Math.sin(v);
        let nx = Math.cos(v) * Math.cos(u), ny = Math.cos(v) * Math.sin(u), nz = Math.sin(v);
        const y1 = y * cxr - z * sxr, z1 = y * sxr + z * cxr; y = y1; z = z1;
        const ny1 = ny * cxr - nz * sxr, nz1 = ny * sxr + nz * cxr; ny = ny1; nz = nz1;
        pushVert(cx + x, cy + y, cz + z, nx, ny, nz, rgb);
      }
    }
    const stride = tube + 1;
    for (let i = 0; i < segs; i++) for (let j = 0; j < tube; j++) {
      const a = base + i * stride + j, b = a + stride, c = a + 1, d = b + 1;
      quad(a, b, c, d);
    }
  }
  function withCalibration(slot, cx, cy, cz, fn) {
    const cal = recipe.calibration[slot] || { x: 0, y: 0, z: 0, r: 0, s: 1 };
    const rad = (cal.r * Math.PI) / 180;
    xform = {
      cx: cx, cy: cy, cz: cz, dx: cal.x, dy: cal.y, dz: cal.z,
      s: cal.s, cos: Math.cos(rad), sin: Math.sin(rad)
    };
    try { fn(); } finally { xform = null; }
  }

  const eq = recipe.equipped;
  const skin = hexToRgb("#F7F6F2");
  const dark = hexToRgb("#18181B");
  const HEAD = { x: 0, y: 1.42, z: 0, rx: 0.42, ry: 0.40, rz: 0.40 };

  // Legs + shoes (bawahan / sepatu)
  const bawRgb = hexToRgb(itemColor(recipe, "bawahan", "#F7F6F2"));
  beginPart("bawahan_" + (eq.bawahan || "none"));
  if (eq.bawahan === "sarung") {
    cylinderBetween([0, 0.18, 0], [0, 0.72, 0], 0.30, 0.24, bawRgb, 20, false);
  } else {
    ellipsoid(0, 0.68, 0, 0.27, 0.20, 0.24, bawRgb);
    const legTop = eq.bawahan === "celana_pendek" ? 0.52 : 0.66;
    const legBot = eq.bawahan === "celana_pendek" ? 0.34 : 0.10;
    for (const side of [-1, 1]) {
      cylinderBetween([side * 0.14, legBot, 0], [side * 0.15, legTop, 0], 0.105, 0.125, bawRgb, 16, false);
      if (eq.bawahan === "celana_pendek" || !eq.bawahan) {
        cylinderBetween([side * 0.14, 0.08, 0], [side * 0.14, legBot + 0.02, 0], 0.075, 0.09, skin, 14, false);
      }
    }
  }
  const sepRgb = hexToRgb(itemColor(recipe, "sepatu", "#F7F6F2"));
  beginPart("sepatu_" + (eq.sepatu || "none"));
  for (const side of [-1, 1]) {
    if (eq.sepatu === "boots") {
      cylinderBetween([side * 0.14, 0.02, 0], [side * 0.14, 0.30, 0], 0.115, 0.105, sepRgb, 16, false);
    }
    box(side * 0.14, 0.05, 0.06, 0.17, 0.10, 0.34, sepRgb);
    if (eq.sepatu === "sneakers" || eq.sepatu === "sport") {
      box(side * 0.14, 0.015, 0.06, 0.18, 0.03, 0.36, hexToRgb("#FFFFFF"));
    }
  }

  // Torso (baju) + outer layer (luaran)
  const bajuRgb = hexToRgb(itemColor(recipe, "baju", "#F7F6F2"));
  beginPart("baju_" + (eq.baju || "none"));
  cylinderBetween([0, 0.62, 0], [0, 1.04, 0], 0.30, 0.26, bajuRgb, 22, false);
  ellipsoid(0, 1.04, 0, 0.27, 0.13, 0.24, bajuRgb);
  if (eq.luaran) {
    const luRgb = hexToRgb(itemColor(recipe, "luaran", "#374151"));
    beginPart("luaran_" + eq.luaran);
    if (eq.luaran === "celemek") {
      box(0, 0.80, 0.27, 0.40, 0.52, 0.05, luRgb, 0, 0.06);
      box(0, 1.02, 0.24, 0.30, 0.16, 0.05, luRgb);
    } else if (eq.luaran === "toga") {
      cylinderBetween([0, 0.30, 0], [0, 1.06, 0], 0.38, 0.29, luRgb, 22, false);
    } else {
      cylinderBetween([0, 0.60, -0.02], [0, 1.06, -0.02], 0.325, 0.285, luRgb, 22, false);
      box(-0.17, 0.84, 0.26, 0.20, 0.46, 0.05, luRgb, 0.10);
      box(0.17, 0.84, 0.26, 0.20, 0.46, 0.05, luRgb, -0.10);
    }
  }

  // Arms in recipe pose; hand positions reused for props.
  const HANDS = {
    marah_menunjuk: { R: [0.38, 0.98, 0.58], L: [-0.50, 0.58, 0.02] },
    ramah_melambai: { R: [0.56, 1.48, 0.10], L: [-0.50, 0.58, 0.02] },
    santai: { R: [0.50, 0.58, 0.05], L: [-0.50, 0.58, 0.05] },
    berpikir: { R: [0.20, 1.18, 0.32], L: [-0.34, 0.72, 0.28] },
    siap_kerja: { R: [0.32, 0.68, 0.38], L: [-0.32, 0.68, 0.38] },
    berlari: { R: [0.52, 0.78, -0.30], L: [-0.40, 0.92, 0.38] },
    tpose: { R: [0.88, 1.00, 0], L: [-0.88, 1.00, 0] }
  };
  const hands = HANDS[recipe.pose] || HANDS.santai;
  beginPart("arms");
  for (const side of [1, -1]) {
    const shoulder = [side * 0.30, 1.00, 0];
    const hand = side > 0 ? hands.R : hands.L;
    const elbow = [
      (shoulder[0] + hand[0]) / 2 + side * 0.06,
      (shoulder[1] + hand[1]) / 2 - 0.07,
      (shoulder[2] + hand[2]) / 2
    ];
    ellipsoid(shoulder[0], shoulder[1], shoulder[2], 0.11, 0.11, 0.11, bajuRgb, 10, 14);
    cylinderBetween(shoulder, elbow, 0.085, 0.075, bajuRgb, 14, false);
    cylinderBetween(elbow, hand, 0.068, 0.060, skin, 14, false);
    ellipsoid(hand[0], hand[1], hand[2], 0.075, 0.075, 0.075, skin, 10, 14);
  }

  // Head + face (expression)
  beginPart("head");
  ellipsoid(HEAD.x, HEAD.y, HEAD.z, HEAD.rx, HEAD.ry, HEAD.rz, skin, 20, 28);
  beginPart("face_" + recipe.expr);
  const eyeY = HEAD.y + 0.02, eyeZ = HEAD.rz - 0.015;
  const eyeR = recipe.expr === "kaget" ? 0.045 : 0.034;
  const eyeSquash = recipe.expr === "mengantuk" ? 0.35 : 1;
  for (const side of [-1, 1]) {
    ellipsoid(side * 0.15, eyeY, eyeZ, eyeR, eyeR * eyeSquash, 0.02, dark, 10, 14);
    const browTilt = recipe.expr === "marah" ? -side * 0.55 : recipe.expr === "bingung" ? side * 0.3 : 0.08;
    const browY = eyeY + (recipe.expr === "kaget" ? 0.13 : 0.10);
    box(side * 0.15, browY, eyeZ + 0.01, 0.11, 0.022, 0.02, dark, browTilt);
  }
  const mouthY = HEAD.y - 0.17;
  if (recipe.expr === "senang" || recipe.expr === "percaya_diri") {
    torus(0, mouthY + 0.03, eyeZ - 0.01, 0.07, 0.014, dark);
    ellipsoid(-0.24, HEAD.y - 0.08, eyeZ - 0.06, 0.06, 0.035, 0.02, hexToRgb("#FDA4AF"), 8, 12);
    ellipsoid(0.24, HEAD.y - 0.08, eyeZ - 0.06, 0.06, 0.035, 0.02, hexToRgb("#FDA4AF"), 8, 12);
  } else if (recipe.expr === "marah") {
    box(0, mouthY, eyeZ, 0.11, 0.025, 0.02, dark, 0.15);
  } else if (recipe.expr === "kaget") {
    ellipsoid(0, mouthY, eyeZ, 0.04, 0.055, 0.02, dark, 10, 14);
  } else if (recipe.expr === "bingung") {
    box(0, mouthY, eyeZ, 0.10, 0.022, 0.02, dark, -0.2);
  } else {
    box(0, mouthY, eyeZ, 0.09, 0.02, 0.02, dark);
  }

  // Hat / headwear (topi)
  if (eq.topi) {
    const rgb = hexToRgb(itemColor(recipe, "topi", "#18181B"));
    beginPart("topi_" + eq.topi);
    withCalibration("topi", 0, HEAD.y + 0.25, 0, () => {
      const topY = HEAD.y + 0.30;
      switch (eq.topi) {
        case "peci":
          cylinderBetween([0, topY - 0.02, 0], [0, topY + 0.20, 0], 0.34, 0.32, rgb, 24, true);
          break;
        case "baseball":
        case "polisi":
          ellipsoid(0, HEAD.y + 0.06, 0, 0.44, 0.40, 0.42, rgb, 12, 24, Math.PI * 0.52);
          box(0, HEAD.y + 0.22, 0.48, 0.42, 0.03, 0.30, rgb, 0, 0.12);
          break;
        case "helm_proyek":
        case "helm_ojol":
          ellipsoid(0, HEAD.y + 0.04, 0, 0.47, 0.44, 0.45, rgb, 14, 26, Math.PI * 0.58);
          cylinderBetween([0, HEAD.y + 0.20, 0], [0, HEAD.y + 0.24, 0], 0.47, 0.47, rgb, 26, false);
          if (eq.topi === "helm_ojol") box(0, HEAD.y + 0.10, 0.43, 0.50, 0.15, 0.03, hexToRgb("#BAE6FD"), 0, 0.35);
          break;
        case "topi_koki":
          cylinderBetween([0, topY - 0.04, 0], [0, topY + 0.16, 0], 0.33, 0.35, rgb, 24, false);
          ellipsoid(0, topY + 0.30, 0, 0.40, 0.26, 0.40, rgb, 14, 22);
          break;
        case "caping":
          cone(0, topY + 0.02, 0, 0.72, 0.30, rgb, 28);
          break;
        case "blangkon":
          ellipsoid(0, HEAD.y + 0.08, -0.02, 0.44, 0.38, 0.42, rgb, 12, 24, Math.PI * 0.55);
          ellipsoid(0, HEAD.y + 0.18, -0.40, 0.14, 0.14, 0.12, rgb, 10, 14);
          break;
        case "kupluk":
          ellipsoid(0, HEAD.y + 0.05, 0, 0.45, 0.42, 0.43, rgb, 12, 24, Math.PI * 0.56);
          torus(0, HEAD.y + 0.20, 0, 0.42, 0.045, rgb, Math.PI / 2);
          ellipsoid(0, HEAD.y + 0.50, 0, 0.09, 0.09, 0.09, hexToRgb("#FFFFFF"), 10, 14);
          break;
        case "hijab":
          ellipsoid(0, HEAD.y + 0.02, -0.15, 0.50, 0.52, 0.46, rgb, 18, 28);
          cylinderBetween([0, HEAD.y - 0.62, -0.10], [0, HEAD.y - 0.18, -0.10], 0.42, 0.34, rgb, 24, false);
          break;
        case "wisuda":
          cylinderBetween([0, topY - 0.06, 0], [0, topY + 0.08, 0], 0.33, 0.33, rgb, 24, false);
          box(0, topY + 0.12, 0, 0.78, 0.035, 0.78, rgb, 0.2);
          cylinderBetween([0.34, topY + 0.12, 0.10], [0.36, topY - 0.16, 0.12], 0.018, 0.028, hexToRgb("#F59E0B"), 8, true);
          break;
        case "koboi":
          cylinderBetween([0, HEAD.y + 0.24, 0], [0, HEAD.y + 0.26, 0], 0.62, 0.62, rgb, 28, false);
          cylinderBetween([0, HEAD.y + 0.24, 0], [0, HEAD.y + 0.50, 0], 0.34, 0.30, rgb, 24, true);
          break;
        case "mahkota":
          cylinderBetween([0, topY - 0.02, 0], [0, topY + 0.16, 0], 0.34, 0.36, rgb, 12, false);
          for (let i = 0; i < 6; i++) {
            const a = (i / 6) * Math.PI * 2;
            cone(Math.cos(a) * 0.32, topY + 0.24, Math.sin(a) * 0.32, 0.07, 0.18, rgb, 6);
          }
          break;
        default:
          ellipsoid(0, HEAD.y + 0.06, 0, 0.44, 0.40, 0.42, rgb, 12, 24, Math.PI * 0.52);
      }
    });
  }

  // Glasses (kacamata)
  if (eq.kacamata) {
    const rgb = hexToRgb(itemColor(recipe, "kacamata", "#18181B"));
    beginPart("kacamata_" + eq.kacamata);
    withCalibration("kacamata", 0, eyeY, eyeZ, () => {
      if (eq.kacamata === "pelindung") {
        box(0, eyeY + 0.01, eyeZ + 0.02, 0.56, 0.20, 0.06, rgb);
        box(0, eyeY + 0.01, eyeZ + 0.06, 0.50, 0.13, 0.02, hexToRgb("#E0F2FE"));
      } else {
        const lensRgb = eq.kacamata === "hitam" ? hexToRgb("#09090B") : hexToRgb("#DBEAFE");
        for (const side of [-1, 1]) {
          if (eq.kacamata === "kotak") {
            box(side * 0.16, eyeY, eyeZ + 0.03, 0.22, 0.16, 0.03, rgb);
            box(side * 0.16, eyeY, eyeZ + 0.05, 0.18, 0.12, 0.015, lensRgb);
          } else {
            torus(side * 0.16, eyeY, eyeZ + 0.03, eq.kacamata === "baca" ? 0.085 : 0.10, 0.016, rgb);
            ellipsoid(side * 0.16, eyeY, eyeZ + 0.03, 0.09, 0.09, 0.012, lensRgb, 10, 18);
          }
          cylinderBetween([side * 0.27, eyeY + 0.03, eyeZ], [side * 0.42, eyeY + 0.05, -0.05], 0.012, 0.012, rgb, 6, false);
        }
        cylinderBetween([-0.07, eyeY + 0.04, eyeZ + 0.03], [0.07, eyeY + 0.04, eyeZ + 0.03], 0.013, 0.013, rgb, 6, false);
      }
    });
  }

  // Mask / moustache (masker)
  if (eq.masker) {
    const rgb = hexToRgb(itemColor(recipe, "masker", "#38BDF8"));
    beginPart("masker_" + eq.masker);
    withCalibration("masker", 0, HEAD.y - 0.18, eyeZ, () => {
      if (eq.masker === "kumis") {
        ellipsoid(0, HEAD.y - 0.13, eyeZ + 0.01, 0.17, 0.045, 0.05, rgb, 10, 18);
        ellipsoid(0, HEAD.y - 0.26, eyeZ - 0.03, 0.13, 0.10, 0.06, rgb, 10, 16);
      } else {
        ellipsoid(0, HEAD.y - 0.22, eyeZ - 0.15, 0.23, 0.16, 0.18, rgb, 14, 22);
        for (const side of [-1, 1]) {
          cylinderBetween([side * 0.24, HEAD.y - 0.14, eyeZ - 0.08], [side * 0.42, HEAD.y - 0.02, -0.02], 0.011, 0.011, hexToRgb("#E4E4E7"), 6, false);
        }
        if (eq.masker === "respirator") {
          cylinderBetween([0, HEAD.y - 0.22, eyeZ + 0.08], [0, HEAD.y - 0.22, eyeZ + 0.16], 0.07, 0.07, dark, 14, true);
        }
      }
    });
  }

  // Bag (tas)
  if (eq.tas) {
    const rgb = hexToRgb(itemColor(recipe, "tas", "#2563EB"));
    beginPart("tas_" + eq.tas);
    withCalibration("tas", 0, 0.85, -0.35, () => {
      if (eq.tas === "box_kurir") {
        box(0, 0.92, -0.46, 0.58, 0.58, 0.42, rgb);
        box(0, 1.24, -0.46, 0.60, 0.06, 0.44, hexToRgb("#14532D"));
      } else if (eq.tas === "ransel") {
        box(0, 0.86, -0.38, 0.46, 0.56, 0.24, rgb);
        box(0, 0.72, -0.52, 0.32, 0.26, 0.06, hexToRgb("#1E3A8A"));
      } else if (eq.tas === "selempang") {
        box(0.38, 0.62, 0.10, 0.30, 0.34, 0.14, rgb, 0.1);
        cylinderBetween([-0.24, 1.08, 0.18], [0.36, 0.78, 0.14], 0.025, 0.025, rgb, 8, false);
      } else { // tas_pinggang
        box(0, 0.64, 0.30, 0.34, 0.20, 0.14, rgb);
      }
    });
  }

  // Neck item (leher)
  if (eq.leher) {
    const rgb = hexToRgb(itemColor(recipe, "leher", "#DC2626"));
    beginPart("leher_" + eq.leher);
    withCalibration("leher", 0, 0.95, 0.25, () => {
      switch (eq.leher) {
        case "dasi":
          box(0, 1.06, 0.27, 0.09, 0.09, 0.04, rgb);
          cone(0, 0.82, 0.29, 0.075, 0.42, rgb, 4);
          break;
        case "dasi_kupu":
          cone(-0.09, 1.06, 0.28, 0.07, 0.10, rgb, 4);
          cone(0.09, 1.06, 0.28, 0.07, 0.10, rgb, 4);
          ellipsoid(0, 1.06, 0.29, 0.035, 0.035, 0.03, rgb, 8, 12);
          break;
        case "id_card":
          cylinderBetween([-0.10, 1.12, 0.20], [0, 0.88, 0.30], 0.014, 0.014, rgb, 6, false);
          cylinderBetween([0.10, 1.12, 0.20], [0, 0.88, 0.30], 0.014, 0.014, rgb, 6, false);
          box(0, 0.78, 0.31, 0.16, 0.22, 0.02, hexToRgb("#FFFFFF"));
          box(0, 0.84, 0.325, 0.16, 0.07, 0.01, rgb);
          break;
        case "stetoskop":
          torus(0, 0.98, 0.16, 0.17, 0.022, rgb, Math.PI / 2.6);
          cylinderBetween([0.16, 0.88, 0.26], [0.20, 0.72, 0.30], 0.02, 0.02, rgb, 8, false);
          cylinderBetween([0.20, 0.70, 0.31], [0.20, 0.70, 0.36], 0.055, 0.055, hexToRgb("#94A3B8"), 14, true);
          break;
        case "syal":
          torus(0, 1.10, 0, 0.24, 0.075, rgb, Math.PI / 2);
          box(0.16, 0.82, 0.26, 0.16, 0.42, 0.05, rgb, 0.08);
          break;
        case "handuk":
          box(-0.26, 0.98, 0.10, 0.20, 0.44, 0.06, rgb, 0.12);
          box(-0.26, 1.12, -0.08, 0.20, 0.10, 0.34, rgb);
          break;
        case "kalung":
          torus(0, 1.02, 0.08, 0.20, 0.028, rgb, Math.PI / 2.4);
          ellipsoid(0, 0.84, 0.30, 0.05, 0.06, 0.03, rgb, 10, 14);
          break;
        default:
          torus(0, 1.08, 0, 0.22, 0.04, rgb, Math.PI / 2);
      }
    });
  }

  // Hand props (benda) - simplified shapes, colored per catalog/recipe.
  function buildProp(slot, hand) {
    const id = eq[slot];
    if (!id) return;
    const rgb = hexToRgb(itemColor(recipe, slot, "#94A3B8"));
    const item = CATALOG.benda.find((x) => x.id === id);
    const grip = (item && item.grip) || { pos: [0, 0.04, 0.04], type: "handle" };
    const cx = hand[0] + (grip.pos[0] || 0), cy = hand[1] + (grip.pos[1] || 0), cz = hand[2] + (grip.pos[2] || 0);
    beginPart(slot + "_" + id);
    withCalibration(slot, cx, cy, cz, () => {
      switch (id) {
        case "payung":
          cylinderBetween([cx, cy - 0.05, cz], [cx, cy + 0.55, cz], 0.018, 0.018, dark, 8, false);
          cone(cx, cy + 0.62, cz, 0.55, 0.28, rgb, 24);
          break;
        case "megafon":
          cylinderBetween([cx, cy, cz - 0.05], [cx, cy + 0.04, cz + 0.30], 0.05, 0.17, rgb, 18, true);
          box(cx, cy - 0.10, cz, 0.05, 0.14, 0.05, dark);
          break;
        case "laptop":
          box(cx, cy, cz, 0.42, 0.035, 0.30, rgb, 0, 0.15);
          box(cx, cy + 0.16, cz - 0.14, 0.42, 0.30, 0.03, rgb, 0, -0.15);
          box(cx, cy + 0.16, cz - 0.12, 0.38, 0.26, 0.01, hexToRgb("#BFDBFE"), 0, -0.15);
          break;
        case "hp":
          box(cx, cy + 0.06, cz, 0.13, 0.26, 0.025, rgb, 0, 0.2);
          box(cx, cy + 0.06, cz + 0.016, 0.11, 0.23, 0.008, hexToRgb("#BFDBFE"), 0, 0.2);
          break;
        case "buku":
        case "clipboard":
        case "papan_tulis":
          box(cx, cy + 0.08, cz, 0.34, 0.44, 0.04, rgb, 0, 0.15);
          box(cx, cy + 0.08, cz + 0.025, 0.30, 0.40, 0.01, hexToRgb("#FFFFFF"), 0, 0.15);
          break;
        case "mug":
        case "kopi_cup":
          cylinderBetween([cx, cy - 0.02, cz], [cx, cy + 0.16, cz], 0.075, 0.085, rgb, 16, true);
          torus(cx + 0.10, cy + 0.07, cz, 0.05, 0.014, rgb);
          break;
        case "mikrofon":
        case "mic_podcast":
          cylinderBetween([cx, cy - 0.10, cz], [cx, cy + 0.14, cz + 0.03], 0.032, 0.038, rgb, 12, false);
          ellipsoid(cx, cy + 0.22, cz + 0.04, 0.085, 0.10, 0.085, dark, 12, 16);
          break;
        case "kardus":
          box(cx, cy + 0.12, cz, 0.44, 0.36, 0.36, rgb);
          box(cx, cy + 0.31, cz, 0.45, 0.03, 0.12, hexToRgb("#92400E"));
          break;
        case "koper":
        case "tas_belanja":
          box(cx, cy - 0.26, cz, 0.40, 0.48, 0.16, rgb);
          cylinderBetween([cx - 0.09, cy - 0.02, cz], [cx - 0.09, cy + 0.06, cz], 0.016, 0.016, dark, 6, false);
          cylinderBetween([cx + 0.09, cy - 0.02, cz], [cx + 0.09, cy + 0.06, cz], 0.016, 0.016, dark, 6, false);
          cylinderBetween([cx - 0.09, cy + 0.06, cz], [cx + 0.09, cy + 0.06, cz], 0.016, 0.016, dark, 6, false);
          break;
        case "sapu":
          cylinderBetween([cx, cy - 0.35, cz], [cx, cy + 0.45, cz], 0.022, 0.022, hexToRgb("#92400E"), 8, false);
          cone(cx, cy - 0.52, cz, 0.13, 0.34, rgb, 12);
          break;
        case "spatula":
        case "palu":
        case "kunci_inggris":
          cylinderBetween([cx, cy - 0.08, cz], [cx, cy + 0.26, cz + 0.02], 0.024, 0.024, hexToRgb("#92400E"), 8, false);
          box(cx, cy + 0.34, cz + 0.03, 0.16, 0.14, 0.035, rgb);
          break;
        case "kamera":
          box(cx, cy + 0.06, cz, 0.30, 0.20, 0.14, rgb);
          cylinderBetween([cx, cy + 0.06, cz + 0.07], [cx, cy + 0.06, cz + 0.16], 0.07, 0.075, dark, 16, true);
          break;
        case "senter":
          cylinderBetween([cx, cy, cz - 0.06], [cx, cy + 0.02, cz + 0.20], 0.045, 0.065, rgb, 14, true);
          break;
        case "bendera":
          cylinderBetween([cx, cy - 0.10, cz], [cx, cy + 0.75, cz], 0.016, 0.016, hexToRgb("#92400E"), 8, false);
          box(cx + 0.20, cy + 0.62, cz, 0.40, 0.13, 0.015, hexToRgb("#DC2626"));
          box(cx + 0.20, cy + 0.49, cz, 0.40, 0.13, 0.015, hexToRgb("#FFFFFF"));
          break;
        case "piala":
          cylinderBetween([cx, cy + 0.02, cz], [cx, cy + 0.10, cz], 0.09, 0.05, rgb, 14, false);
          cylinderBetween([cx, cy + 0.10, cz], [cx, cy + 0.30, cz], 0.07, 0.13, rgb, 16, true);
          break;
        case "mangkok_bakso":
          cylinderBetween([cx, cy, cz], [cx, cy + 0.11, cz], 0.08, 0.20, rgb, 20, true);
          ellipsoid(cx, cy + 0.12, cz, 0.17, 0.04, 0.17, hexToRgb("#FDE68A"), 10, 18);
          ellipsoid(cx - 0.07, cy + 0.15, cz + 0.03, 0.05, 0.045, 0.05, hexToRgb("#B45309"), 8, 12);
          ellipsoid(cx + 0.06, cy + 0.15, cz - 0.02, 0.055, 0.05, 0.055, hexToRgb("#92400E"), 8, 12);
          break;
        case "stetoskop_hand":
          torus(cx, cy + 0.10, cz, 0.11, 0.02, rgb, Math.PI / 3);
          cylinderBetween([cx + 0.10, cy + 0.02, cz + 0.05], [cx + 0.10, cy + 0.02, cz + 0.11], 0.05, 0.05, hexToRgb("#94A3B8"), 12, true);
          break;
        default:
          if (grip.type === "cradle") box(cx, cy + 0.10, cz, 0.32, 0.26, 0.10, rgb);
          else cylinderBetween([cx, cy - 0.06, cz], [cx, cy + 0.24, cz + 0.03], 0.04, 0.055, rgb, 12, true);
      }
    });
  }
  buildProp("tangan_kanan", hands.R);
  buildProp("tangan_kiri", hands.L);

  // Assemble one binary buffer: per part POSITION/NORMAL/COLOR_0/indices.
  const binChunks = [];
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [];
  let offset = 0;
  let totalTris = 0;
  const align4 = () => {
    const pad = (4 - (offset % 4)) % 4;
    if (pad) { binChunks.push(Buffer.alloc(pad)); offset += pad; }
  };
  parts.forEach((part, i) => {
    const posArr = new Float32Array(part.pos);
    const normArr = new Float32Array(part.norm);
    const colArr = new Float32Array(part.col);
    const idxArr = new Uint32Array(part.idx);
    totalTris += part.idx.length / 3;
    let min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let k = 0; k < posArr.length; k += 3) {
      for (let a = 0; a < 3; a++) {
        if (posArr[k + a] < min[a]) min[a] = posArr[k + a];
        if (posArr[k + a] > max[a]) max[a] = posArr[k + a];
      }
    }
    const views = [];
    for (const arr of [posArr, normArr, colArr, idxArr]) {
      align4();
      const buf = Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength);
      views.push(bufferViews.length);
      bufferViews.push({
        buffer: 0, byteOffset: offset, byteLength: buf.length,
        target: arr === idxArr ? 34963 : 34962
      });
      binChunks.push(buf);
      offset += buf.length;
    }
    const accBase = accessors.length;
    accessors.push(
      { bufferView: views[0], componentType: 5126, count: posArr.length / 3, type: "VEC3", min: min, max: max },
      { bufferView: views[1], componentType: 5126, count: normArr.length / 3, type: "VEC3" },
      { bufferView: views[2], componentType: 5126, count: colArr.length / 3, type: "VEC3" },
      { bufferView: views[3], componentType: 5125, count: idxArr.length, type: "SCALAR" }
    );
    meshes.push({
      name: part.name,
      primitives: [{
        attributes: { POSITION: accBase, NORMAL: accBase + 1, COLOR_0: accBase + 2 },
        indices: accBase + 3, material: 0
      }]
    });
    nodes.push({ name: part.name, mesh: i });
  });
  align4();
  const binBuf = Buffer.concat(binChunks);
  const gltf = {
    asset: {
      version: "2.0",
      generator: "Character Studio MCP Server v" + SERVER_INFO.version + " (MIT)",
      extras: {
        preset: recipe.preset, pose: recipe.pose, expr: recipe.expr,
        equipped: recipe.equipped, license: "MIT",
        note: "Simplified procedural mascot from primitives. Manpu effects, speech bubble, " +
          "and fabric patterns are studio/2D features and are not baked in. " +
          "Open the recipe in Character Studio (index.html) for the full-detail GLB/PNG."
      }
    },
    scene: 0,
    scenes: [{ name: "CharacterStudio_" + (recipe.preset || "custom"), nodes: nodes.map((_, i) => i) }],
    nodes: nodes,
    materials: [{
      name: "CharacterMat",
      pbrMetallicRoughness: { metallicFactor: 0.0, roughnessFactor: 0.72 },
      doubleSided: true
    }],
    meshes: meshes,
    buffers: [{ byteLength: binBuf.length }],
    bufferViews: bufferViews,
    accessors: accessors
  };
  let jsonBuf = Buffer.from(JSON.stringify(gltf), "utf8");
  const padJson = (4 - (jsonBuf.length % 4)) % 4;
  if (padJson) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(padJson, 0x20)]);
  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546C67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(totalLen, 8);
  const jHead = Buffer.alloc(8);
  jHead.writeUInt32LE(jsonBuf.length, 0); jHead.writeUInt32LE(0x4E4F534A, 4);
  const bHead = Buffer.alloc(8);
  bHead.writeUInt32LE(binBuf.length, 0); bHead.writeUInt32LE(0x004E4942, 4);
  return {
    glb: Buffer.concat([header, jHead, jsonBuf, bHead, binBuf]),
    parts: parts.map((p) => p.name),
    triangles: Math.round(totalTris)
  };
}

// ---------------------------------------------------------------------------
// Tools
// ---------------------------------------------------------------------------
const RECIPE_PROPS = {
  recipe: { type: "object", description: "Full studio recipe object {preset, pose, expr, equipped, colors, manpu, bubbleText, calibration}. Validated strictly." },
  preset: { type: "string", description: "Costume preset ID from list_character_presets, e.g. 'penjual_bakso', 'ojol', 'dokter'." },
  pose: { type: "string", description: "Pose ID: marah_menunjuk, ramah_melambai, santai, berpikir, siap_kerja, berlari, tpose." },
  expr: { type: "string", description: "Expression ID: marah, senang, kaget, bingung, datar, mengantuk, percaya_diri." },
  equipped: { type: "object", description: "Partial slot overrides {baju, luaran, bawahan, sepatu, topi, kacamata, masker, tas, leher, tangan_kanan, tangan_kiri}; '' empties a slot. tangan_* take 'benda' item IDs." },
  colors: { type: "object", description: "Per-slot color overrides {slot: '#rrggbb'}." },
  manpu: { type: "array", items: { type: "string" }, description: "Manpu comic-effect IDs (studio/2D only, not baked into GLB): marah, uap, murung, kilau, tanya, pusing, keringat, hati, merona, kaget, ide, tidur." },
  bubbleText: { type: "string", description: "Speech-bubble text (studio/2D only, max 120 chars)." },
  calibration: { type: "object", description: "Per-slot micro-adjust {topi|kacamata|masker|leher|tas|tangan_kanan|tangan_kiri: {x,y,z in -0.15..0.15, r in -45..45, s in 0.7..1.35}}." }
};

const TOOLS = [
  {
    name: "list_character_presets",
    title: "List costume presets",
    description: "List the 26 Character Studio costume presets (Nusantara, profesi, and general characters). " +
      "Optionally filter by group (nusantara, profesi, all) or a free-text query matched against id, name, and tags. Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        group: { type: "string", description: "Exact group filter: nusantara, profesi, or all." },
        query: { type: "string", description: "Substring match on id/name/tags, case-insensitive (e.g. 'hujan', 'kantor', 'bakso')." },
        limit: { type: "integer", minimum: 1, maximum: 26, description: "Max presets to return (default 26)." }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: "list_character_items",
    title: "List catalog items",
    description: "List Character Studio catalog items: 89 items in 10 categories (baju, luaran, bawahan, sepatu, topi, " +
      "kacamata, masker, tas, leher, benda), plus poses, expressions, manpu effects, and color swatches. " +
      "Filter by category (also accepts kostum, pose, expr, manpu), group, or query. Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        category: { type: "string", description: "Category ID: baju, luaran, bawahan, sepatu, topi, kacamata, masker, tas, leher, benda, kostum, pose, expr, manpu. Omit for the full catalog summary." },
        group: { type: "string", description: "Exact group filter: nusantara, profesi, or all." },
        query: { type: "string", description: "Substring match on id/name/tags, case-insensitive." }
      },
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: "get_character_recipe",
    title: "Get preset recipe",
    description: "Get the full studio recipe JSON for one costume preset ID (e.g. 'penjual_bakso'). " +
      "The recipe loads unchanged in Character Studio (index.html) via Resep .JSON > Terapkan JSON. " +
      "Unknown IDs return an error with suggestions. Read-only.",
    inputSchema: {
      type: "object",
      properties: {
        preset: { type: "string", description: "Preset ID from list_character_presets." }
      },
      required: ["preset"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
  },
  {
    name: "build_character_recipe",
    title: "Build / validate character recipe",
    description: "Build a validated Character Studio recipe from a preset and/or overrides (pose, expr, equipped, " +
      "colors, manpu, bubbleText, calibration), or validate a full recipe object. Unknown IDs/keys are rejected. " +
      "With outputPath, also saves the recipe as .json inside the output directory (CHARSTUDIO_OUTPUT_DIR). " +
      "Existing files are kept unless overwrite is true.",
    inputSchema: {
      type: "object",
      properties: Object.assign({}, RECIPE_PROPS, {
        outputPath: { type: "string", description: "Optional relative .json path inside the output directory, e.g. 'recipes/ojol.json'." },
        overwrite: { type: "boolean", description: "Replace the file if it already exists (default false)." }
      }),
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }
  },
  {
    name: "generate_character_glb",
    title: "Generate character .glb",
    description: "Generate a valid glTF 2.0 binary (.glb) mascot headless from a preset/recipe: simplified colored-primitive " +
      "character (one named node per slot, recipe pose, feet at Y=0, ~1.9 m tall at scale 1) for Blender/Three.js/Godot. " +
      "Manpu effects, speech bubble, and fabric patterns are studio/2D features and are NOT baked in; use index.html " +
      "for the full-detail GLB or transparent sticker PNG. outputPath must end in .glb and stay inside the output " +
      "directory (CHARSTUDIO_OUTPUT_DIR, default ./charstudio-output). Existing files are kept unless overwrite is true.",
    inputSchema: {
      type: "object",
      properties: Object.assign({}, RECIPE_PROPS, {
        outputPath: { type: "string", description: "Relative .glb path inside the output directory, e.g. 'assets/characters/ojol.glb'." },
        scale: { type: "number", minimum: 0.1, maximum: 5, description: "Uniform scale (default 1 = ~1.9 m tall)." },
        overwrite: { type: "boolean", description: "Replace the file if it already exists (default false)." }
      }),
      required: ["outputPath"],
      additionalProperties: false
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false, openWorldHint: false }
  }
];

function toolResult(structured, text) {
  return {
    content: [{ type: "text", text: text || JSON.stringify(structured, null, 2) }],
    structuredContent: structured,
    isError: false
  };
}

function matchQuery(item, q) {
  return (item.id + " " + item.name + " " + (item.tags || "")).toLowerCase().includes(q);
}

function callTool(name, args) {
  if (name === "list_character_presets") {
    checkArgs(args, ["group", "query", "limit"], []);
    let res = PRESETS;
    if (args.group !== undefined) {
      checkString(args.group, "group", 32);
      if (!["nusantara", "profesi", "all"].includes(args.group)) {
        throw new ToolError("Unknown group '" + args.group + "'. Valid: nusantara, profesi, all.");
      }
      res = res.filter((p) => p.group === args.group);
    }
    if (args.query !== undefined) {
      const q = checkString(args.query, "query", 64).toLowerCase();
      res = res.filter((p) => matchQuery(p, q));
    }
    let limit = PRESETS.length;
    if (args.limit !== undefined) {
      if (!Number.isInteger(args.limit) || args.limit < 1 || args.limit > PRESETS.length) {
        throw new ToolError("limit must be an integer between 1 and " + PRESETS.length + ".");
      }
      limit = args.limit;
    }
    const presets = res.slice(0, limit).map((p) => ({
      id: p.id, name: p.name, group: p.group, tags: p.tags,
      pose: p.cfg.pose, expr: p.cfg.expr, bubble: p.cfg.bubble || ""
    }));
    return toolResult({ count: presets.length, total: PRESETS.length, presets: presets });
  }
  if (name === "list_character_items") {
    checkArgs(args, ["category", "group", "query"], []);
    const q = args.query !== undefined ? checkString(args.query, "query", 64).toLowerCase() : null;
    let group = null;
    if (args.group !== undefined) {
      checkString(args.group, "group", 32);
      if (!["nusantara", "profesi", "all"].includes(args.group)) {
        throw new ToolError("Unknown group '" + args.group + "'. Valid: nusantara, profesi, all.");
      }
      group = args.group;
    }
    const filterItems = (list) => list.filter((x) =>
      (!group || x.group === group) && (!q || matchQuery(x, q)));
    if (args.category === undefined) {
      const categories = {};
      let total = 0;
      for (const [cat, list] of Object.entries(CATALOG)) {
        categories[cat] = filterItems(list);
        total += categories[cat].length;
      }
      return toolResult({
        totalItems: total,
        catalogTotal: Object.values(CATALOG).reduce((n, l) => n + l.length, 0),
        categories: categories,
        poses: POSES, expressions: EXPRESSIONS, manpu: MANPU, swatches: SWATCHES,
        slots: SLOT_CATEGORY
      });
    }
    checkString(args.category, "category", 32);
    if (args.category === "kostum") {
      const presets = filterItems(PRESETS);
      return toolResult({ category: "kostum", count: presets.length, items: presets });
    }
    if (args.category === "pose") return toolResult({ category: "pose", count: POSES.length, items: POSES });
    if (args.category === "expr") return toolResult({ category: "expr", count: EXPRESSIONS.length, items: EXPRESSIONS });
    if (args.category === "manpu") return toolResult({ category: "manpu", count: MANPU.length, items: MANPU });
    if (!CATALOG[args.category]) {
      throw new ToolError(
        "Unknown category '" + args.category + "'. Valid: " +
        Object.keys(CATALOG).concat(["kostum", "pose", "expr", "manpu"]).join(", ") + ".");
    }
    const items = filterItems(CATALOG[args.category]);
    return toolResult({ category: args.category, count: items.length, items: items });
  }
  if (name === "get_character_recipe") {
    checkArgs(args, ["preset"], ["preset"]);
    const preset = findPreset(args.preset);
    return toolResult({
      preset: preset.id, name: preset.name, group: preset.group, tags: preset.tags,
      recipe: presetRecipe(preset)
    });
  }
  if (name === "build_character_recipe") {
    checkArgs(args, RECIPE_ARG_KEYS.concat(["outputPath", "overwrite"]), []);
    const recipe = buildRecipe(args);
    const structured = { recipe: recipe };
    let text = "Validated recipe:\n" + JSON.stringify(recipe, null, 2);
    if (args.outputPath !== undefined) {
      const overwrite = args.overwrite === undefined ? false : checkBool(args.overwrite, "overwrite");
      const out = resolveOutput(args.outputPath, ".json");
      const body = JSON.stringify(recipe, null, 2) + "\n";
      writeFileSafely(out, body, overwrite);
      structured.outputPath = out;
      structured.bytes = Buffer.byteLength(body);
      text = "Saved validated recipe (" + structured.bytes + " bytes) -> " + out + "\n" + text;
    } else if (args.overwrite !== undefined) {
      checkBool(args.overwrite, "overwrite");
    }
    return toolResult(structured, text);
  }
  if (name === "generate_character_glb") {
    checkArgs(args, RECIPE_ARG_KEYS.concat(["outputPath", "scale", "overwrite"]), ["outputPath"]);
    const recipe = buildRecipe(args);
    let scale = 1;
    if (args.scale !== undefined) {
      if (typeof args.scale !== "number" || !Number.isFinite(args.scale) || args.scale < 0.1 || args.scale > 5) {
        throw new ToolError("scale must be a number between 0.1 and 5.");
      }
      scale = args.scale;
    }
    const overwrite = args.overwrite === undefined ? false : checkBool(args.overwrite, "overwrite");
    const out = resolveOutput(args.outputPath, ".glb");
    const built = buildCharacterGLB(recipe, scale);
    writeFileSafely(out, built.glb, overwrite);
    const structured = {
      preset: recipe.preset, pose: recipe.pose, expr: recipe.expr,
      equipped: recipe.equipped, scale: scale,
      parts: built.parts, triangles: built.triangles,
      bytes: built.glb.length, outputPath: out,
      format: "glTF 2.0 binary (.glb)", license: "MIT",
      note: "Simplified procedural mascot. Manpu/bubble/patterns are studio-only; " +
        "open the recipe in index.html for the full-detail GLB or sticker PNG.",
      recipe: recipe
    };
    return toolResult(structured,
      "Generated character" + (recipe.preset ? " '" + recipe.preset + "'" : "") +
      " (" + built.parts.length + " parts, " + built.triangles + " triangles, " +
      built.glb.length + " bytes) -> " + out);
  }
  throw new ToolError("Unknown tool '" + name + "'. Available: " + TOOLS.map((t) => t.name).join(", ") + ".");
}

// ---------------------------------------------------------------------------
// JSON-RPC 2.0 over stdio (newline-delimited).
// Dual-era: legacy initialize handshake (2024-11-05 .. 2025-11-25) and
// stateless server/discover + per-request _meta version (2026-07-28).
// ---------------------------------------------------------------------------
const INSTRUCTIONS =
  "Character Studio generates 3D mascot/explainer characters from 26 costume presets and 89 catalog items. " +
  "Call list_character_presets / list_character_items first for valid IDs, get_character_recipe for a preset's " +
  "studio recipe, build_character_recipe to customize+validate (and optionally save .json), then " +
  "generate_character_glb with a relative .glb outputPath inside the output directory (" + OUTPUT_ROOT + "). " +
  "Files are never overwritten unless overwrite: true is passed. The GLB is a simplified procedural mascot; " +
  "the recipe JSON loads in index.html for the full-detail model and transparent sticker PNG.";

function send(obj) {
  process.stdout.write(JSON.stringify(obj) + "\n");
}
function sendResult(id, result) { send({ jsonrpc: "2.0", id: id, result: result }); }
function sendError(id, code, message, data) {
  const error = { code: code, message: message };
  if (data !== undefined) error.data = data;
  send({ jsonrpc: "2.0", id: id, error: error });
}

function handleMessage(msg) {
  if (!isPlainObject(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    if (isPlainObject(msg) && msg.id !== undefined) {
      sendError(msg.id, -32600, "Invalid Request: expected JSON-RPC 2.0 with a method.");
    }
    return;
  }
  const isNotification = msg.id === undefined || msg.id === null;
  const id = msg.id;
  const params = isPlainObject(msg.params) ? msg.params : {};
  const meta = isPlainObject(params._meta) ? params._meta : {};
  const requestedVersion = meta["io.modelcontextprotocol/protocolVersion"];
  const isModern = requestedVersion === "2026-07-28";

  if (requestedVersion !== undefined && !SUPPORTED_VERSIONS.includes(requestedVersion)) {
    if (!isNotification) {
      sendError(id, -32022, "Unsupported protocol version: " + requestedVersion,
        { supportedVersions: SUPPORTED_VERSIONS });
    }
    return;
  }

  try {
    switch (msg.method) {
      case "server/discover":
        if (!isNotification) {
          sendResult(id, {
            resultType: "complete",
            supportedVersions: SUPPORTED_VERSIONS,
            capabilities: { tools: { listChanged: false } },
            instructions: INSTRUCTIONS,
            _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO },
            ttlMs: 3600000,
            cacheScope: "public"
          });
        }
        return;
      case "initialize": {
        if (isNotification) return;
        const clientVersion = params.protocolVersion;
        const negotiated = SUPPORTED_VERSIONS.includes(clientVersion) && clientVersion !== "2026-07-28"
          ? clientVersion
          : LEGACY_FALLBACK_VERSION;
        sendResult(id, {
          protocolVersion: negotiated,
          capabilities: { tools: { listChanged: false } },
          serverInfo: SERVER_INFO,
          instructions: INSTRUCTIONS
        });
        return;
      }
      case "ping":
        if (!isNotification) sendResult(id, isModern ? { resultType: "complete" } : {});
        return;
      case "tools/list": {
        if (isNotification) return;
        const result = { tools: TOOLS };
        if (isModern) { result.resultType = "complete"; result.ttlMs = 3600000; result.cacheScope = "public"; }
        sendResult(id, result);
        return;
      }
      case "tools/call": {
        if (isNotification) return;
        const name = params.name;
        const args = params.arguments === undefined ? {} : params.arguments;
        if (typeof name !== "string") {
          sendError(id, -32602, "Invalid params: tools/call requires a string 'name'.");
          return;
        }
        let result;
        try {
          result = callTool(name, args);
        } catch (e) {
          // Tool execution errors are results with isError, so the model
          // can read the message and correct its next call.
          result = {
            content: [{ type: "text", text: "Error: " + (e && e.message ? e.message : String(e)) }],
            isError: true
          };
        }
        if (isModern) result.resultType = "complete";
        sendResult(id, result);
        return;
      }
      default:
        if (!isNotification) sendError(id, -32601, "Method not found: " + msg.method);
        return;
    }
  } catch (e) {
    if (!isNotification) {
      sendError(id, -32603, "Internal error: " + (e && e.message ? e.message : String(e)));
    }
  }
}

let buffer = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffer += chunk;
  if (Buffer.byteLength(buffer, "utf8") > MAX_LINE_BYTES && !buffer.includes("\n")) {
    console.error("character-studio-3d: dropping oversized message (>1 MiB without newline).");
    buffer = "";
    return;
  }
  let nl;
  while ((nl = buffer.indexOf("\n")) >= 0) {
    const line = buffer.slice(0, nl).trim();
    buffer = buffer.slice(nl + 1);
    if (!line) continue;
    let msg;
    try {
      msg = JSON.parse(line);
    } catch (e) {
      sendError(null, -32700, "Parse error: line is not valid JSON.");
      continue;
    }
    // Legacy 2025-03-26 clients may batch; answer each message in order.
    if (Array.isArray(msg)) {
      for (const item of msg) handleMessage(item);
    } else {
      handleMessage(msg);
    }
  }
});
process.stdin.on("end", () => process.exit(0));
console.error("character-studio-3d v" + SERVER_INFO.version + " (MIT, zero-dependency) on stdio; output root: " + OUTPUT_ROOT);
