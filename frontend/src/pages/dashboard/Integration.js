import { useEffect, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { API_BASE } from "../../config/api";

export default function Integration() {
  const [waModalOpen, setWaModalOpen] = useState(false);
  const [waLoading, setWaLoading] = useState(false);
  const [waLinked, setWaLinked] = useState(false);
  const [waAccount, setWaAccount] = useState(null);
  const [waQr, setWaQr] = useState(null);
  const [waError, setWaError] = useState("");

  useEffect(() => {
    let cancelled = false;

    const loadStatus = async () => {
      try {
        const statusRes = await fetch(`${API_BASE}/api/whatsapp/status`);
        const status = await statusRes.json();

        if (cancelled) return;
        setWaLinked(!!status.linked);
        setWaAccount(status.account || null);
      } catch {
        // ignore background status errors (UI will remain unchanged)
      }
    };

    loadStatus();
    const interval = setInterval(loadStatus, 5000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  useEffect(() => {
    if (!waModalOpen) return;

    let cancelled = false;

    const load = async (showLoading) => {
      if (showLoading) {
        setWaLoading(true);
        setWaError("");
      }
      try {
        const statusRes = await fetch(`${API_BASE}/api/whatsapp/status`);
        const status = await statusRes.json();

        if (cancelled) return;

        setWaError("");
        setWaLinked(!!status.linked);
        setWaAccount(status.account || null);

        if (!status.linked) {
          const qrRes = await fetch(`${API_BASE}/api/whatsapp/qr`);
          const qrData = await qrRes.json();
          if (!cancelled) setWaQr(qrData.qr || null);
        } else if (!cancelled) {
          setWaQr(null);
        }
      } catch (err) {
        if (cancelled) return;
        if (showLoading) {
          setWaError(err?.message || "Failed to load WhatsApp status.");
        }
      } finally {
        if (!cancelled && showLoading) setWaLoading(false);
      }
    };

    load(true);
    const interval = setInterval(() => {
      load(false);
    }, 3000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [waModalOpen]);

  return (
    <>
      <div className="space-y-6">
        <div className="ds-card p-6 md:p-8">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
            Integration
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-500 md:text-base">
            Connect the channels your customers use — starting with WhatsApp Web.
          </p>
        </div>

        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
        <section className="ds-card border-emerald-100 bg-gradient-to-br from-emerald-50/90 to-teal-50/40 p-6 ring-1 ring-emerald-100/80">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-tight text-zinc-900">
              WhatsApp integration
            </h2>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l2-4.7A8.38 8.38 0 0 1 4 12a8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9 8.5 8.5 0 0 1 7.6 4.7 8.38 8.38 0 0 1 .9 3.3z" />
                <path d="M16.5 16.5c-2.2 1.4-5.3-.5-6.5-2.7S8.5 8.7 10.7 7.3" />
                <path d="M15 10h.01" />
              </svg>
            </div>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-zinc-500">
            Link your WhatsApp Web session (QR code) and start receiving
            messages.
          </p>
          {waLinked && waAccount?.number ? (
            <div className="mt-2 text-xs font-medium text-emerald-800">
              Connected: {waAccount.number}
            </div>
          ) : null}
          <div className="mt-4 flex items-center gap-3">
            <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              {waLinked ? "Linked" : "Ready"}
            </span>
            <button
              type="button"
              className="rounded-md border border-emerald-200 bg-white px-3 py-2 text-xs font-medium text-emerald-700 transition-colors hover:bg-emerald-100"
              onClick={() => setWaModalOpen(true)}
            >
              Connect
            </button>
          </div>
        </section>

        <section className="rounded-xl border border-sky-200 bg-sky-50 p-6 shadow-sm">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-tight text-zinc-900">
              Web integration
            </h2>
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-100 text-sky-700">
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <path d="M2 12h20" />
                <path d="M12 2a15.3 15.3 0 0 1 0 20" />
              </svg>
            </div>
          </div>
          <p className="mt-1 text-sm leading-relaxed text-zinc-500">
            Embed a chat widget or connect via API to send/receive messages
            from your website.
          </p>
          <div className="mt-4 flex items-center gap-3">
            <span className="inline-flex rounded-full bg-sky-50 px-3 py-1 text-xs font-semibold text-sky-700">
              Coming soon
            </span>
            <button
              type="button"
              className="cursor-not-allowed rounded-md border border-sky-200 bg-white px-3 py-2 text-xs font-medium text-sky-400"
              disabled
            >
              Configure
            </button>
          </div>
        </section>
      </div>
    </div>

      {waModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex h-[100vh] min-h-[100vh] w-full items-center justify-center bg-black/40 px-4 pb-4 pt-0"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-card">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-zinc-900">
                  WhatsApp connection
                </div>
                <div className="truncate text-xs text-zinc-500">
                  {waLinked ? "Connected" : "Scan QR with WhatsApp"}
                </div>
              </div>
              <button
                type="button"
                className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                onClick={() => setWaModalOpen(false)}
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div className="p-5">
              {waLoading ? (
                <div className="text-sm text-zinc-600">Loading…</div>
              ) : waError ? (
                <div className="text-sm text-red-600">{waError}</div>
              ) : waLinked ? (
                <div className="space-y-4">
                  <div className="flex items-center gap-2">
                    <span className="inline-flex rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                      Connected
                    </span>
                  </div>

                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
                    <div className="text-xs font-medium text-zinc-500">
                      Account
                    </div>
                    <div className="mt-1 text-lg font-semibold text-zinc-900">
                      {waAccount?.name || waAccount?.number || "WhatsApp"}
                    </div>
                    <div className="mt-1 text-sm text-zinc-600">
                      Number: {waAccount?.number || "—"}
                    </div>
                  </div>
                </div>
              ) : waQr ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
                    <div className="text-xs font-medium text-zinc-500">
                      Scan this QR
                    </div>
                    <div className="mt-1 text-sm text-zinc-700">
                      WhatsApp → Settings → Linked devices → Link a device
                    </div>
                  </div>

                  <div className="flex justify-center">
                    <QRCodeCanvas value={waQr} size={240} />
                  </div>
                </div>
              ) : (
                <div className="text-sm text-zinc-600">
                  QR code is not available yet. Please check the backend
                  terminal output.
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
