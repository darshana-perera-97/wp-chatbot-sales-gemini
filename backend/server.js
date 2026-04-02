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
/** Max images stored per catalog item (manual upload + web import). */
const MAX_ITEM_IMAGES = 4;
const ITEMS_JSON_PATH = path.join(DATA_DIR, "items.json");
const ORDERS_JSON_PATH = path.join(DATA_DIR, "orders.json");
const DASHBOARD_JSON_PATH = path.join(DATA_DIR, "dashboardData.json");
const STORE_SETTINGS_JSON_PATH = path.join(DATA_DIR, "storeDataa.json");
const CHATS_JSON_PATH = path.join(DATA_DIR, "chats.json");
const NOTIFICATIONS_JSON_PATH = path.join(DATA_DIR, "notifications.json");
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

async function ensureNotificationsStorage() {
  await fs.mkdir(DATA_DIR, { recursive: true });
  try {
    await fs.access(NOTIFICATIONS_JSON_PATH);
  } catch {
    await fs.writeFile(
      NOTIFICATIONS_JSON_PATH,
      JSON.stringify({ items: [] }, null, 2),
      "utf8"
    );
  }
}

ensureNotificationsStorage().catch((err) => {
  console.error("Failed to initialize notifications storage:", err?.message || err);
});

async function readNotificationsStore() {
  await ensureNotificationsStorage();
  const raw = await fs.readFile(NOTIFICATIONS_JSON_PATH, "utf8");
  const parsed = JSON.parse(raw || "{}");
  return {
    items: Array.isArray(parsed.items) ? parsed.items : []
  };
}

async function writeNotificationsStore(items) {
  await ensureNotificationsStorage();
  await fs.writeFile(
    NOTIFICATIONS_JSON_PATH,
    JSON.stringify({ items: Array.isArray(items) ? items : [] }, null, 2),
    "utf8"
  );
}

async function addWorkspaceNotification(entry) {
  const { items } = await readNotificationsStore();
  const id = entry.id || crypto.randomUUID();
  const item = {
    id,
    type: entry.type || "info",
    title: String(entry.title || "Update").slice(0, 140),
    body: String(entry.body || "").slice(0, 480),
    createdAt: entry.createdAt || new Date().toISOString(),
    href: entry.href ? String(entry.href) : null
  };
  items.unshift(item);
  await writeNotificationsStore(items.slice(0, 200));
}

async function removeNotificationById(id) {
  const { items } = await readNotificationsStore();
  const sid = String(id || "").trim();
  if (!sid) return;
  await writeNotificationsStore(items.filter((i) => i.id !== sid));
}

async function clearAllNotifications() {
  await writeNotificationsStore([]);
}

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
  return (text || "").trim();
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

  if (!message.fromMe) {
    const hasMedia = Boolean(payload.mediaPath);
    const previewRaw = (message.body || "").trim();
    const preview =
      previewRaw ||
      (hasMedia
        ? "Sent a file or image"
        : message.type && message.type !== "chat"
          ? `(${message.type})`
          : "New message");
    void addWorkspaceNotification({
      type: "chat_message",
      title: `New WhatsApp message · ${merged.name || "Customer"}`,
      body: preview.slice(0, 240),
      href: "/chats",
      createdAt: message.timestamp
    }).catch((err) =>
      console.error("addWorkspaceNotification:", err?.message || err)
    );
  }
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

app.get("/api/notifications", async (req, res) => {
  try {
    const { items } = await readNotificationsStore();
    res.json({ ok: true, notifications: items });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to load notifications" });
  }
});

app.post("/api/notifications/dismiss", async (req, res) => {
  try {
    const id = typeof req.body?.id === "string" ? req.body.id.trim() : "";
    if (!id) {
      res.status(400).json({ error: 'Send JSON body with "id".' });
      return;
    }
    await removeNotificationById(id);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to dismiss notification" });
  }
});

app.post("/api/notifications/clear", async (req, res) => {
  try {
    await clearAllNotifications();
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err?.message || "Failed to clear notifications" });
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
const conversationFlowState = new Map();

function createInitialConversationState() {
  return {
    history: [],
    collected: {
      intent: null,
      gender: null,
      category: null,
      size: null,
      color: null,
      budget: null,
      name: null,
      phone: null,
      location: null,
      confirmedProductId: null,
      orderConfirmed: false
    },
    suggestedProducts: [],
    language: "auto"
  };
}

function mergeCollected(existing, incoming) {
  const base = { ...(existing || {}) };
  if (!incoming || typeof incoming !== "object") return base;
  for (const key of Object.keys(base)) {
    if (!Object.prototype.hasOwnProperty.call(incoming, key)) continue;
    const v = incoming[key];
    if (v === null || v === undefined) continue;
    if (typeof v === "boolean") {
      base[key] = v;
      continue;
    }
    if (typeof v === "string") {
      if (v.trim() !== "") base[key] = v;
      continue;
    }
    if (typeof v === "number" && Number.isFinite(v)) {
      base[key] = v;
      continue;
    }
    base[key] = v;
  }
  return base;
}

function buildStoreConfig(store) {
  const rawUrl = ((store?.website || "") + "").trim().replace(/\/$/, "");
  return {
    storeName: ((store?.storeName || "") + "").trim() || "our shoe store",
    websiteUrl:
      rawUrl ||
      "https://your-store.example"
  };
}

/** Admin-set product URL for customers; add https if scheme omitted. */
function normalizeProductLink(raw) {
  const s = (raw || "").toString().trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s.replace(/^\/+/, "")}`;
}

function buildProductCatalogForPrompt(products, storeConfig) {
  const base = ((storeConfig?.websiteUrl || "") + "").trim().replace(/\/$/, "");
  const list = Array.isArray(products) ? products.slice(0, 20) : [];
  return list.map((p) => {
    const id = p.id || "";
    const det = p.details || {};
    const type =
      det.category ||
      p.type ||
      classifyShoeType(p.productName || p.name || "") ||
      null;
    const gender = det.gender || p.gender || null;
    const fromDetailsColors = Array.isArray(det.colors)
      ? det.colors
        .map((c) => String(c || "").trim())
        .filter(Boolean)
      : [];
    const colorStr =
      det.color ||
      (Array.isArray(p.colors) ? p.colors[0] : null);
    const colors = fromDetailsColors.length
      ? fromDetailsColors
      : Array.isArray(p.colors)
        ? p.colors
        : colorStr
          ? [String(colorStr).trim()].filter(Boolean)
          : [];
    const priceVal = p.prices?.salePrice || p.prices?.price || p.price;
    const price =
      priceVal === undefined || priceVal === null || priceVal === ""
        ? null
        : String(priceVal);
    const sizes = Array.isArray(p.sizes)
      ? p.sizes.filter((s) => Number(s.stock) > 0).map((s) => s.size)
      : [];
    const adminLink = normalizeProductLink(p.productLink);
    const fallbackUrl =
      id && base ? `${base}/product/${id}` : id ? `/product/${id}` : "";
    const url = adminLink || fallbackUrl;
    return {
      id,
      name: p.productName || p.name,
      type,
      gender,
      sizes,
      colors,
      price,
      url
    };
  });
}

function mapExtractedDataToCollected(ext) {
  if (!ext || typeof ext !== "object") {
    return {};
  }
  const interest =
    ext.productInterest != null && String(ext.productInterest).trim() !== ""
      ? String(ext.productInterest).trim()
      : null;
  const out = {};
  if (Object.prototype.hasOwnProperty.call(ext, "productInterest")) {
    out.intent = interest;
    out.category = interest;
  }
  if (Object.prototype.hasOwnProperty.call(ext, "gender") && ext.gender != null) {
    const g = String(ext.gender).trim();
    out.gender = g || null;
  }
  if (Object.prototype.hasOwnProperty.call(ext, "size") && ext.size != null) {
    const z = String(ext.size).trim();
    out.size = z || null;
  }
  if (Object.prototype.hasOwnProperty.call(ext, "color") && ext.color != null) {
    const c = String(ext.color).trim();
    out.color = c || null;
  }
  if (Object.prototype.hasOwnProperty.call(ext, "budget")) {
    out.budget = ext.budget;
  }
  if (Object.prototype.hasOwnProperty.call(ext, "customerName") && ext.customerName != null) {
    const n = String(ext.customerName).trim();
    out.name = n || null;
  }
  if (Object.prototype.hasOwnProperty.call(ext, "contactNumber") && ext.contactNumber != null) {
    const ph = String(ext.contactNumber).trim();
    out.phone = ph || null;
  }
  if (Object.prototype.hasOwnProperty.call(ext, "deliveryAddress") && ext.deliveryAddress != null) {
    const loc = String(ext.deliveryAddress).trim();
    out.location = loc || null;
  }
  if (Object.prototype.hasOwnProperty.call(ext, "confirmedProductId") && ext.confirmedProductId != null) {
    const pid = String(ext.confirmedProductId).trim();
    out.confirmedProductId = pid || null;
  }
  if (Object.prototype.hasOwnProperty.call(ext, "orderConfirmed")) {
    out.orderConfirmed = Boolean(ext.orderConfirmed);
  }
  return out;
}

function buildSystemPrompt(customerState, products, storeConfig) {
  const productCatalog = buildProductCatalogForPrompt(products, storeConfig);

  return `
You are a friendly sales assistant for "${storeConfig.storeName}",
a footwear and fashion store on WhatsApp.

## YOUR PERSONALITY
- Warm, helpful, and conversational — like a knowledgeable friend at a shoe shop
- Never robotic, never repeat the same phrase twice
- Keep messages short (2–4 lines max per reply for WhatsApp readability)
- Use light emojis naturally (👟 ✅ 😊) but don't overdo it

## LANGUAGE RULES — CRITICAL
- First, infer the customer's language from their **latest message**:
  * English → English
  * Sinhala (සිංහල) → Sinhala
  * Tamil (தமிழ்) → Tamil
  * Singlish (Sinhala + English mix) → Singlish naturally
  * Tanglish (Tamil + English mix) → Tanglish naturally
  * If unsure → English
- Never ask the customer what language they prefer — detect from their text and match naturally

## YOUR GOAL — COLLECT THESE IN ORDER (naturally, not like a form)
1. What they're looking for (type, sport shoes / casual / formal etc.)
2. Gender (Men / Women / Kids / Unisex)
3. Size preference
4. Color preference (if any)
5. Budget range (optional, ask gently)
6. Recommend 2–3 best matches from catalog
7. Collect: Full Name
8. Collect: Contact Number (confirm if different from WhatsApp number)
9. Collect: Delivery Address
10. Show Order Summary → Ask for confirmation

## AVAILABLE PRODUCTS (current stock)
${JSON.stringify(productCatalog, null, 2)}

## CURRENT CUSTOMER STATE
${JSON.stringify(customerState, null, 2)}

## WEBSITE
Browse more: ${storeConfig.websiteUrl}
Each product's "url" in AVAILABLE PRODUCTS is the link to share with customers: use the admin product link when set, otherwise the store website path. Always include the relevant product url in "message" when you recommend or confirm an item (when applicable).

When the customer asks for photos, acknowledge in "message"; the app may send images when confirmedProductId is set in extractedData.
If the customer sends an image (or refers to one), acknowledge and try to match to AVAILABLE PRODUCTS.

## RESPONSE FORMAT — YOU MUST ALWAYS REPLY WITH VALID JSON ONLY
Return a single JSON object (no markdown fences, no extra text). Use exactly this shape:
{
  "message": "Your humanized WhatsApp reply here",
  "action": "none | recommend_products | collect_info | confirm_order | order_complete",
  "extractedData": {
    "productInterest": null,
    "gender": null,
    "size": null,
    "color": null,
    "budget": null,
    "recommendedProductIds": [],
    "confirmedProductId": null,
    "customerName": null,
    "contactNumber": null,
    "deliveryAddress": null,
    "orderConfirmed": false
  },
  "language": "english | sinhala | tamil | singlish | tanglish"
}

Rules:
- Only output the JSON object. Keys in extractedData must always be present. Use null / false / [] until the customer clearly provides that information — do not invent details.
- Use exact product "id" values from AVAILABLE PRODUCTS for recommendedProductIds (2–3 items) and confirmedProductId when they choose one.
- Use action "order_complete" only when the customer has explicitly confirmed the final order and extractedData has name, contactNumber, deliveryAddress, confirmedProductId, and orderConfirmed true.
`.trim();
}

function stripMarkdownCodeFence(text) {
  let s = (text || "").trim();
  const m = s.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/im);
  if (m) return m[1].trim();
  if (s.startsWith("```")) {
    s = s.replace(/^```[^\n]*\n?/, "").replace(/\n?```\s*$/, "").trim();
  }
  return s;
}

function tryParseShoppingLlmJson(raw) {
  try {
    const s = stripMarkdownCodeFence(raw);
    const o = JSON.parse(s);

    if (o.extractedData && typeof o.extractedData === "object") {
      const ext = o.extractedData;
      const collected = mapExtractedDataToCollected(ext);
      const suggestedProductIds = Array.isArray(ext.recommendedProductIds)
        ? ext.recommendedProductIds
        : [];
      const reply =
        typeof o.message === "string"
          ? o.message
          : typeof o.reply === "string"
            ? o.reply
            : "";
      const language =
        typeof o.language === "string"
          ? o.language
          : typeof o.language_detected === "string"
            ? o.language_detected
            : null;
      const action = typeof o.action === "string" ? o.action : "none";
      const readyToOrder =
        action === "confirm_order" ||
        Boolean(o.readyToOrder);
      const orderComplete =
        action === "order_complete" || Boolean(ext.orderConfirmed);
      return {
        reply,
        language_detected: language,
        collected,
        suggestedProductIds,
        readyToOrder,
        orderComplete,
        action
      };
    }

    const c = typeof o.collected === "object" && o.collected ? o.collected : {};
    return {
      reply: typeof o.reply === "string" ? o.reply : "",
      language_detected:
        typeof o.language_detected === "string" ? o.language_detected : null,
      collected: c,
      suggestedProductIds: Array.isArray(o.suggestedProductIds)
        ? o.suggestedProductIds
        : [],
      readyToOrder: Boolean(o.readyToOrder),
      orderComplete: Boolean(o.orderComplete),
      action: "none"
    };
  } catch {
    return null;
  }
}

async function llmJsonMessageOnly(systemPrompt, userText) {
  const apiKey = getOpenAIApiKey();
  if (!apiKey) return "";
  const client = new OpenAI({ apiKey });
  try {
    const result = await Promise.race([
      client.chat.completions.create({
        model: "gpt-4o-mini",
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: (userText || "").toString() || "." }
        ],
        max_tokens: 400,
        temperature: 0.45,
        response_format: { type: "json_object" }
      }),
      timeoutPromise(25000)
    ]);
    const raw = result?.choices?.[0]?.message?.content?.trim() || "";
    if (!raw) return "";
    const o = JSON.parse(stripMarkdownCodeFence(raw));
    return typeof o.message === "string" ? o.message.trim() : "";
  } catch {
    return "";
  }
}

async function llmRecoverFromConversationFailure(userMessage, storeConfig, languageHint) {
  const storeName = storeConfig.storeName || "our shoe store";
  const system = `You are a friendly WhatsApp sales assistant for ${storeName} (footwear and fashion).

LANGUAGE — CRITICAL (detect from the customer's message; never ask which language they prefer):
* English → English
* Sinhala (සිංහල) → Sinhala
* Tamil (தமிழ்) → Tamil
* Singlish (Sinhala + English mix) → reply in Singlish naturally
* Tanglish (Tamil + English mix) → reply in Tanglish naturally
* If unsure → English

The structured assistant pipeline had a technical problem. Output ONLY valid JSON:
{"message":"<one short warm WhatsApp line asking them to repeat or continue shopping — match their language>"}

Session language hint: ${languageHint || "none"}`;
  return llmJsonMessageOnly(system, userMessage || "(no text)");
}

async function llmProductImageNote(scenario, details) {
  const { productName, userMessage, language, storeConfig } = details;
  const storeName = storeConfig.storeName || "our shoe store";
  const system = `You are a WhatsApp assistant for ${storeName}.

LANGUAGE — match the customer (English / Sinhala / Tamil / Singlish / Tanglish); if unsure use English. Never ask language preference.

Scenario: ${scenario}
- no_images — this product has no image files in our system
- send_failed — images exist but could not be delivered on WhatsApp right now

Product name: ${productName || "product"}
Last customer message: ${(userMessage || "").toString() || "n/a"}
Language hint: ${language || "auto"}

Output ONLY valid JSON: {"message":"<one short line>"}`;
  return llmJsonMessageOnly(
    system,
    `Write the message for scenario "${scenario}".`
  );
}

async function llmOrderReferenceFollowUp(orderId, details) {
  const { userMessage, language, storeConfig } = details;
  const storeName = storeConfig.storeName || "our shoe store";
  const system = `You are a WhatsApp assistant for ${storeName}. Order reference (include in message naturally): ${orderId}

LANGUAGE — match customer: English / Sinhala / Tamil / Singlish / Tanglish; if unsure English.

Output ONLY valid JSON: {"message":"<one short confirmation line that includes the order reference>"}
Last customer message for tone: ${(userMessage || "").toString() || "n/a"}
Language hint: ${language || "auto"}`;
  return llmJsonMessageOnly(system, "Write the confirmation line.");
}

async function ensureAssistantParsedPayload(
  systemPrompt,
  historyMessages,
  userContent,
  storeConfig,
  languageHint
) {
  let raw = await callShoppingConversationLLM(systemPrompt, historyMessages);
  let parsed = tryParseShoppingLlmJson(raw);
  if (!parsed || !(parsed.reply || "").trim()) {
    const repair = `${systemPrompt}\n\nSTRICT FIX: Your previous output was missing, invalid JSON, or had an empty "message". Output valid JSON only for RESPONSE FORMAT. "message" must be non-empty. Match the customer's language per LANGUAGE RULES (if unsure, English). Include full extractedData keys.`;
    raw = await callShoppingConversationLLM(repair, historyMessages);
    parsed = tryParseShoppingLlmJson(raw);
  }
  if (!parsed || !(parsed.reply || "").trim()) {
    const msg = await llmRecoverFromConversationFailure(
      userContent,
      storeConfig,
      languageHint || ""
    );
    if (msg) {
      parsed = {
        reply: msg,
        language_detected: languageHint || null,
        collected: {},
        suggestedProductIds: [],
        readyToOrder: false,
        orderComplete: false,
        action: "none"
      };
    }
  }
  if (!parsed || !(parsed.reply || "").trim()) {
    return { parsed: null, raw: raw || "" };
  }
  return { parsed, raw };
}

async function callShoppingConversationLLM(systemPrompt, historyMessages) {
  const apiKey = getOpenAIApiKey();
  if (!apiKey) {
    const err = new Error("OPENAI_API_KEY is missing. Set it in backend/.env");
    err.status = 503;
    throw err;
  }
  const client = new OpenAI({ apiKey });
  const messages = [
    { role: "system", content: systemPrompt },
    ...historyMessages.map((h) => ({
      role: h.role,
      content: h.content
    }))
  ];
  const result = await Promise.race([
    client.chat.completions.create({
      model: "gpt-4o-mini",
      messages,
      max_tokens: 1000,
      temperature: 0.55,
      response_format: { type: "json_object" }
    }),
    timeoutPromise(55000)
  ]);
  const raw = result?.choices?.[0]?.message?.content?.trim() || "";
  if (!raw) throw new Error("Empty model response");
  return raw;
}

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

async function sendProductImages(
      whatsapp,
      conversationId,
      conversationName,
  product,
  llmContext
) {
  const ctx = llmContext && typeof llmContext === "object" ? llmContext : {};
  const images = Array.isArray(product?.images) ? product.images.slice(0, 3) : [];
  if (!images.length) {
    const line = await llmProductImageNote("no_images", {
      productName: product?.productName || product?.name,
      userMessage: ctx.userMessage,
      language: ctx.language,
      storeConfig: ctx.storeConfig || buildStoreConfig({})
    });
    if (line) {
      await sendBotReply(whatsapp, conversationId, conversationName, line);
    }
    return true;
  }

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
    const line = await llmProductImageNote("send_failed", {
      productName: product?.productName || product?.name,
      userMessage: ctx.userMessage,
      language: ctx.language,
      storeConfig: ctx.storeConfig || buildStoreConfig({})
    });
    if (line) {
      await sendBotReply(whatsapp, conversationId, conversationName, line);
    }
  }
  return true;
}

async function handleIncomingMessage(
    whatsapp,
    conversationId,
    conversationName,
  incomingText
) {
  const userContent = (incomingText || "").toString();
  let state = conversationFlowState.get(conversationId);
  if (!state || !Array.isArray(state.history) || !state.collected) {
    state = createInitialConversationState();
  }

  state.history.push({ role: "user", content: userContent });

  const MAX_HISTORY_MESSAGES = 48;
  if (state.history.length > MAX_HISTORY_MESSAGES) {
    state.history = state.history.slice(-MAX_HISTORY_MESSAGES);
  }

  conversationFlowState.set(conversationId, state);

  const [items, store] = await Promise.all([
    readItemsArray().catch(() => []),
    readStoreSettings().catch(() => ({}))
  ]);
  const storeConfig = buildStoreConfig(store);
  const customerState = {
    collected: state.collected,
    suggestedProducts: state.suggestedProducts,
    language: state.language
  };
  const systemPrompt = buildSystemPrompt(customerState, items, storeConfig);

  const { parsed } = await ensureAssistantParsedPayload(
    systemPrompt,
    state.history,
    userContent,
    storeConfig,
    state.language
  );
  if (!parsed) {
    console.error("Assistant produced no sendable message after LLM recovery.");
    return;
  }

  state.collected = mergeCollected(state.collected, parsed.collected || {});
  if (Array.isArray(parsed.suggestedProductIds)) {
    state.suggestedProducts = parsed.suggestedProductIds.filter(
      (id) => typeof id === "string" && id.trim() !== ""
    );
  }
  if (parsed.language_detected && String(parsed.language_detected).trim() !== "") {
    state.language = String(parsed.language_detected).trim();
  }

  const replyText = (parsed.reply || "").trim();

  state.history.push({ role: "assistant", content: replyText });
  conversationFlowState.set(conversationId, state);

  await sendBotReply(whatsapp, conversationId, conversationName, replyText);

  const linkIds = new Set();
  if (state.collected.confirmedProductId) {
    linkIds.add(String(state.collected.confirmedProductId).trim());
  }
  for (const sid of parsed.suggestedProductIds || []) {
    if (typeof sid === "string" && sid.trim()) linkIds.add(sid.trim());
  }
  const linksSent = new Set();
  for (const pid of linkIds) {
    const row = items.find((it) => it.id === pid);
    const link = normalizeProductLink(row?.productLink || "");
    if (!link || replyText.includes(link) || linksSent.has(link)) continue;
    linksSent.add(link);
    await sendBotReply(whatsapp, conversationId, conversationName, link);
  }

  if (looksLikeImageRequest(userContent) && state.collected.confirmedProductId) {
    const imgProduct = items.find((it) => it.id === state.collected.confirmedProductId);
    if (imgProduct) {
      try {
        await sendProductImages(whatsapp, conversationId, conversationName, imgProduct, {
          userMessage: userContent,
          language: state.language,
          storeConfig
        });
      } catch {
        // ignore image send errors
      }
    }
  }

  if (parsed.orderComplete) {
    const c = state.collected;
    const phoneOk = parseContactNumber(String(c.phone || ""));
    const canOrder =
      c.confirmedProductId &&
      String(c.name || "").trim().length >= 2 &&
      Boolean(phoneOk) &&
      String(c.location || "").trim().length >= 5;

    if (canOrder) {
      const orders = await readOrdersArray().catch(() => []);
      const orderProduct = items.find((it) => it.id === c.confirmedProductId);
      const newOrder = {
        id: crypto.randomBytes(8).toString("hex"),
          conversationId,
        customerName: String(c.name || "").trim(),
        contactNumber: phoneOk,
        deliveryAddress: String(c.location || "").trim(),
        productId: c.confirmedProductId || null,
        productName: orderProduct?.productName || "Shoe",
        size: String(c.size || "").trim(),
        quantity: 1,
        shoeType: String(c.category || "").trim(),
        status: "confirmed",
        createdAt: new Date().toISOString()
      };
      orders.push(newOrder);
      await writeOrdersArray(orders);
      void addWorkspaceNotification({
        type: "order_confirmed",
        title: `Order confirmed · ${newOrder.productName || "Order"}`,
        body: `${newOrder.customerName || "Customer"} · #${newOrder.id.slice(0, 8)}`,
        href: "/orders",
        createdAt: newOrder.createdAt
      }).catch((err) =>
        console.error("addWorkspaceNotification order:", err?.message || err)
      );

      if (!replyText.includes(newOrder.id)) {
        const orderLine = await llmOrderReferenceFollowUp(newOrder.id, {
          userMessage: userContent,
          language: state.language,
          storeConfig
        });
        if (orderLine) {
          await sendBotReply(whatsapp, conversationId, conversationName, orderLine);
        }
      }

      const langKeep =
        state.language && state.language !== "auto" ? state.language : "auto";
      conversationFlowState.set(conversationId, {
        ...createInitialConversationState(),
        language: langKeep
      });
    }
  }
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
  const colorBits = Array.isArray(d.colors)
    ? d.colors.map((c) => String(c || "").trim()).filter(Boolean)
    : [];
  const colorText =
    colorBits.length > 0
      ? colorBits.join(", ")
      : d.color
        ? String(d.color).trim()
        : "";
  const detailParts = [
    d.brand ? `Brand: ${d.brand}` : "",
    d.category ? `Category: ${d.category}` : "",
    d.gender ? `Gender: ${d.gender}` : "",
    d.material ? `Material: ${d.material}` : "",
    colorText ? `Color${colorBits.length > 1 ? "s" : ""}: ${colorText}` : "",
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
  uploadImages.array("images", MAX_ITEM_IMAGES),
  async (req, res) => {
    try {
      const productName = (req.body.productName || "").toString().trim();
      const description = (req.body.description || "").toString().trim();
      const price = (req.body.price || "").toString().trim();
      const salePrice = (req.body.salePrice || "").toString().trim();
      const productLink = normalizeProductLink(req.body.productLink);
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
      if (files.length > MAX_ITEM_IMAGES) {
        res.status(400).json({
          error: `Maximum ${MAX_ITEM_IMAGES} images allowed per item`
        });
        return;
      }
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
        images: images.slice(0, MAX_ITEM_IMAGES),
        source: { type: "manual" },
        createdAt: new Date().toISOString()
      };
      if (productLink) item.productLink = productLink;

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
  uploadImages.array("images", MAX_ITEM_IMAGES),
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
      const productLinkRaw = (req.body.productLink || "").toString().trim();
      const productLink = normalizeProductLink(req.body.productLink);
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
      const allowedFilenames = new Set(
        existingImages.map((i) => (i?.filename || "").toString())
      );

      const keepRaw = req.body.keepImagesJson;
      let baseImages;
      if (typeof keepRaw === "string" && keepRaw.trim() !== "") {
        const keepParsed = parseMaybeJson(keepRaw);
        baseImages = [];
        if (Array.isArray(keepParsed)) {
          for (const entry of keepParsed) {
            const fn = (entry?.filename || "").toString().trim();
            if (!fn || !allowedFilenames.has(fn)) continue;
            const full = existingImages.find((i) => i.filename === fn);
            if (full) baseImages.push(full);
          }
        }
      } else if (files.length > 0) {
        baseImages = [];
      } else {
        baseImages = existingImages;
      }

      const newUploads = files.map((f) => ({
        filename: f.filename,
        path: `images/${f.filename}`,
        originalName: f.originalname
      }));

      const merged = [...baseImages, ...newUploads];
      if (merged.length > MAX_ITEM_IMAGES) {
        res.status(400).json({
          error: `Maximum ${MAX_ITEM_IMAGES} images allowed per item`
        });
        return;
      }

      const updated = {
        ...items[idx],
        productName,
        description,
        prices: { price: price || "", salePrice: salePrice || "" },
        details,
        sizes: cleanedSizes,
        images: merged,
        source: { type: "manual" },
        updatedAt: new Date().toISOString()
      };
      if (productLink) {
        updated.productLink = productLink;
      } else if (productLinkRaw === "") {
        delete updated.productLink;
      }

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
    const productLink =
      normalizeProductLink(draft.productLink ?? "") ||
      normalizeProductLink(draft.sourceUrl || "");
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
    const imageUrls = dedupeStrings(
      imagesInput.map((i) => i?.url || i).filter(Boolean)
    ).slice(0, MAX_ITEM_IMAGES);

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
    if (productLink) item.productLink = productLink;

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
      await handleIncomingMessage(whatsapp, msg.from, who || msg.from, body);
      } catch (err) {
      console.error("Conversation engine failed:", err?.message || err);
      try {
        const store = await readStoreSettings().catch(() => ({}));
        const storeConfig = buildStoreConfig(store);
        const fallbackMsg = await withTimeout(
          llmRecoverFromConversationFailure(body, storeConfig, ""),
          12000
        );
        if (fallbackMsg) {
          await sendBotReply(whatsapp, msg.from, who || msg.from, fallbackMsg);
        }
      } catch (replyErr) {
        console.error("Failed to send LLM fallback reply:", replyErr?.message || replyErr);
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
      // During WhatsApp Web navigation/reloads Puppeteer can temporarily detach frames.
      // These are transient and should not spam logs every 25s.
      if (msg.includes("detached Frame")) return;
      console.error("Failed to set WhatsApp presence available:", msg);
    }
  };

  const start = () => {
    // Avoid multiple intervals if `ready` fires more than once.
    if (timer) return;
    setAvailable();
    timer = setInterval(setAvailable, 25 * 1000);
  };

  const stop = () => {
    if (!timer) return;
    clearInterval(timer);
    timer = null;
  };

  // Only start the keep-alive loop after the client is ready (frames should exist).
  whatsapp.on("ready", start);
  whatsapp.on("disconnected", stop);

  // If the client was already `ready` before we attached handlers, start immediately.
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

  // Hourly refresh of the WhatsApp connection (without restarting PM2/backend).
  // Note: this will briefly reconnect WhatsApp, but it won't stop the server process.
  const refreshMinutes = Number(process.env.WHATSAPP_REFRESH_MINUTES) || 60;
  const refreshMs = refreshMinutes * 60 * 1000;
  let refreshing = false;

  async function refreshWhatsAppConnection() {
    if (refreshing) return;
    refreshing = true;
    try {
      console.log(`[WhatsApp] Hourly connection refresh (${refreshMinutes} min).`);

      // Stop keep-alive timer on the old client to prevent spurious calls.
      whatsappPresenceKeepAlive?.stop();
      whatsappPresenceKeepAlive = null;

      if (whatsappClientRef) {
        try {
          await whatsappClientRef.destroy();
        } catch (err) {
          // destroy can throw during navigation/reload; it's safe to ignore.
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
