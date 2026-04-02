require("dotenv").config();

const express = require("express");
const { GoogleGenerativeAI } = require("@google/generative-ai");
const { getWhatsAppState, startWhatsAppClient } = require("./whatsapp-client");
const multer = require("multer");
const cheerio = require("cheerio");
const path = require("path");
const fs = require("fs/promises");
const crypto = require("crypto");

const GEMINI_MODELS = ["gemini-3.1-flash-lite-preview-001", "gemini-flash-latest"];
function getGeminiApiKey() {
  return (process.env.GEMINI_API_KEY || "").trim();
}

function timeoutPromise(ms) {
  return new Promise((_, reject) => {
    const err = new Error("AI response timeout");
    err.code = "AI_TIMEOUT";
    err.status = 504;
    setTimeout(() => reject(err), ms);
  });
}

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
const ORDERS_JSON_PATH = path.join(DATA_DIR, "orders.json");
const DASHBOARD_JSON_PATH = path.join(DATA_DIR, "dashboardData.json");
const STORE_SETTINGS_JSON_PATH = path.join(DATA_DIR, "storeDataa.json");
const CHATS_JSON_PATH = path.join(DATA_DIR, "chats.json");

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

async function ensureOrdersStorage() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(ORDERS_JSON_PATH);
  } catch {
    await fs.writeFile(ORDERS_JSON_PATH, "[]", "utf8");
  }
}

ensureOrdersStorage().catch((err) => {
  console.error("Failed to initialize orders storage:", err?.message || err);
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

async function ensureStoreSettingsStorage() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(STORE_SETTINGS_JSON_PATH);
  } catch {
    const seed = {
      storeName: "",
      ownerName: "",
      email: "",
      phone: "",
      address: "",
      currency: "USD",
      timezone: "UTC",
      website: ""
    };
    await fs.writeFile(
      STORE_SETTINGS_JSON_PATH,
      JSON.stringify(seed, null, 2),
      "utf8"
    );
  }
}

ensureStoreSettingsStorage().catch((err) => {
  console.error("Failed to initialize store settings:", err?.message || err);
});

async function ensureChatsStorage() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(CHATS_JSON_PATH);
  } catch {
    await fs.writeFile(CHATS_JSON_PATH, "[]", "utf8");
  }
}

ensureChatsStorage().catch((err) => {
  console.error("Failed to initialize chat storage:", err?.message || err);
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

async function readOrdersArray() {
  await ensureOrdersStorage();
  const raw = await fs.readFile(ORDERS_JSON_PATH, "utf8");
  const parsed = JSON.parse(raw || "[]");
  return Array.isArray(parsed) ? parsed : [];
}

async function readDashboardData() {
  await ensureDashboardStorage();
  const raw = await fs.readFile(DASHBOARD_JSON_PATH, "utf8");
  return JSON.parse(raw || "{}");
}

async function readStoreSettings() {
  await ensureStoreSettingsStorage();
  const raw = await fs.readFile(STORE_SETTINGS_JSON_PATH, "utf8");
  return JSON.parse(raw || "{}");
}

async function writeStoreSettings(data) {
  await ensureStoreSettingsStorage();
  await fs.writeFile(
    STORE_SETTINGS_JSON_PATH,
    JSON.stringify(data, null, 2),
    "utf8"
  );
}

function summarizeItemsForPrompt(items) {
  if (!Array.isArray(items) || !items.length) {
    return "No products are currently available in inventory.";
  }

  return items
    .slice(0, 10)
    .map((item, idx) => {
      const name = item.productName || item.name || `Item ${idx + 1}`;
      const description = item.description || "";
      const price =
        item?.prices?.salePrice ||
        item?.prices?.price ||
        item?.price ||
        "N/A";
      const sizes = Array.isArray(item.sizes)
        ? item.sizes
          .map((s) => `${s.size || "Size"}:${s.stock ?? "?"}`)
          .join(", ")
        : "";
      return `- ${name} | Price: ${price} | Sizes/Stock: ${sizes || "N/A"} | Description: ${description}`;
    })
    .join("\n");
}

function buildConversationHistoryForPrompt(chats, conversationId, maxMessages = 4) {
  if (!Array.isArray(chats) || !conversationId) return "No prior conversation.";
  const conversation = chats.find((c) => c.id === conversationId);
  const messages = Array.isArray(conversation?.messages) ? conversation.messages : [];
  if (!messages.length) return "No prior conversation.";

  return messages
    .slice(-maxMessages)
    .map((m) => {
      const role = m.fromMe ? "Assistant" : "Customer";
      const text = (m.body || `[${m.type || "chat"}]`).toString().trim();
      return `${role}: ${text}`;
    })
    .join("\n");
}

async function generateSalesReply(userMessage, conversationId) {
  const [items, store, chats] = await Promise.all([
    readItemsArray().catch(() => []),
    readStoreSettings().catch(() => ({})),
    readChatsArray().catch(() => [])
  ]);

  const storeName = store?.storeName || "Our Store";
  const currency = store?.currency || "USD";
  const ownerName = store?.ownerName || "";
  const storePhone = store?.phone || "";
  const storeEmail = store?.email || "";
  const storeWebsite = store?.website || "";
  const storeAddress = store?.address || "";
  const history = buildConversationHistoryForPrompt(chats, conversationId);

  const prompt = `
You are a professional sales chatbot for ${storeName}.
Goal: convert customer questions into sales with clear, friendly, short replies.

Rules:
- Reply in plain text only.
- Keep replies very short and simple.
- Use 1 to 3 short lines only.
- Use easy words and short sentences.
- Do not write long explanations.
- Suggest relevant products from catalog when possible.
- If item info is unavailable, say that honestly and offer to follow up.
- Mention currency as ${currency} when sharing prices.
- If the user asks to buy/order, ask for quantity, size, and delivery location.
- Do not invent products outside this catalog.

Store details:
- Store name: ${storeName}
- Owner: ${ownerName || "N/A"}
- Phone: ${storePhone || "N/A"}
- Email: ${storeEmail || "N/A"}
- Address: ${storeAddress || "N/A"}
- Website: ${storeWebsite || "N/A"}
- Currency: ${currency}

Catalog:
${summarizeItemsForPrompt(items)}

Customer message:
${userMessage}

Previous conversation context:
${history}
`.trim();

  const { text } = await askGemini(prompt);
  return (text || "Thanks for your message. How can I help you with our products today?").trim();
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error("AI response timeout");
      err.code = "AI_TIMEOUT";
      reject(err);
    }, ms);

    promise
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

async function generateEmergencyAiReply(userMessage) {
  const [store, items] = await Promise.all([
    readStoreSettings().catch(() => ({})),
    readItemsArray().catch(() => [])
  ]);
  const storeName = store?.storeName || "our shoe store";
  const currency = store?.currency || "USD";
  const sample = (Array.isArray(items) ? items : []).slice(0, 3).map((i) => {
    const n = i.productName || "Shoe";
    const p = i?.prices?.salePrice || i?.prices?.price || "N/A";
    return `${n} (${currency} ${p})`;
  }).join(", ");

  const quickPrompt = `
You are a sales chatbot for ${storeName}.
Reply to customer in 1-2 short lines only.
Be simple and helpful.
If relevant, mention one product from: ${sample || "our latest shoes"}.
Customer: ${userMessage}
`.trim();

  const { text } = await askGemini(quickPrompt);
  return (text || "").trim();
}

async function readChatsArray() {
  await ensureChatsStorage();
  const raw = await fs.readFile(CHATS_JSON_PATH, "utf8");
  const parsed = JSON.parse(raw || "[]");
  return Array.isArray(parsed) ? parsed : [];
}

async function writeChatsArray(chats) {
  await ensureChatsStorage();
  await fs.writeFile(CHATS_JSON_PATH, JSON.stringify(chats, null, 2), "utf8");
}

async function saveMessageToChatHistory(payload) {
  const chats = await readChatsArray();
  const idx = chats.findIndex((c) => c.id === payload.conversationId);
  const existing =
    idx >= 0
      ? chats[idx]
      : {
        id: payload.conversationId,
        name: payload.conversationName || payload.conversationId,
        createdAt: new Date().toISOString(),
        lastMessageAt: null,
        messages: []
      };

  const message = {
    id: payload.id || crypto.randomUUID(),
    fromMe: Boolean(payload.fromMe),
    from: payload.from || "",
    to: payload.to || "",
    author: payload.author || null,
    type: payload.type || "chat",
    body: payload.body || "",
    timestamp: payload.timestamp || new Date().toISOString()
  };

  const merged = {
    ...existing,
    name: payload.conversationName || existing.name || existing.id,
    lastMessageAt: message.timestamp,
    messages: [...(existing.messages || []), message].slice(-200)
  };

  if (idx >= 0) chats[idx] = merged;
  else chats.push(merged);

  chats.sort(
    (a, b) =>
      new Date(b.lastMessageAt || 0).getTime() -
      new Date(a.lastMessageAt || 0).getTime()
  );

  await writeChatsArray(chats);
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
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    const err = new Error("GEMINI_API_KEY is missing. Set it in backend/.env");
    err.status = 503;
    throw err;
  }
  const genAI = new GoogleGenerativeAI(apiKey);
  let lastErr = null;

  for (const modelName of GEMINI_MODELS) {
    try {
      const model = genAI.getGenerativeModel({ model: modelName });
      const result = await Promise.race([
        model.generateContent({
          contents: [{ role: "user", parts: [{ text: message }] }],
          generationConfig: {
            maxOutputTokens: 80,
            temperature: 0.5
          }
        }),
        timeoutPromise(4800)
      ]);
      const text = result?.response?.text?.() || "";
      return { text, raw: result };
    } catch (err) {
      lastErr = err;
      const msg = (err?.message || "").toLowerCase();
      const modelMissing =
        msg.includes("not found") ||
        msg.includes("not supported") ||
        msg.includes("unsupported");
      if (modelMissing) continue;
      throw err;
    }
  }

  throw lastErr || new Error("Gemini API request failed");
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

app.get("/api/store-settings", async (req, res) => {
  try {
    const settings = await readStoreSettings();
    res.json({ ok: true, settings });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to load store settings" });
  }
});

app.post("/api/store-settings", async (req, res) => {
  try {
    const body = req.body || {};
    const settings = {
      storeName: (body.storeName || "").toString().trim(),
      ownerName: (body.ownerName || "").toString().trim(),
      email: (body.email || "").toString().trim(),
      phone: (body.phone || "").toString().trim(),
      address: (body.address || "").toString().trim(),
      currency: (body.currency || "").toString().trim() || "USD",
      timezone: (body.timezone || "").toString().trim() || "UTC",
      website: (body.website || "").toString().trim()
    };
    await writeStoreSettings(settings);
    res.json({ ok: true, settings });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to save store settings" });
  }
});

app.get("/api/chats", async (req, res) => {
  try {
    const chats = await readChatsArray();
    res.json({ ok: true, chats });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to load chats" });
  }
});

app.get("/api/orders", async (req, res) => {
  try {
    const orders = await readOrdersArray();
    res.json({ ok: true, orders });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to load orders" });
  }
});

let whatsappClientRef = null;
let whatsappPresenceKeepAlive = null;
let aiAutoReplyEnabled = true;

app.get("/api/chats/auto-reply", (req, res) => {
  res.json({ ok: true, enabled: aiAutoReplyEnabled });
});

app.post("/api/chats/auto-reply", (req, res) => {
  const enabled = Boolean(req.body?.enabled);
  aiAutoReplyEnabled = enabled;
  res.json({ ok: true, enabled: aiAutoReplyEnabled });
});

app.post("/api/chats/send", async (req, res) => {
  try {
    if (!whatsappClientRef) {
      res.status(503).json({ error: "WhatsApp client not started." });
      return;
    }

    const chatId =
      typeof req.body?.chatId === "string" ? req.body.chatId.trim() : "";
    const text =
      typeof req.body?.text === "string" ? req.body.text.trim() : "";

    if (!chatId || !text) {
      res
        .status(400)
        .json({ error: 'Send JSON body with "chatId" and "text".' });
      return;
    }

    await whatsappClientRef.sendMessage(chatId, text);
    const now = new Date().toISOString();
    await saveMessageToChatHistory({
      conversationId: chatId,
      conversationName: chatId,
      fromMe: true,
      from: "admin",
      to: chatId,
      author: null,
      type: "chat",
      body: text,
      timestamp: now
    });

    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to send message" });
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

  if (!getGeminiApiKey()) {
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
    const body = msg.body?.trim() || `[${msg.type}]`;
    let who = msg.from;
    try {
      const contact = await msg.getContact();
      who = contact.pushname || contact.name || contact.number || msg.from;
    } catch {
      // keep msg.from
    }

    const conversationId = msg.fromMe ? msg.to : msg.from;
    const conversationName = who || conversationId;
    const when =
      typeof msg.timestamp === "number"
        ? new Date(msg.timestamp * 1000).toISOString()
        : new Date().toISOString();

    try {
      await saveMessageToChatHistory({
        id: msg.id?._serialized || undefined,
        conversationId,
        conversationName,
        fromMe: msg.fromMe,
        from: msg.from,
        to: msg.to,
        author: msg.author || null,
        type: msg.type || "chat",
        body,
        timestamp: when
      });
    } catch (err) {
      console.error("Failed to store chat message:", err?.message || err);
    }

    const fromSuffix = msg.author ? ` (in group, author ${msg.author})` : "";
    const direction = msg.fromMe ? "out" : "in";
    console.log(`[WhatsApp ${direction}] ${who}${fromSuffix}: ${body}`);

    // Auto-reply only to incoming user text messages.
    if (msg.fromMe) return;
    if (msg.from === "status@broadcast") return;
    if (msg.type && msg.type !== "chat") return;
    if (!aiAutoReplyEnabled) return;

    try {
      const replyText = await withTimeout(generateSalesReply(body, msg.from), 4500);
      if (!replyText) return;

      await msg.reply(replyText);

      const outgoingWhen = new Date().toISOString();
      try {
        await saveMessageToChatHistory({
          conversationId: msg.from,
          conversationName: who || msg.from,
          fromMe: true,
          from: "bot",
          to: msg.from,
          author: null,
          type: "chat",
          body: replyText,
          timestamp: outgoingWhen
        });
      } catch (err) {
        console.error("Failed to store bot reply:", err?.message || err);
      }
    } catch (err) {
      if (err?.code !== "AI_TIMEOUT") {
        console.error("Failed to generate/send Gemini reply:", err?.message || err);
      } else {
        console.warn("Gemini main reply timeout. Trying lightweight AI reply.");
      }
      try {
        let quickAiReply = "";
        try {
          quickAiReply = await withTimeout(generateEmergencyAiReply(body), 2200);
        } catch {
          quickAiReply = "";
        }

        const safeReply =
          quickAiReply ||
          "Thanks for your message. I am here to help. Please share your shoe size and budget.";
        await msg.reply(safeReply);
      } catch (replyErr) {
        console.error("Failed to send guaranteed fallback reply:", replyErr?.message || replyErr);
      }
    }
  });
}

function startOnlinePresenceKeepAlive(whatsapp) {
  let timer = null;

  const setAvailable = async () => {
    try {
      if (typeof whatsapp.sendPresenceAvailable !== "function") return;
      await whatsapp.sendPresenceAvailable();
    } catch (err) {
      const msg = err?.message || String(err);
      if (msg.includes("detached Frame")) return;
      console.error("Failed to set WhatsApp presence available:", msg);
    }
  };

  const start = () => {
    if (timer) return;
    setAvailable();
    timer = setInterval(setAvailable, 25 * 1000);
  };

  const stop = () => {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
  };

  whatsapp.on("ready", start);
  whatsapp.on("disconnected", stop);

  if (whatsapp?.info) start();

  return { stop };
}

// Start WhatsApp Web client immediately when backend starts.
// This ensures QR/status endpoints are available without waiting
// for the Express `listen` callback.
let whatsappStarted = false;
if (process.env.WHATSAPP === "0") {
  console.log("WhatsApp client skipped (WHATSAPP=0).");
} else {
  const whatsapp = startWhatsAppClient();
  whatsappClientRef = whatsapp;
  attachIncomingMessageLogger(whatsapp);
  whatsappPresenceKeepAlive = startOnlinePresenceKeepAlive(whatsapp);
  whatsappStarted = true;
  console.log("WhatsApp client started.");

  const refreshMinutes = Number(process.env.WHATSAPP_REFRESH_MINUTES) || 60;
  const refreshMs = refreshMinutes * 60 * 1000;
  let refreshing = false;

  async function refreshWhatsAppConnection() {
    if (refreshing) return;
    refreshing = true;
    try {
      console.log(`[WhatsApp] Hourly connection refresh (${refreshMinutes} min).`);

      whatsappPresenceKeepAlive?.stop();
      whatsappPresenceKeepAlive = null;

      if (whatsappClientRef) {
        try {
          await whatsappClientRef.destroy();
        } catch (err) {
          console.warn("[WhatsApp] destroy() failed during refresh:", err?.message || err);
        }
      }

      const whatsapp = startWhatsAppClient();
      whatsappClientRef = whatsapp;
      attachIncomingMessageLogger(whatsapp);
      whatsappPresenceKeepAlive = startOnlinePresenceKeepAlive(whatsapp);
      whatsappStarted = true;
    } finally {
      refreshing = false;
    }
  }

  if (refreshMinutes > 0) {
    setInterval(() => {
      refreshWhatsAppConnection().catch((err) =>
        console.error("[WhatsApp] Hourly refresh failed:", err?.message || err)
      );
    }, refreshMs);
  }
}

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
  if (!whatsappStarted) {
    console.log("WhatsApp client not started.");
  }
});
