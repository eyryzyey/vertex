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
    "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36",
  Referer: "https://iframe.y2meta-uk.com/",
  "Accept-Language": "en-US,en;q=0.9",
  "Cache-Control": "no-cache",
  Pragma: "no-cache",
};

// ⚙️ Config
const API = "https://api.vexeldev.bond";
const TIMEOUT = 60000;
const DEFAULT_VIDEO = "360";
const VIDEO_QUALITIES = ["144", "240", "360", "480", "720", "1080", "1440", "2160"];
const AUDIO_QUALITIES = ["mp3-128", "mp3-256", "mp3-320"];
const ALL_QUALITIES = [...VIDEO_QUALITIES, ...AUDIO_QUALITIES];

// 🧹 Helpers
const clean = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
const isLink = (s) => /youtu\.?be|youtube\.com|^[A-Za-z0-9_-]{11}$/.test(clean(s));

const api = async (path, params = {}, timeout = TIMEOUT) => {
  const queryString = Object.keys(params).length
    ? `?${new URLSearchParams(params).toString()}`
    : "";
  const { data } = await axios.get(`${API}${path}${queryString}`, {
    headers: PROFESSIONAL_HEADERS,
    timeout,
  });

  if (!data || typeof data !== "object") {
    throw new Error("Invalid response from upstream API");
  }
  return data;
};

// 🎯 Endpoint 1: GET /api/youtube/search?q=<query>&limit=5
router.get("/search", async (req, res) => {
  try {
    const q = clean(req.query?.q);
    const limit = Math.min(Math.max(parseInt(req.query?.limit, 10) || 5, 1), 20);

    if (!q) {
      return res.status(400).json({
        status: false,
        error: "Missing required parameter: q",
        example: `${global.t || "http://localhost:3000"}/api/youtube/search?q=alan+walker`,
      });
    }

    const data = await api("/api/youtube/search", { q, limit });

    if (!data.success || !Array.isArray(data.results) || !data.results.length) {
      return res.status(404).json({
        status: false,
        error: `No results found for "${q}"`,
      });
    }

    return res.json({
      status: true,
      query: q,
      count: data.results.length,
      results: data.results.map((r) => ({
        title: clean(r.title),
        url: r.url || "",
        duration: clean(r.duration) || null,
        views: r.views != null ? Number(r.views) || r.views : null,
        thumbnail: r.thumbnail || "",
        channel: clean(r.channel || r.author || ""),
      })),
    });
  } catch (err) {
    return res.status(500).json({
      status: false,
      error: clean(err.response?.data?.error || err.message) || "Search failed",
    });
  }
});

// 🎯 Endpoint 2: GET /api/youtube/download?url=<link_or_id>&quality=360
router.get("/download", async (req, res) => {
  try {
    const url = clean(req.query?.url);
    const quality = clean(req.query?.quality || DEFAULT_VIDEO).toLowerCase();

    if (!url) {
      return res.status(400).json({
        status: false,
        error: "Missing required parameter: url",
        example: `${global.t || "http://localhost:3000"}/api/youtube/download?url=https://youtu.be/dQw4w9WgXcQ&quality=360`,
      });
    }

    if (!isLink(url)) {
      return res.status(400).json({
        status: false,
        error: "Invalid YouTube URL or video ID",
      });
    }

    if (!ALL_QUALITIES.includes(quality)) {
      return res.status(400).json({
        status: false,
        error: `Unsupported quality "${quality}"`,
        supportedQualities: {
          video: VIDEO_QUALITIES,
          audio: AUDIO_QUALITIES,
        },
      });
    }

    const data = await api("/api/download/yt", { url, quality });

    if (!data.success || !data.download?.url) {
      return res.status(404).json({
        status: false,
        error: clean(data.error) || "Video or requested quality not available",
      });
    }

    const v = data.video || {};
    const d = data.download || {};
    const isAudio = quality.startsWith("mp3");

    return res.json({
      status: true,
      video: {
        title: clean(v.title),
        duration: clean(v.duration) || null,
        thumbnail: v.thumbnail || "",
        channel: clean(v.channel || v.author || ""),
      },
      download: {
        type: isAudio ? "audio" : "video",
        quality: d.quality || quality,
        delivered: d.delivered || null,
        bitrate: d.bitrate || null,
        format: clean(d.format) || (isAudio ? "mp3" : "mp4"),
        filename: clean(d.filename) || `youtube-${quality}.${isAudio ? "mp3" : "mp4"}`,
        url: d.url,
      },
      availableQualities: {
        video: VIDEO_QUALITIES,
        audio: AUDIO_QUALITIES,
      },
    });
  } catch (err) {
    return res.status(500).json({
      status: false,
      error: clean(err.response?.data?.error || err.message) || "Download failed",
    });
  }
});

// 🎯 Endpoint 3: GET /api/youtube/info?q=<link_or_query>&quality=360
router.get("/info", async (req, res) => {
  try {
    const q = clean(req.query?.q || req.query?.url);
    const quality = clean(req.query?.quality || DEFAULT_VIDEO).toLowerCase();

    if (!q) {
      return res.status(400).json({
        status: false,
        error: "Missing required parameter: q (YouTube link or search query)",
        example: `${global.t || "http://localhost:3000"}/api/youtube/info?q=https://youtu.be/dQw4w9WgXcQ`,
      });
    }

    if (isLink(q)) {
      const data = await api("/api/download/yt", { url: q, quality });
      if (!data.success) {
        return res.status(404).json({
          status: false,
          error: clean(data.error) || "Video not found",
        });
      }

      const v = data.video || {};
      const d = data.download || {};

      return res.json({
        status: true,
        mode: "video",
        video: {
          title: clean(v.title),
          duration: clean(v.duration) || null,
          thumbnail: v.thumbnail || "",
          channel: clean(v.channel || v.author || ""),
        },
        download: d.url
          ? {
              quality: d.quality || quality,
              format: clean(d.format) || "mp4",
              filename: clean(d.filename) || `youtube-${quality}`,
              url: d.url,
            }
          : null,
        availableQualities: {
          video: VIDEO_QUALITIES,
          audio: AUDIO_QUALITIES,
        },
      });
    }

    const searchData = await api("/api/youtube/search", { q, limit: 5 });
    if (!searchData.success || !Array.isArray(searchData.results) || !searchData.results.length) {
      return res.status(404).json({
        status: false,
        error: `No results found for "${q}"`,
      });
    }

    return res.json({
      status: true,
      mode: "search",
      query: q,
      count: searchData.results.length,
      results: searchData.results.map((r) => ({
        title: clean(r.title),
        url: r.url || "",
        duration: clean(r.duration) || null,
        views: r.views != null ? Number(r.views) || r.views : null,
      })),
    });
  } catch (err) {
    return res.status(500).json({
      status: false,
      error: clean(err.response?.data?.error || err.message) || "Request failed",
    });
  }
});

// 📤 Export
module.exports = {
  path: "/api/youtube",
  name: "YouTube Search & Downloader",
  type: "get",
  url: `${global.t || "http://localhost:3000"}/api/youtube/download?url=https://youtu.be/dQw4w9WgXcQ&quality=360`,
  logo: "https://cdn-icons-png.flaticon.com/512/1384/1384060.png",
  category: "download",
  info: "Search YouTube videos and download audio/video in multiple qualities (144p to 4K & MP3)",
  router,
};
