const fs = require("fs");
const path = require("path");
const { Client, LocalAuth } = require("whatsapp-web.js");
const qrcode = require("qrcode-terminal");

// In-memory WhatsApp auth state for the UI.
// Note: this is per-process; restarting the backend resets the "latest QR" value.
let latestQr = null;
let linked = false;
let account = null;

function resolveChromeExecutable() {
  const fromEnv = process.env.PUPPETEER_EXECUTABLE_PATH;
  if (fromEnv && fs.existsSync(fromEnv)) return fromEnv;

  if (process.platform !== "win32") return undefined;

  const candidates = [
    path.join(
      process.env.PROGRAMFILES || "C:\\Program Files",
      "Google",
      "Chrome",
      "Application",
      "chrome.exe"
    ),
    path.join(
      process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)",
      "Google",
      "Chrome",
      "Application",
      "chrome.exe"
    ),
    process.env.LOCALAPPDATA
      ? path.join(
          process.env.LOCALAPPDATA,
          "Google",
          "Chrome",
          "Application",
          "chrome.exe"
        )
      : null
  ].filter(Boolean);

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

/**
 * Starts the WhatsApp Web client. Prints a QR code in the terminal until
 * you link the device (WhatsApp mobile app → Settings → Linked devices).
 * Session is stored under `.wwebjs_auth` so you usually scan only once.
 *
 * Requires Google Chrome (or Chromium) unless Puppeteer downloaded a browser.
 * Override path with PUPPETEER_EXECUTABLE_PATH if needed.
 *
 * @returns {import("whatsapp-web.js").Client}
 */
function startWhatsAppClient() {
  const executablePath = resolveChromeExecutable();

  const client = new Client({
    authStrategy: new LocalAuth({ clientId: "wp-chatbot-sales-gemini" }),
    puppeteer: {
      headless: true,
      executablePath: executablePath || undefined,
      args: [
        "--no-sandbox",
        "--disable-setuid-sandbox",
        "--disable-dev-shm-usage"
      ]
    }
  });

  client.on("qr", (qr) => {
    latestQr = qr;
    linked = false;
    account = null;
    console.log("\n=== WhatsApp — scan with mobile (Linked devices) ===\n");
    qrcode.generate(qr, { small: true });
    console.log("\n====================================================\n");
  });

  client.on("authenticated", () => {
    console.log("WhatsApp: authenticated (session saved).");
  });

  client.on("ready", () => {
    linked = true;
    latestQr = null;

    // Best-effort account info for UI.
    // In whatsapp-web.js, `client.info` is usually an object (not a function).
    try {
      const info = client.info || null;
      const serialized =
        info?.wid?._serialized || info?.wid?.id || info?.wid || "";
      const derivedNumber =
        info?.wid?.user ||
        (typeof serialized === "string" && serialized.includes("@")
          ? serialized.split("@")[0]
          : null);

      account = {
        number: derivedNumber || null,
        name: info?.pushname || info?.name || null,
        wid: info?.wid || null
      };
    } catch {
      account = null;
    }

    console.log("WhatsApp: client is ready.");
  });

  client.on("auth_failure", (msg) => {
    console.error("WhatsApp: auth failure", msg);
    linked = false;
    latestQr = null;
    account = null;
  });

  client.on("disconnected", (reason) => {
    console.warn("WhatsApp: disconnected", reason);
    linked = false;
    latestQr = null;
    account = null;
  });

  client.initialize().catch((err) => {
    console.error("WhatsApp: failed to start client", err.message);
  });

  return client;
}

function getWhatsAppState() {
  return {
    linked,
    qr: latestQr,
    account
  };
}

module.exports = { startWhatsAppClient, getWhatsAppState };
