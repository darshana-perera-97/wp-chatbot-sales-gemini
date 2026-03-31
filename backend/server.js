const express = require("express");
const { getWhatsAppState, startWhatsAppClient } = require("./whatsapp-client");
const multer = require("multer");
const cheerio = require("cheerio");
const path = require("path");
const fs = require("fs/promises");
const crypto = require("crypto");

const GEMINI_URL =
  "https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:generateContent";
const apiKey =
  process.env.GEMINI_API_KEY || "AIzaSyCZ7ps7WRhwEHnZWL7RjexmMZ71XWxpXCs";

const app = express();
const PORT = Number(process.env.PORT) || 3090;

app.use(express.json({ limit: "1mb" }));

// CORS: allow the React dev server to call backend APIs.
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

// -----------------------------
// Items (manual + web scrape)
// -----------------------------
const DATA_DIR = path.join(__dirname, "data");
const IMAGES_DIR = path.join(DATA_DIR, "images");
const ITEMS_JSON_PATH = path.join(DATA_DIR, "items.json");
const DASHBOARD_JSON_PATH = path.join(DATA_DIR, "dashboardData.json");

async function ensureItemsStorage() {
  await fs.mkdir(IMAGES_DIR, { recursive: true });
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(ITEMS_JSON_PATH);
  } catch {
    await fs.writeFile(ITEMS_JSON_PATH, "[]", "utf8");
  }
}

ensureItemsStorage().catch((err) => {
  console.error("Failed to initialize items storage:", err?.message || err);
});

async function ensureDashboardStorage() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(DASHBOARD_JSON_PATH);
  } catch {
    const seed = {
      totalChats: 0,
      totalMessages: 0,
      totalItems: 0,
      totalSale: 0,
      dailyMessagesLast10Days: [
        { day: "D-9", count: 0 },
        { day: "D-8", count: 0 },
        { day: "D-7", count: 0 },
        { day: "D-6", count: 0 },
        { day: "D-5", count: 0 },
        { day: "D-4", count: 0 },
        { day: "D-3", count: 0 },
        { day: "D-2", count: 0 },
        { day: "D-1", count: 0 },
        { day: "Today", count: 0 }
      ],
      conversions: {
        convertedChats: 0,
        totalChats: 0
      }
    };
    await fs.writeFile(DASHBOARD_JSON_PATH, JSON.stringify(seed, null, 2), "utf8");
  }
}

ensureDashboardStorage().catch((err) => {
  console.error("Failed to initialize dashboard storage:", err?.message || err);
});

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, IMAGES_DIR),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || "";
    const safeExt = ext && ext.length <= 6 ? ext : ".jpg";
    const name = crypto.randomBytes(16).toString("hex") + safeExt;
    cb(null, name);
  }
});

// Serve uploaded/scraped images to the frontend.
app.use("/api/items/images", express.static(IMAGES_DIR));

// Return all stored items.
app.get("/api/items", async (req, res) => {
  try {
    const items = await readItemsArray();
    res.json({ ok: true, items });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to read items" });
  }
});

const uploadImages = multer({
  storage,
  limits: { fileSize: 8 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype || !file.mimetype.startsWith("image/")) {
      cb(new Error("Only image uploads are allowed."));
      return;
    }
    cb(null, true);
  }
});

function parseMaybeJson(input) {
  if (typeof input !== "string") return null;
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
}

function toNumberOrNull(value) {
  if (value === undefined || value === null || value === "") return null;
  const n = Number(value);
  if (Number.isFinite(n)) return n;
  return null;
}

function dedupeStrings(arr) {
  return [...new Set(arr.filter(Boolean))];
}

function safeUrl(base, maybeUrl) {
  try {
    if (!maybeUrl) return null;
    return new URL(maybeUrl, base).toString();
  } catch {
    return null;
  }
}

async function readItemsArray() {
  await ensureItemsStorage();
  const raw = await fs.readFile(ITEMS_JSON_PATH, "utf8");
  const parsed = JSON.parse(raw || "[]");
  return Array.isArray(parsed) ? parsed : [];
}

async function writeItemsArray(items) {
  await ensureItemsStorage();
  await fs.writeFile(ITEMS_JSON_PATH, JSON.stringify(items, null, 2), "utf8");
}

async function readDashboardData() {
  await ensureDashboardStorage();
  const raw = await fs.readFile(DASHBOARD_JSON_PATH, "utf8");
  return JSON.parse(raw || "{}");
}

function extractProductInfoFromHtml(html, baseUrl) {
  const $ = cheerio.load(html);

  const productName =
    $('meta[property="og:title"]').attr("content") ||
    $('meta[name="twitter:title"]').attr("content") ||
    $("title").first().text().trim() ||
    null;

  const description =
    $('meta[property="og:description"]').attr("content") ||
    $('meta[name="description"]').attr("content") ||
    $("p")
      .first()
      .text()
      .trim()
      .slice(0, 500) ||
    null;

  const imageUrlsRaw = [
    $('meta[property="og:image"]').attr("content"),
    $('meta[name="twitter:image"]').attr("content"),
    ...$("img")
      .map((_, el) => $(el).attr("src"))
      .get()
  ];

  const imageUrls = dedupeStrings(
    imageUrlsRaw.map((u) => safeUrl(baseUrl, u)).filter(Boolean)
  );

  // Price extraction: try JSON-LD first.
  let price = null;
  let salePrice = null;
  const jsonLdBlocks = $("script[type='application/ld+json']")
    .toArray()
    .map((el) => $(el).text())
    .filter(Boolean);

  for (const block of jsonLdBlocks) {
    try {
      const data = JSON.parse(block);
      const offers =
        data?.offers ||
        data?.product?.offers ||
        (Array.isArray(data?.offers) ? data.offers[0] : null);

      if (offers) {
        if (offers.price) price = offers.price;
        if (offers.lowPrice && offers.highPrice) price = offers.highPrice;
        if (offers.priceCurrency && !salePrice) {
          // no-op; currency doesn't tell us sale price
        }
        if (offers.offers && offers.offers.price) price = offers.offers.price;
        if (offers.priceSpecification?.price) salePrice = offers.priceSpecification.price;
        if (offers.highPrice && !price) price = offers.highPrice;
      }

      // Some sites store price in @graph.
      if (!price && data?.["@graph"]) {
        for (const node of data["@graph"]) {
          const o = node?.offers;
          if (o?.price && price === null) price = o.price;
          if (o?.priceSpecification?.price && salePrice === null)
            salePrice = o.priceSpecification.price;
          if (salePrice && price) break;
        }
      }
    } catch {
      // ignore JSON parse errors
    }
    if (price) break;
  }

  const priceMeta =
    $('meta[property="product:price:amount"]').attr("content") ||
    $('meta[itemprop="price"]').attr("content") ||
    $('meta[name="twitter:data2"]').attr("content");

  if (!price && priceMeta) price = priceMeta;

  const sizes = [];
  // Try table-based extraction: look for a table with size-like headers.
  $("table")
    .toArray()
    .forEach((tableEl) => {
      const table = $(tableEl);
      const headers = table
        .find("th")
        .toArray()
        .map((th) => $(th).text().trim().toLowerCase());

      const hasSize = headers.some((h) => h.includes("size"));
      const hasStock = headers.some((h) => h.includes("stock") || h.includes("qty") || h.includes("quantity"));
      if (!hasSize || !hasStock) return;

      table.find("tr").each((_, tr) => {
        const tds = $(tr).find("td");
        if (tds.length < 2) return;
        const sizeText = $(tds.get(0)).text().trim();
        const stockText = $(tds.get(tds.length - 1)).text().trim();

        if (!sizeText) return;
        const stockNum = Number(stockText.replace(/[^\d.]/g, ""));
        if (!Number.isFinite(stockNum)) return;
        sizes.push({ size: sizeText, stock: stockNum });
      });
    });

  return {
    productName: productName || "",
    description: description || "",
    prices: {
      price: price ? String(price) : "",
      salePrice: salePrice ? String(salePrice) : ""
    },
    sizes,
    images: imageUrls
  };
}

async function downloadImageToDisk(imageUrl) {
  const res = await fetch(imageUrl);
  if (!res.ok) {
    throw new Error(`Failed to download image: ${imageUrl}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  const buf = Buffer.from(arrayBuffer);

  const contentType = res.headers.get("content-type") || "";
  const extByType =
    contentType.includes("png") ? ".png" :
    contentType.includes("jpeg") || contentType.includes("jpg") ? ".jpg" :
    contentType.includes("webp") ? ".webp" :
    contentType.includes("gif") ? ".gif" :
    ".jpg";

  const filename =
    crypto.randomBytes(16).toString("hex") + extByType;
  const filePath = path.join(IMAGES_DIR, filename);
  await fs.writeFile(filePath, buf);

  return { filename, path: `images/${filename}` };
}

app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

async function askGemini(message) {
  const response = await fetch(`${GEMINI_URL}?key=${apiKey}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: message }] }]
    })
  });

  const result = await response.json();

  if (!response.ok) {
    const err = new Error(result.error?.message || "Gemini API request failed");
    err.status = response.status;
    err.details = result;
    throw err;
  }

  const text =
    result.candidates?.[0]?.content?.parts
      ?.map((p) => p.text)
      .filter(Boolean)
      .join("") ?? null;

  return { text, raw: result };
}

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "wp-chatbot-backend" });
});

app.get("/api/dashboard-data", async (req, res) => {
  try {
    const data = await readDashboardData();
    res.json({ ok: true, data });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to load dashboard data" });
  }
});

app.get("/api/whatsapp/status", (req, res) => {
  const state = getWhatsAppState();
  res.json({ linked: state.linked, account: state.account });
});

app.get("/api/whatsapp/qr", (req, res) => {
  const state = getWhatsAppState();
  res.json({ linked: state.linked, qr: state.qr });
});

// -----------------------------
// Items endpoints
// -----------------------------
app.post(
  "/api/items/manual",
  uploadImages.array("images", 10),
  async (req, res) => {
    try {
      const productName = (req.body.productName || "").toString().trim();
      const description = (req.body.description || "").toString().trim();
      const price = (req.body.price || "").toString().trim();
      const salePrice = (req.body.salePrice || "").toString().trim();

      const sizesParsed = parseMaybeJson(req.body.sizesJson);
      const sizes = Array.isArray(sizesParsed) ? sizesParsed : [];

      const cleanedSizes = sizes
        .map((s) => ({
          size: (s?.size || "").toString().trim(),
          stock: toNumberOrNull(s?.stock) ?? 0
        }))
        .filter((s) => s.size);

      const files = req.files || [];
      const images = files.map((f) => ({
        filename: f.filename,
        path: `images/${f.filename}`,
        originalName: f.originalname
      }));

      if (!productName) {
        res.status(400).json({ error: "productName is required" });
        return;
      }

      const items = await readItemsArray();
      const id = crypto.randomBytes(8).toString("hex");

      const item = {
        id,
        productName,
        description,
        prices: {
          price: price || "",
          salePrice: salePrice || ""
        },
        sizes: cleanedSizes,
        images,
        source: { type: "manual" },
        createdAt: new Date().toISOString()
      };

      items.push(item);
      await writeItemsArray(items);

      res.json({ ok: true, item });
    } catch (err) {
      const message = err?.message || "Failed to save item";
      res.status(500).json({ error: message });
    }
  }
);

// Update an existing manually-created item (optionally replace images).
app.post(
  "/api/items/update-manual/:id",
  uploadImages.array("images", 10),
  async (req, res) => {
    try {
      const id = (req.params?.id || "").toString().trim();
      if (!id) {
        res.status(400).json({ error: "id is required" });
        return;
      }

      const productName = (req.body.productName || "").toString().trim();
      const description = (req.body.description || "").toString().trim();
      const price = (req.body.price || "").toString().trim();
      const salePrice = (req.body.salePrice || "").toString().trim();

      const sizesParsed = parseMaybeJson(req.body.sizesJson);
      const sizes = Array.isArray(sizesParsed) ? sizesParsed : [];
      const cleanedSizes = sizes
        .map((s) => ({
          size: (s?.size || "").toString().trim(),
          stock: toNumberOrNull(s?.stock) ?? 0
        }))
        .filter((s) => s.size);

      if (!productName) {
        res.status(400).json({ error: "productName is required" });
        return;
      }

      const items = await readItemsArray();
      const idx = items.findIndex((it) => it?.id === id);
      if (idx === -1) {
        res.status(404).json({ error: "Item not found" });
        return;
      }

      const files = req.files || [];
      const existingImages = items[idx]?.images || [];

      const newImages =
        files.length > 0
          ? files.map((f) => ({
              filename: f.filename,
              path: `images/${f.filename}`,
              originalName: f.originalname
            }))
          : existingImages;

      const updated = {
        ...items[idx],
        productName,
        description,
        prices: { price: price || "", salePrice: salePrice || "" },
        sizes: cleanedSizes,
        images: newImages,
        source: { type: "manual" },
        updatedAt: new Date().toISOString()
      };

      items[idx] = updated;
      await writeItemsArray(items);
      res.json({ ok: true, item: updated });
    } catch (err) {
      res
        .status(500)
        .json({ error: err?.message || "Failed to update item" });
    }
  }
);

app.post("/api/items/scrape", async (req, res) => {
  try {
    const url = (req.body?.url || "").toString().trim();
    if (!url) {
      res.status(400).json({ error: "url is required" });
      return;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);
    if (!resp.ok) {
      res.status(502).json({ error: `Fetch failed (${resp.status})` });
      return;
    }
    const html = await resp.text();

    const draft = extractProductInfoFromHtml(html, url);
    res.json({ ok: true, draft });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Scrape failed" });
  }
});

app.post("/api/items/save-draft", async (req, res) => {
  try {
    const draft = req.body?.draft || {};

    const productName = (draft.productName || "").toString().trim();
    const description = (draft.description || "").toString().trim();
    const price = (draft?.prices?.price || "").toString().trim();
    const salePrice = (draft?.prices?.salePrice || "").toString().trim();

    const sizes = Array.isArray(draft?.sizes) ? draft.sizes : [];
    const cleanedSizes = sizes
      .map((s) => ({
        size: (s?.size || "").toString().trim(),
        stock: toNumberOrNull(s?.stock) ?? 0
      }))
      .filter((s) => s.size);

    const imagesInput = Array.isArray(draft?.images) ? draft.images : [];
    const imageUrls = dedupeStrings(imagesInput.map((i) => i?.url || i).filter(Boolean)).slice(0, 10);

    const images = [];
    for (const u of imageUrls) {
      try {
        const stored = await downloadImageToDisk(u);
        images.push(stored);
      } catch {
        // ignore failed downloads
      }
    }

    if (!productName) {
      res.status(400).json({ error: "productName is required" });
      return;
    }

    const items = await readItemsArray();
    const id = crypto.randomBytes(8).toString("hex");

    const item = {
      id,
      productName,
      description,
      prices: { price: price || "", salePrice: salePrice || "" },
      sizes: cleanedSizes,
      images,
      source: { type: "web", url: draft?.sourceUrl || null },
      createdAt: new Date().toISOString()
    };

    items.push(item);
    await writeItemsArray(items);
    res.json({ ok: true, item });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to save draft" });
  }
});

app.post("/api/chat", async (req, res) => {
  const message =
    typeof req.body?.message === "string"
      ? req.body.message.trim()
      : typeof req.body?.text === "string"
        ? req.body.text.trim()
        : "";

  if (!message) {
    res.status(400).json({
      error: "Bad request",
      detail: 'Send JSON body with a "message" (or "text") string.'
    });
    return;
  }

  if (!apiKey) {
    res.status(503).json({
      error: "Service unavailable",
      detail: "Set GEMINI_API_KEY in the environment."
    });
    return;
  }

  try {
    const { text } = await askGemini(message);
    res.json({ reply: text });
  } catch (err) {
    const status = err.status >= 400 && err.status < 600 ? err.status : 502;
    res.status(status).json({
      error: "Gemini request failed",
      detail: err.message
    });
  }
});

app.use((req, res) => {
  res.status(404).json({ error: "Not found" });
});

function attachIncomingMessageLogger(whatsapp) {
  whatsapp.on("message", async (msg) => {
    if (msg.fromMe) return;

    const body = msg.body?.trim() || `[${msg.type}]`;
    let who = msg.from;
    try {
      const contact = await msg.getContact();
      who = contact.pushname || contact.name || contact.number || msg.from;
    } catch {
      // keep msg.from
    }

    const fromSuffix = msg.author ? ` (in group, author ${msg.author})` : "";
    console.log(`[WhatsApp in] ${who}${fromSuffix}: ${body}`);
  });
}

// Start WhatsApp Web client immediately when backend starts.
// This ensures QR/status endpoints are available without waiting
// for the Express `listen` callback.
let whatsappStarted = false;
if (process.env.WHATSAPP === "0") {
  console.log("WhatsApp client skipped (WHATSAPP=0).");
} else {
  const whatsapp = startWhatsAppClient();
  attachIncomingMessageLogger(whatsapp);
  whatsappStarted = true;
  console.log("WhatsApp client started.");
}

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
  if (!whatsappStarted) {
    console.log("WhatsApp client not started.");
  }
});
