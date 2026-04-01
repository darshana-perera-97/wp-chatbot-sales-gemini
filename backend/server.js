require("dotenv").config();

const express = require("express");
const OpenAI = require("openai");
const { MessageMedia } = require("whatsapp-web.js");
const { getWhatsAppState, startWhatsAppClient } = require("./whatsapp-client");
const multer = require("multer");
const cheerio = require("cheerio");
const path = require("path");
const fsSync = require("fs");
const fs = require("fs/promises");
const crypto = require("crypto");

const OPENAI_MODELS = ["gpt-4o-mini"];
function getOpenAIApiKey() {
  return (process.env.OPENAI_API_KEY || "").trim();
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
const FRONTEND_BUILD_PATH = path.join(__dirname, "..", "frontend", "build");
const FRONTEND_INDEX_PATH = path.join(FRONTEND_BUILD_PATH, "index.html");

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

async function writeOrdersArray(orders) {
  await ensureOrdersStorage();
  await fs.writeFile(ORDERS_JSON_PATH, JSON.stringify(orders, null, 2), "utf8");
}

async function readDashboardData() {
  await ensureDashboardStorage();
  const raw = await fs.readFile(DASHBOARD_JSON_PATH, "utf8");
  return JSON.parse(raw || "{}");
}

function toPriceNumber(value) {
  const n = Number((value || "").toString().replace(/[^\d.]/g, ""));
  return Number.isFinite(n) ? n : 0;
}

function dayKey(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = `${d.getMonth() + 1}`.padStart(2, "0");
  const day = `${d.getDate()}`.padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function dayLabel(date) {
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "N/A";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

async function buildRealDashboardData() {
  const [chats, items, orders] = await Promise.all([
    readChatsArray().catch(() => []),
    readItemsArray().catch(() => []),
    readOrdersArray().catch(() => [])
  ]);

  const totalChats = Array.isArray(chats) ? chats.length : 0;
  const totalItems = Array.isArray(items) ? items.length : 0;

  const allMessages = (Array.isArray(chats) ? chats : []).flatMap((c) =>
    Array.isArray(c?.messages) ? c.messages : []
  );
  const totalMessages = allMessages.length;

  const itemById = new Map((Array.isArray(items) ? items : []).map((it) => [it.id, it]));
  let totalSale = 0;
  for (const o of Array.isArray(orders) ? orders : []) {
    if ((o?.status || "").toLowerCase() !== "confirmed") continue;
    const quantity = Number(o?.quantity || 0) || 0;
    if (quantity <= 0) continue;
    const item = itemById.get(o?.productId);
    const price =
      toPriceNumber(item?.prices?.salePrice) ||
      toPriceNumber(item?.prices?.price) ||
      0;
    totalSale += price * quantity;
  }

  const now = new Date();
  const dailyMessagesLast10Days = [];
  for (let i = 9; i >= 0; i -= 1) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - i);
    const key = dayKey(d);
    const count = allMessages.filter((m) => dayKey(m?.timestamp) === key).length;
    dailyMessagesLast10Days.push({ day: i === 0 ? "Today" : dayLabel(d), count });
  }

  const confirmedOrders = (Array.isArray(orders) ? orders : []).filter(
    (o) => (o?.status || "").toLowerCase() === "confirmed"
  );
  const convertedConversationIds = new Set(
    confirmedOrders.map((o) => o?.conversationId).filter(Boolean)
  );

  return {
    totalChats,
    totalMessages,
    totalItems,
    totalSale,
    dailyMessagesLast10Days,
    conversions: {
      convertedChats: convertedConversationIds.size,
      totalChats
    }
  };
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
Goal: convert customer questions into sales with clear, polite, and helpful replies.

Rules:
- Reply in plain text only.
- Use a formal, kind, and user-friendly tone.
- Be respectful and professional in every reply.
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

  const { text } = await askOpenAI(prompt);
  return (text || "Thank you for your message. How may I assist you with our products today?").trim();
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
Use a formal, kind, and user-friendly tone.
Reply to customer in 1-2 short lines only.
Be simple and helpful.
If relevant, mention one product from: ${sample || "our latest shoes"}.
Customer: ${userMessage}
`.trim();

  const { text } = await askOpenAI(quickPrompt);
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

async function askOpenAI(message) {
  const apiKey = getOpenAIApiKey();
  if (!apiKey) {
    const err = new Error("OPENAI_API_KEY is missing. Set it in backend/.env");
    err.status = 503;
    throw err;
  }
  const client = new OpenAI({ apiKey });
  let lastErr = null;

  for (const modelName of OPENAI_MODELS) {
    try {
      const result = await Promise.race([
        client.responses.create({
          model: modelName,
          input: message,
          max_output_tokens: 80,
          temperature: 0.5
        }),
        timeoutPromise(4800)
      ]);
      const text = (result?.output_text || "").trim();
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

  throw lastErr || new Error("OpenAI request failed");
}

app.get("/health", (req, res) => {
  res.json({ ok: true, service: "wp-chatbot-backend" });
});

app.get("/api/dashboard-data", async (req, res) => {
  try {
    const data = await buildRealDashboardData();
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
let aiAutoReplyEnabled = true;
const conversationFlowState = new Map();

function normalizeText(input) {
  return (input || "").toString().trim().toLowerCase();
}

function classifyShoeType(itemName) {
  const n = normalizeText(itemName);
  if (n.includes("boot") || n.includes("hiker")) return "boots";
  if (n.includes("train") || n.includes("gym") || n.includes("lift")) return "training";
  if (n.includes("run") || n.includes("track") || n.includes("sprint") || n.includes("velocity")) {
    return "running";
  }
  if (n.includes("sneaker") || n.includes("retro") || n.includes("court") || n.includes("high")) {
    return "sneakers";
  }
  if (n.includes("canvas") || n.includes("casual") || n.includes("slip") || n.includes("street")) {
    return "casual";
  }
  return "other";
}

function getAvailableShoeTypes(items) {
  const counts = new Map();
  (Array.isArray(items) ? items : []).forEach((item) => {
    const type = classifyShoeType(item?.productName || item?.name || "");
    counts.set(type, (counts.get(type) || 0) + 1);
  });
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([type]) => type);
}

function matchShoeTypeFromMessage(text, availableTypes) {
  const t = normalizeText(text);
  const aliases = {
    running: ["running", "run", "runner", "sport", "sports"],
    sneakers: ["sneaker", "sneakers", "street", "retro", "court"],
    training: ["training", "train", "gym", "workout", "crossfit"],
    boots: ["boots", "boot", "hiking", "hiker"],
    casual: ["casual", "canvas", "slip on", "slip-on", "daily"],
    other: ["other"]
  };
  for (const type of availableTypes) {
    const words = aliases[type] || [type];
    if (words.some((w) => t.includes(w))) return type;
  }
  return null;
}

function parseSizeFromMessage(text) {
  const m = (text || "").match(/\b(\d{1,2}(?:\.\d)?)\b/);
  return m ? m[1] : "";
}

function parseQuantityFromMessage(text) {
  const m = (text || "").match(/\b(\d{1,3})\b/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function parseContactNumber(text) {
  const cleaned = (text || "").toString().replace(/[^\d+]/g, "");
  const digits = cleaned.replace(/\D/g, "");
  if (digits.length < 7 || digits.length > 15) return "";
  return cleaned.startsWith("+") ? `+${digits}` : digits;
}

function isPositiveOrderIntent(text) {
  const t = normalizeText(text);
  return (
    t === "yes" ||
    t.includes("buy") ||
    t.includes("huy") ||
    t.includes("place order") ||
    t.includes("order this") ||
    t.includes("i will") ||
    t.includes("i'll") ||
    t.includes("ok") ||
    t.includes("confirm")
  );
}

function isNegativeOrderIntent(text) {
  const t = normalizeText(text);
  return t === "no" || t.includes("try another") || t.includes("another") || t.includes("next");
}

function findMatchedItemByName(items, matchedIds, messageText) {
  const text = normalizeText(messageText);
  const allowed = new Set(matchedIds || []);
  const list = (Array.isArray(items) ? items : []).filter((it) => allowed.has(it.id));
  if (!list.length) return null;

  const exact = list.find((it) => normalizeText(it.productName || "") === text);
  if (exact) return exact;

  const partial = list.find((it) => {
    const n = normalizeText(it.productName || "");
    return n && (text.includes(n) || n.includes(text));
  });
  return partial || null;
}

function findItemByNameLoose(items, messageText) {
  const list = Array.isArray(items) ? items : [];
  const text = normalizeText(messageText);
  if (!text) return null;

  const exact = list.find((it) => normalizeText(it?.productName || "") === text);
  if (exact) return exact;

  const partial = list.find((it) => {
    const n = normalizeText(it?.productName || "");
    return n && (text.includes(n) || n.includes(text));
  });
  return partial || null;
}

async function sendBotReply(whatsapp, conversationId, conversationName, text) {
  await whatsapp.sendMessage(conversationId, text);
  await saveMessageToChatHistory({
    conversationId,
    conversationName: conversationName || conversationId,
    fromMe: true,
    from: "bot",
    to: conversationId,
    author: null,
    type: "chat",
    body: text,
    timestamp: new Date().toISOString()
  });
}

async function sendImageMediaAndLog(
  whatsapp,
  conversationId,
  conversationName,
  imagePath,
  imageName
) {
  const rel = (imagePath || "").toString().replace(/^[/\\]+/, "");
  if (!rel) return false;
  const filePath = path.join(DATA_DIR, rel);
  const media = MessageMedia.fromFilePath(filePath);
  await whatsapp.sendMessage(conversationId, media);
  await saveMessageToChatHistory({
    conversationId,
    conversationName: conversationName || conversationId,
    fromMe: true,
    from: "bot",
    to: conversationId,
    author: null,
    type: "image",
    body: imageName ? `[image] ${imageName}` : "[image]",
    mediaPath: rel,
    timestamp: new Date().toISOString()
  });
  return true;
}

function looksLikeImageRequest(text) {
  const t = normalizeText(text);
  return (
    t.includes("image") ||
    t.includes("images") ||
    t.includes("photo") ||
    t.includes("photos") ||
    t.includes("pic") ||
    t.includes("picture")
  );
}

function findRelevantProductByText(items, text, preferredIds = []) {
  const list = Array.isArray(items) ? items : [];
  const preferred = new Set(preferredIds || []);
  const lowered = normalizeText(text);

  const score = (item) => {
    let s = 0;
    const name = normalizeText(item?.productName || "");
    if (!name) return s;
    if (preferred.has(item.id)) s += 5;
    if (lowered.includes(name)) s += 20;
    const words = name.split(/\s+/).filter(Boolean);
    words.forEach((w) => {
      if (w.length >= 3 && lowered.includes(w)) s += 2;
    });
    return s;
  };

  const ranked = list
    .map((item) => ({ item, score: score(item) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score);

  if (ranked.length) return ranked[0].item;
  if (preferred.size) {
    const first = list.find((it) => preferred.has(it.id));
    if (first) return first;
  }
  return null;
}

async function sendProductImages(whatsapp, conversationId, conversationName, product) {
  const images = Array.isArray(product?.images) ? product.images.slice(0, 3) : [];
  if (!images.length) {
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      `Sorry, I don't have images saved for ${product?.productName || "this product"} right now.`
    );
    return true;
  }

  await sendBotReply(
    whatsapp,
    conversationId,
    conversationName,
    `Here are images of ${product.productName}:`
  );

  let sentAny = false;
  for (const img of images) {
    try {
      const ok = await sendImageMediaAndLog(
        whatsapp,
        conversationId,
        conversationName,
        img?.path,
        img?.originalName || img?.filename
      );
      if (ok) sentAny = true;
    } catch {
      // continue to next image
    }
  }

  if (!sentAny) {
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      `Sorry, I could not send product images for ${product.productName} now.`
    );
  }
  return true;
}

async function sendSingleProductPreview(whatsapp, conversationId, conversationName, product) {
  if (!product) return;
  await sendBotReply(
    whatsapp,
    conversationId,
    conversationName,
    `${product.productName || "Shoe"}\nAre you buying this? (yes/no)`
  );

  const first = Array.isArray(product.images) && product.images.length ? product.images[0] : null;
  if (!first?.path) return;
  try {
    await sendImageMediaAndLog(
      whatsapp,
      conversationId,
      conversationName,
      first.path,
      first.originalName || first.filename
    );
  } catch {
    // ignore preview image errors
  }
}

function buildProductDetailsText(product) {
  const name = product?.productName || "Shoe";
  const price = product?.prices?.salePrice || product?.prices?.price || "N/A";
  const desc = (product?.description || "").trim();
  const d = product?.details || {};
  const detailParts = [
    d.brand ? `Brand: ${d.brand}` : "",
    d.category ? `Category: ${d.category}` : "",
    d.gender ? `Gender: ${d.gender}` : "",
    d.material ? `Material: ${d.material}` : "",
    d.color ? `Color: ${d.color}` : "",
    d.fitType ? `Fit: ${d.fitType}` : "",
    d.occasion ? `Occasion: ${d.occasion}` : "",
    d.closure ? `Closure: ${d.closure}` : "",
    d.warranty ? `Warranty: ${d.warranty}` : "",
    d.care ? `Care: ${d.care}` : ""
  ].filter(Boolean);

  return `Here are more details for ${name}:\nPrice: ${price}\n${desc ? `Description: ${desc}\n` : ""}${detailParts.join(" | ") || "Additional details: N/A"}`;
}

function scheduleOrderChoicePrompt(whatsapp, conversationId, conversationName, productName) {
  setTimeout(async () => {
    try {
      const state = conversationFlowState.get(conversationId);
      if (!state) return;
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        `Would you like to place order for ${productName || "this product"}, or shall we try another?`
      );
    } catch {
      // ignore delayed prompt failures
    }
  }, 5000);
}

async function handleGuidedShoppingFlow(whatsapp, conversationId, conversationName, incomingText) {
  const text = normalizeText(incomingText);
  const current = conversationFlowState.get(conversationId);

  if (looksLikeImageRequest(text)) {
    const items = await readItemsArray().catch(() => []);
    const selectedFromState =
      current?.selectedProductId
        ? items.find((it) => it.id === current.selectedProductId)
        : null;
    const product =
      selectedFromState ||
      findRelevantProductByText(items, text, current?.matchedItems || []);
    if (product) {
      await sendProductImages(whatsapp, conversationId, conversationName, product);
      if (current) {
        current.step = "confirm_selected_product";
        current.selectedProductId = product.id;
        current.selectedProductName = product.productName || "Shoe";
        conversationFlowState.set(conversationId, current);
      }
      scheduleOrderChoicePrompt(
        whatsapp,
        conversationId,
        conversationName,
        product.productName || "this product"
      );
      return true;
    }
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      "Please share the product name, and I will send its images."
    );
    return true;
  }

  if (!current) {
    conversationFlowState.set(conversationId, { step: "intent" });
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      "Welcome to our shoe store!\nHow can I help you select a shoe today?"
    );
    return true;
  }

  if (current.step === "intent") {
    if (text.includes("buy") || text.includes("shoe") || text.includes("purchase")) {
      current.step = "gender";
      conversationFlowState.set(conversationId, current);
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        "Great! Please tell me the gender: Men, Women, or Unisex."
      );
      return true;
    }
    if (text.includes("other") || text.includes("requirement")) {
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        "Sure, please tell me your requirement. I can also help you buy shoes by size and type."
      );
      return true;
    }
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      "Please tell me: Do you want to buy a shoe, or do you have another requirement?"
    );
    return true;
  }

  if (current.step === "gender") {
    const isMen = text.includes("men") || text.includes("male") || text.includes("boy");
    const isWomen = text.includes("women") || text.includes("female") || text.includes("girl");
    const gender = isMen ? "men" : isWomen ? "women" : "unisex";
    current.gender = gender;
    current.step = "type";
    conversationFlowState.set(conversationId, current);

    const items = await readItemsArray().catch(() => []);
    const types = getAvailableShoeTypes(items);
    const typeLine = types.length ? types.join(", ") : "running, casual, sneakers";
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      `Nice. Available shoe types: ${typeLine}.\nWhich type do you want?`
    );
    return true;
  }

  if (current.step === "type") {
    const items = await readItemsArray().catch(() => []);
    const types = getAvailableShoeTypes(items);
    const selectedType = matchShoeTypeFromMessage(text, types);
    if (!selectedType) {
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        `Please choose one available type: ${types.join(", ")}`
      );
      return true;
    }

    current.type = selectedType;
    current.step = "size";
    conversationFlowState.set(conversationId, current);
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      `Great choice (${selectedType}). Please send your shoe size (example: 41 or 42).`
    );
    return true;
  }

  if (current.step === "size") {
    const requestedSize = parseSizeFromMessage(text);
    if (!requestedSize) {
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        "Please enter a valid shoe size (example: 41)."
      );
      return true;
    }

    const items = await readItemsArray().catch(() => []);
    const matches = items
      .filter((item) => classifyShoeType(item?.productName || "") === current.type)
      .map((item) => {
        const sizeRow = (Array.isArray(item.sizes) ? item.sizes : []).find(
          (s) => String(s?.size || "").trim() === requestedSize
        );
        return { item, stock: sizeRow?.stock || 0 };
      })
      .filter((row) => Number(row.stock) > 0);

    if (!matches.length) {
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        `Sorry, no ${current.type} shoes are in stock for size ${requestedSize} right now.\nPlease share another size.`
      );
      return true;
    }

    const lines = matches.slice(0, 6).map((row) => {
      const name = row.item.productName || "Shoe";
      const price = row.item?.prices?.salePrice || row.item?.prices?.price || "N/A";
      return `- ${name} | Price: ${price}`;
    });

    current.step = "done";
    current.requestedSize = requestedSize;
    current.matchedItems = matches.slice(0, 6).map((m) => m.item?.id).filter(Boolean);
    conversationFlowState.set(conversationId, current);
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      `Available ${current.type} shoes for size ${requestedSize}:\n${lines.join("\n")}\nPlease select one product name from this list to get more details.`
    );
    return true;
  }

  if (current.step === "done") {
    const items = await readItemsArray().catch(() => []);
    const selectedByName = findMatchedItemByName(
      items,
      current.matchedItems || [],
      incomingText
    );
    if (selectedByName) {
      current.selectedProductId = selectedByName.id;
      current.selectedProductName = selectedByName.productName || "Shoe";
      current.step = "details_shared";
      conversationFlowState.set(conversationId, current);
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        `${buildProductDetailsText(selectedByName)}\nDo you want product images? (yes/no)`
      );
      return true;
    }

    if (current.matchedItems?.length) {
      const names = items
        .filter((it) => (current.matchedItems || []).includes(it.id))
        .map((it) => `- ${it.productName}`)
        .slice(0, 6)
        .join("\n");
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        `Please select one product name from the list for more details:\n${names}`
      );
      return true;
    }

    if (text.includes("more detail") || text.includes("details") || text.includes("detail")) {
      const wanted = items.filter((it) => (current.matchedItems || []).includes(it.id));
      const askedProduct =
        findMatchedItemByName(items, current.matchedItems || [], incomingText) ||
        findItemByNameLoose(items, incomingText);

      const target = askedProduct || wanted[0] || null;
      if (!target) {
        await sendBotReply(
          whatsapp,
          conversationId,
          conversationName,
          "Sure. Tell me the product name you want, and I will share more details."
        );
        return true;
      }

      current.selectedProductId = target.id;
      current.selectedProductName = target.productName || "Shoe";
      current.step = "details_shared";
      conversationFlowState.set(conversationId, current);

      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        `${buildProductDetailsText(target)}\nDo you want product images? (yes/no)`
      );
      return true;
    }

    if (text.includes("continue") || text.includes("buy") || text.includes("order") || text === "yes") {
      const items = await readItemsArray().catch(() => []);
      const firstMatch = items.find((it) => (current.matchedItems || []).includes(it.id));
      if (!firstMatch) {
        await sendBotReply(
          whatsapp,
          conversationId,
          conversationName,
          "Please tell me which product you want to buy."
        );
        return true;
      }
      current.selectedProductId = firstMatch.id;
      current.selectedProductName = firstMatch.productName || "Shoe";
      current.step = "confirm_selected_product";
      conversationFlowState.set(conversationId, current);
      await sendSingleProductPreview(
        whatsapp,
        conversationId,
        conversationName,
        firstMatch
      );
      return true;
    }
    if (text.includes("size")) {
      current.step = "size";
      conversationFlowState.set(conversationId, current);
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        "Sure. Please send the new size."
      );
      return true;
    }
    return false;
  }

  if (current.step === "details_shared") {
    if (text === "yes" || text.includes("image") || text.includes("photo")) {
      const items = await readItemsArray().catch(() => []);
      const selected = items.find((it) => it.id === current.selectedProductId);
      if (selected) {
        await sendProductImages(whatsapp, conversationId, conversationName, selected);
        current.step = "confirm_selected_product";
        conversationFlowState.set(conversationId, current);
        scheduleOrderChoicePrompt(
          whatsapp,
          conversationId,
          conversationName,
          selected.productName || "this product"
        );
        return true;
      }
    }
    if (text === "no" || text.includes("no")) {
      current.step = "confirm_selected_product";
      conversationFlowState.set(conversationId, current);
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        `Would you like to place order for ${current.selectedProductName || "this product"}, or shall we try another?`
      );
      return true;
    }
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      'Please reply "yes" to get images, or "no" to continue.'
    );
    return true;
  }

  if (current.step === "confirm_selected_product") {
    if (isPositiveOrderIntent(text)) {
      const items = await readItemsArray().catch(() => []);
      const selected = items.find((it) => it.id === current.selectedProductId);
      if (selected) {
        const price = selected?.prices?.salePrice || selected?.prices?.price || "N/A";
        await sendBotReply(
          whatsapp,
          conversationId,
          conversationName,
          `Order item confirmation:\nName: ${selected.productName || "Shoe"}\nPrice: ${price}`
        );
        const first = Array.isArray(selected.images) ? selected.images[0] : null;
        if (first?.path) {
          try {
            await sendImageMediaAndLog(
              whatsapp,
              conversationId,
              conversationName,
              first.path,
              first.originalName || first.filename
            );
          } catch {
            // ignore image send failure
          }
        }
      }
      current.step = "quantity";
      conversationFlowState.set(conversationId, current);
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        `How many pairs of "${current.selectedProductName}" do you want?`
      );
      return true;
    }
    if (isNegativeOrderIntent(text)) {
      const items = await readItemsArray().catch(() => []);
      const list = items.filter((it) => (current.matchedItems || []).includes(it.id));
      const currentIdx = list.findIndex((it) => it.id === current.selectedProductId);
      const next = list[currentIdx + 1] || null;
      if (!next) {
        await sendBotReply(
          whatsapp,
          conversationId,
          conversationName,
          "No more products in this list. Please share another size or type."
        );
        current.step = "size";
        conversationFlowState.set(conversationId, current);
        return true;
      }
      current.selectedProductId = next.id;
      current.selectedProductName = next.productName || "Shoe";
      conversationFlowState.set(conversationId, current);
      await sendSingleProductPreview(whatsapp, conversationId, conversationName, next);
      return true;
    }
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      'Please reply "yes" or "no".'
    );
    return true;
  }

  if (current.step === "quantity") {
    const qty = parseQuantityFromMessage(text);
    if (!qty) {
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        "Please send a valid quantity (example: 1 or 2)."
      );
      return true;
    }
    current.quantity = qty;
    current.step = "customer_name";
    conversationFlowState.set(conversationId, current);
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      "Please send customer name (one message)."
    );
    return true;
  }

  if (current.step === "customer_name") {
    const name = (incomingText || "").toString().trim();
    if (!name || name.length < 2) {
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        "Please send a valid customer name."
      );
      return true;
    }
    current.customerName = name;
    current.step = "contact_number";
    conversationFlowState.set(conversationId, current);
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      "Please send contact number in the next message."
    );
    return true;
  }

  if (current.step === "contact_number") {
    const contactNumber = parseContactNumber(incomingText);
    if (!contactNumber) {
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        "Please send a valid contact number."
      );
      return true;
    }
    current.contactNumber = contactNumber;
    current.step = "delivery_address";
    conversationFlowState.set(conversationId, current);
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      "Now send delivery address in the next message."
    );
    return true;
  }

  if (current.step === "delivery_address") {
    const address = (incomingText || "").toString().trim();
    if (!address || address.length < 5) {
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        "Please send a valid delivery address."
      );
      return true;
    }
    current.deliveryAddress = address;
    current.step = "confirm_order";
    conversationFlowState.set(conversationId, current);
    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      `Please confirm your order:\n- Product: ${current.selectedProductName || "Shoe"}\n- Size: ${current.requestedSize || "N/A"}\n- Quantity: ${current.quantity || 1}\n- Name: ${current.customerName}\n- Contact: ${current.contactNumber || "N/A"}\n- Address: ${current.deliveryAddress}\nReply "confirm" to place order or "cancel" to stop.`
    );
    return true;
  }

  if (current.step === "confirm_order") {
    if (text.includes("confirm") || text === "yes") {
      const orders = await readOrdersArray().catch(() => []);
      const newOrder = {
        id: crypto.randomBytes(8).toString("hex"),
        conversationId,
        customerName: current.customerName || "",
        contactNumber: current.contactNumber || "",
        deliveryAddress: current.deliveryAddress || "",
        productId: current.selectedProductId || null,
        productName: current.selectedProductName || "Shoe",
        size: current.requestedSize || "",
        quantity: current.quantity || 1,
        shoeType: current.type || "",
        status: "confirmed",
        createdAt: new Date().toISOString()
      };
      orders.push(newOrder);
      await writeOrdersArray(orders);
      conversationFlowState.delete(conversationId);
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        `Order confirmed! Your order ID is ${newOrder.id}. Thank you.`
      );
      return true;
    }

    if (text.includes("cancel") || text === "no") {
      conversationFlowState.delete(conversationId);
      await sendBotReply(
        whatsapp,
        conversationId,
        conversationName,
        "Order cancelled. If you want, we can start again and find another shoe."
      );
      return true;
    }

    await sendBotReply(
      whatsapp,
      conversationId,
      conversationName,
      'Please reply "confirm" to place order or "cancel" to stop.'
    );
    return true;
  }

  return false;
}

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
      const detailsParsed = parseMaybeJson(req.body.detailsJson);
      const details =
        detailsParsed && typeof detailsParsed === "object" ? detailsParsed : {};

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
        details,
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
      const detailsParsed = parseMaybeJson(req.body.detailsJson);
      const details =
        detailsParsed && typeof detailsParsed === "object" ? detailsParsed : {};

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
        details,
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
    const details =
      draft?.details && typeof draft.details === "object" ? draft.details : {};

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
      details,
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

  if (!getOpenAIApiKey()) {
    res.status(503).json({
      error: "Service unavailable",
      detail: "Set OPENAI_API_KEY in the environment."
    });
    return;
  }

  try {
    const { text } = await askOpenAI(message);
    res.json({ reply: text });
  } catch (err) {
    const status = err.status >= 400 && err.status < 600 ? err.status : 502;
    res.status(status).json({
      error: "OpenAI request failed",
      detail: err.message
    });
  }
});

// Serve React production build from backend.
if (fsSync.existsSync(FRONTEND_BUILD_PATH)) {
  app.use(express.static(FRONTEND_BUILD_PATH));
}

// SPA fallback: let React Router handle non-API routes.
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api") || req.path === "/health") {
    next();
    return;
  }
  if (req.path.includes(".")) {
    next();
    return;
  }
  if (fsSync.existsSync(FRONTEND_INDEX_PATH)) {
    res.sendFile(FRONTEND_INDEX_PATH);
    return;
  }
  next();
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
      const handledByFlow = await handleGuidedShoppingFlow(
        whatsapp,
        msg.from,
        who || msg.from,
        body
      );
      if (handledByFlow) return;
    } catch (flowErr) {
      console.error("Guided flow failed:", flowErr?.message || flowErr);
    }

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
        console.error("Failed to generate/send OpenAI reply:", err?.message || err);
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
          "Thank you for your message. I am happy to help. Please share your shoe size and budget.";
        await msg.reply(safeReply);
      } catch (replyErr) {
        console.error("Failed to send guaranteed fallback reply:", replyErr?.message || replyErr);
      }
    }
  });
}

function startOnlinePresenceKeepAlive(whatsapp) {
  const setAvailable = async () => {
    try {
      if (typeof whatsapp.sendPresenceAvailable === "function") {
        await whatsapp.sendPresenceAvailable();
      }
    } catch (err) {
      console.error("Failed to set WhatsApp presence available:", err?.message || err);
    }
  };

  // Set presence once on start and refresh periodically.
  setAvailable();
  const timer = setInterval(setAvailable, 25 * 1000);

  whatsapp.on("disconnected", () => {
    clearInterval(timer);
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
  whatsappClientRef = whatsapp;
  attachIncomingMessageLogger(whatsapp);
  startOnlinePresenceKeepAlive(whatsapp);
  whatsappStarted = true;
  console.log("WhatsApp client started.");
}

app.listen(PORT, () => {
  console.log(`Server listening on http://localhost:${PORT}`);
  if (!whatsappStarted) {
    console.log("WhatsApp client not started.");
  }
});
