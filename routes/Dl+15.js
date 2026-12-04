// 📦 Import Libraries
const express = require("express");
const axios = require("axios");
const cheerio = require("cheerio");

// 🔧 Create Router
const router = express.Router();

// 🌐 Professional Headers
const PROFESSIONAL_HEADERS = {
  "Content-Type": "application/json",
  Accept: "application/json, text/plain, */*",
  "User-Agent":
    "Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36",
  "Accept-Language": "en-US,en;q=0.9",
  "Cache-Control": "no-cache",
  Pragma: "no-cache",
};

// ⚙️ Config
const API = "https://api.vexeldev.bond";
const TIMEOUT = 65000;
const MAX_ROWS = 8;

const SEARCH = [
  "youtube",
  "ytmusic",
  "instagram",
  "x",
  "capcut",
  "dailymotion",
  "pinterest",
  "spotify",
  "soundcloud",
  "bandcamp",
  "twitch",
  "bluesky",
];
const DOWNLOAD_ONLY = ["tiktok", "threads", "likee", "telegram", "tumblr", "kick"];
const PLATFORMS = [...SEARCH, ...DOWNLOAD_ONLY];

const LABELS = {
  youtube: "YouTube",
  ytmusic: "YouTube Music",
  instagram: "Instagram",
  x: "X (Twitter)",
  capcut: "CapCut",
  dailymotion: "Dailymotion",
  pinterest: "Pinterest",
  spotify: "Spotify",
  soundcloud: "SoundCloud",
  bandcamp: "Bandcamp",
  twitch: "Twitch",
  bluesky: "Bluesky",
  tiktok: "TikTok",
  threads: "Threads",
  likee: "Likee",
  telegram: "Telegram",
  tumblr: "Tumblr",
  kick: "Kick",
};
const labelOf = (key) => LABELS[key] || key;

const isLink = (s) => /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(String(s || "").trim());

const normalizeDuration = (duration) => {
  if (duration === null || duration === undefined || duration === "") return null;
  const num = Number(duration);
  if (!Number.isFinite(num) || num <= 0) return duration;
  return num > 10000 ? Math.round(num / 1000) : Math.round(num);
};

// 🔽 FUNCTION: Call VexelDev API with timeout
const api = async (path, params) => {
  const queryString = params ? `?${new URLSearchParams(params).toString()}` : "";
  const url = `${API}${path}${queryString}`;

  const response = await axios.get(url, {
    headers: PROFESSIONAL_HEADERS,
    timeout: TIMEOUT,
  });

  const data = response?.data;
  if (!data || typeof data !== "object") {
    throw new Error("API a répondu avec un format invalide");
  }
  if (data.success === false) {
    throw new Error(data.error || data.message || "API a répondu avec une erreur");
  }
  return data;
};

// 🔽 FUNCTION: Pick best format (video → image → audio, skip m3u8)
const pickFormat = (formats) => {
  const list = Array.isArray(formats) ? formats.filter((f) => f && f.url) : [];
  if (!list.length) return null;

  const isM3u8 = (f) =>
    /m3u8/i.test(String(f.ext || "")) || /\.m3u8(\?|$)/i.test(String(f.url || ""));

  const video = list.find(
    (f) => (f.kind === "video" || f.kind === "file") && !isM3u8(f)
  );
  if (video) return video;

  const image = list.find((f) => f.kind === "image" || f.kind === "photo");
  if (image) return image;

  const audio = list.find(
    (f) =>
      f.kind === "audio" ||
      /^(mp3|m4a|opus|ogg|wav|aac)$/i.test(String(f.ext || ""))
  );
  if (audio) return audio;

  return list.find((f) => !isM3u8(f)) || null;
};

// 🎯 Endpoint 1: GET /api/vexel/download?url=<link>
router.get("/download", async (req, res) => {
  try {
    const rawUrl = req.query?.url;
    const url = typeof rawUrl === "string" ? rawUrl.trim() : "";

    if (!url) {
      return res.status(400).json({
        status: false,
        error: "❌ Paramètre manquant : url",
        example: `${global.t || "http://localhost:3000"}/api/vexel/download?url=https://www.tiktok.com/@user/video/123`,
      });
    }

    if (!isLink(url)) {
      return res.status(400).json({
        status: false,
        error: "❌ Lien invalide (doit commencer par http:// ou https://)",
      });
    }

    const info = await api("/api/download/all", { url });
    const rawFormats = Array.isArray(info.formats)
      ? info.formats
      : Array.isArray(info.data?.formats)
        ? info.data.formats
        : [];

    const format = pickFormat(rawFormats);
    if (!format) {
      return res.status(404).json({
        status: false,
        error: "❌ Aucun fichier téléchargeable trouvé dans ce lien",
      });
    }

    const ext = format.ext || "mp4";
    const kind =
      format.kind ||
      (/^(mp3|m4a|opus|ogg|wav|aac)$/i.test(ext) ? "audio" : "video");

    return res.json({
      status: true,
      platform: info.platform || "",
      label: labelOf(info.platform || ""),
      title: info.title || "",
      uploader: info.uploader || "",
      duration: normalizeDuration(info.duration),
      thumbnail: info.thumbnail || info.cover || "",
      format: {
        kind,
        ext,
        quality: format.quality || "",
        size: format.size || null,
        url: format.url,
      },
      allFormats: rawFormats
        .filter((f) => f && f.url)
        .map((f) => ({
          kind: f.kind || "",
          ext: f.ext || "",
          quality: f.quality || "",
          size: f.size || null,
          url: f.url,
        })),
    });
  } catch (err) {
    console.error("❌ Error downloading:", err.message);
    return res
      .status(
        err.response?.status &&
          err.response.status >= 400 &&
          err.response.status < 500
          ? err.response.status
          : 500
      )
      .json({
        status: false,
        error:
          err.code === "ECONNABORTED"
            ? "⏱️ Le serveur a mis trop de temps à répondre, réessayez"
            : err.response?.data?.error || err.message || "Erreur inattendue",
      });
  }
});

// 🎯 Endpoint 2: GET /api/vexel/search?platform=youtube&q=<query>
router.get("/search", async (req, res) => {
  try {
    const platform =
      typeof req.query?.platform === "string" ? req.query.platform.trim() : "";
    const q = typeof req.query?.q === "string" ? req.query.q.trim() : "";

    if (!platform || !q) {
      return res.status(400).json({
        status: false,
        error: "❌ Paramètres manquants : platform et q sont obligatoires",
        example: `${global.t || "http://localhost:3000"}/api/vexel/search?platform=youtube&q=quran`,
      });
    }

    const pf = platform.toLowerCase();
    if (!SEARCH.includes(pf)) {
      return res.status(400).json({
        status: false,
        error: `❌ La plateforme "${platform}" ne supporte pas la recherche`,
        supportedPlatforms: SEARCH,
      });
    }

    const params = { platform: pf, q };
    if (pf === "pinterest" && /^(فيديو|video|-v)\s+/i.test(q)) {
      params.q = q.replace(/^(فيديو|video|-v)\s+/i, "").trim();
      params.video = "1";
    }

    const data = await api("/api/download/all", params);
    const rawResults = Array.isArray(data.results)
      ? data.results
      : Array.isArray(data.data)
        ? data.data
        : [];
    const results = rawResults.slice(0, MAX_ROWS);

    if (!results.length) {
      return res.status(404).json({
        status: false,
        error: `🔍 Aucun résultat pour "${params.q}" sur ${labelOf(pf)}`,
      });
    }

    return res.json({
      status: true,
      platform: pf,
      label: labelOf(pf),
      query: params.q,
      count: data.count || results.length,
      results: results.map((r) => ({
        title: r.title || r.id || "",
        type: r.type || "media",
        uploader: r.uploader || "",
        url: r.url || r.media || "",
      })),
    });
  } catch (err) {
    console.error("❌ Error searching:", err.message);
    return res.status(500).json({
      status: false,
      error:
        err.code === "ECONNABORTED"
          ? "⏱️ Le serveur a mis trop de temps à répondre, réessayez"
          : err.response?.data?.error || err.message || "Erreur inattendue",
    });
  }
});

// 🎯 Endpoint 3: GET /api/vexel/platforms — list supported platforms
router.get("/platforms", async (req, res) => {
  try {
    return res.json({
      status: true,
      total: PLATFORMS.length,
      searchAndDownload: SEARCH.map((k) => ({ key: k, label: labelOf(k) })),
      downloadOnly: DOWNLOAD_ONLY.map((k) => ({ key: k, label: labelOf(k) })),
    });
  } catch (err) {
    console.error("❌ Error:", err.message);
    return res.status(500).json({
      status: false,
      error: err.message || "Erreur inattendue",
    });
  }
});

// 📤 Export
module.exports = {
  path: "/api/vexel",
  name: "VexelDev Media Downloader",
  type: "get",
  url: `${global.t || "http://localhost:3000"}/api/vexel/download?url=https://www.tiktok.com/@user/video/123`,
  logo: "https://cdn-icons-png.flaticon.com/512/892/892303.png",
  category: "download",
  info: "Téléchargeur multimédia multi-plateformes (TikTok, YouTube, Instagram...) avec recherche intégrée via VexelDev API",
  router,
};
