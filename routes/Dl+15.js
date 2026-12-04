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

const SEARCH = ["youtube", "ytmusic", "instagram", "x", "capcut", "dailymotion", "pinterest", "spotify", "soundcloud", "bandcamp", "twitch", "bluesky"];
const DOWNLOAD_ONLY = ["tiktok", "threads", "likee", "telegram", "tumblr", "kick"];
const PLATFORMS = [...SEARCH, ...DOWNLOAD_ONLY];

const LABELS = {
  youtube: "YouTube", ytmusic: "YouTube Music", instagram: "Instagram", x: "X (Twitter)",
  capcut: "CapCut", dailymotion: "Dailymotion", pinterest: "Pinterest", spotify: "Spotify",
  soundcloud: "SoundCloud", bandcamp: "Bandcamp", twitch: "Twitch", bluesky: "Bluesky",
  tiktok: "TikTok", threads: "Threads", likee: "Likee", telegram: "Telegram", tumblr: "Tumblr", kick: "Kick",
};
const labelOf = (key) => LABELS[key] || key;

const isLink = (s) => /^https?:\/\//i.test(String(s || "").trim());

// 🔽 FUNCTION: Call VexelDev API with timeout
const api = async (path, params) => {
  const url = `${API}${path}${params ? "?" + new URLSearchParams(params).toString() : ""}`;
  const { data } = await axios.get(url, {
    headers: PROFESSIONAL_HEADERS,
    timeout: TIMEOUT,
  });
  if (!data || typeof data !== "object") throw new Error(`API a répondu avec un format invalide`);
  if (data.success === false) throw new Error(data.error || `API a répondu avec une erreur`);
  return data;
};

// 🔽 FUNCTION: Pick best format (video → image → audio, skip m3u8)
const pickFormat = (formats) => {
  const list = Array.isArray(formats) ? formats : [];
  const video = list.find((f) => (f.kind === "video" || f.kind === "file") && !/m3u8/i.test(f.ext || "") && f.url);
  if (video) return video;
  const image = list.find((f) => (f.kind === "image" || f.kind === "photo") && f.url);
  if (image) return image;
  const audio = list.find((f) => (f.kind === "audio" || /^(mp3|m4a|opus|ogg|wav|aac)$/i.test(f.ext || "")) && f.url);
  if (audio) return audio;
  return list.find((f) => f.url && !/m3u8/i.test(f.ext || "")) || null;
};

// 🎯 Endpoint 1: GET /api/vexel/download?url=<link>
router.get("/download", async (req, res) => {
  try {
    // ✅ Validation
    const { url } = req.query;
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

    // ⚙️ Download via API
    const info = await api("/api/download/all", { url });

    const format = pickFormat(info.formats);
    if (!format) {
      return res.status(404).json({
        status: false,
        error: "❌ Aucun fichier téléchargeable trouvé dans ce lien",
      });
    }

    // ✅ Success Response
    return res.json({
      status: true,
      platform: info.platform || "",
      label: labelOf(info.platform || ""),
      title: info.title || "",
      uploader: info.uploader || "",
      duration: info.duration ? Math.round(Number(info.duration) / 1000) || info.duration : null,
      thumbnail: info.thumbnail || info.cover || "",
      format: {
        kind: format.kind || (/^(mp3|m4a|opus|ogg|wav|aac)$/i.test(format.ext || "") ? "audio" : "video"),
        ext: format.ext || "mp4",
        quality: format.quality || "",
        size: format.size || null,
        url: format.url,
      },
      allFormats: (info.formats || []).map((f) => ({
        kind: f.kind || "",
        ext: f.ext || "",
        quality: f.quality || "",
        size: f.size || null,
        url: f.url,
      })),
    });
  } catch (err) {
    console.error("❌ Error downloading:", err.message);
    return res.status(500).json({
      status: false,
      error: err.code === "ECONNABORTED"
        ? "⏱️ Le serveur a mis trop de temps à répondre, réessayez"
        : err.response?.data?.error || err.message || "Erreur inattendue",
    });
  }
});

// 🎯 Endpoint 2: GET /api/vexel/search?platform=youtube&q=<query>
router.get("/search", async (req, res) => {
  try {
    // ✅ Validation
    const { platform, q } = req.query;
    if (!platform || !q) {
      return res.status(400).json({
        status: false,
        error: "❌ Paramètres manquants : platform et q sont obligatoires",
        example: `${global.t || "http://localhost:3000"}/api/vexel/search?platform=youtube&q=quran`,
      });
    }

    const pf = String(platform).trim().toLowerCase();
    if (!SEARCH.includes(pf)) {
      return res.status(400).json({
        status: false,
        error: `❌ La plateforme "${platform}" ne supporte pas la recherche`,
        supportedPlatforms: SEARCH,
      });
    }

    // ⚙️ Search via API
    const params = { platform: pf, q: String(q).trim() };
    if (pf === "pinterest" && /^(فيديو|video|-v)\s+/i.test(q)) {
      params.q = q.replace(/^(فيديو|video|-v)\s+/i, "");
      params.video = "1";
    }

    const data = await api("/api/download/all", params);
    const results = (data.results || []).slice(0, MAX_ROWS);

    if (!results.length) {
      return res.status(404).json({
        status: false,
        error: `🔍 Aucun résultat pour "${q}" sur ${labelOf(pf)}`,
      });
    }

    // ✅ Success Response (Array)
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
      error: err.code === "ECONNABORTED"
        ? "⏱️ Le serveur a mis trop de temps à répondre, réessayez"
        : err.response?.data?.error || err.message || "Erreur inattendue",
    });
  }
});

// 🎯 Endpoint 3: GET /api/vexel/platforms — list supported platforms
router.get("/platforms", async (req, res) => {
  try {
    // ✅ Success Response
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
  logo: "https://api.vexeldev.bond/favicon.ico",
  category: "download",
  info: "Téléchargeur multimédia multi-plateformes (TikTok, YouTube, Instagram...) avec recherche intégrée via VexelDev API",
  router,
};
