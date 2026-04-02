import { useEffect, useMemo, useRef, useState } from "react";
import { API_BASE } from "../../config/api";

function formatTime(iso) {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleString();
}

function getContactNumber(conversationId) {
  if (!conversationId) return "";
  const raw = conversationId.includes("@")
    ? conversationId.split("@")[0]
    : conversationId;
  const digits = (raw || "").replace(/\D/g, "");
  if (digits.length >= 7 && digits.length <= 15) return `+${digits}`;
  return "Unknown number";
}

export default function Chats() {
  const [chats, setChats] = useState([]);
  const [activeId, setActiveId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [aiEnabled, setAiEnabled] = useState(true);
  const [manualText, setManualText] = useState("");
  const [sending, setSending] = useState(false);
  const messagesContainerRef = useRef(null);

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        setError("");
        const [chatsRes, aiRes] = await Promise.all([
          fetch(`${API_BASE}/api/chats`),
          fetch(`${API_BASE}/api/chats/auto-reply`)
        ]);
        const [data, aiData] = await Promise.all([chatsRes.json(), aiRes.json()]);
        if (cancelled) return;
        if (!chatsRes.ok) {
          throw new Error(data?.error || "Failed to load chats");
        }
        if (aiRes.ok && typeof aiData?.enabled === "boolean") {
          setAiEnabled(aiData.enabled);
        }
        const incoming = Array.isArray(data?.chats) ? data.chats : [];
        setChats(incoming);
        if (!activeId && incoming.length) {
          setActiveId(incoming[0].id);
        } else if (activeId && !incoming.some((c) => c.id === activeId)) {
          setActiveId(incoming[0]?.id || "");
        }
      } catch (err) {
        if (!cancelled) setError(err?.message || "Failed to load chats");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    load();
    const timer = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeId]);

  const activeChat = useMemo(
    () => chats.find((chat) => chat.id === activeId) || chats[0] || null,
    [activeId, chats]
  );

  useEffect(() => {
    const el = messagesContainerRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
  }, [activeId, chats]);

  const toggleAiReplies = async (enabled) => {
    try {
      setError("");
      const res = await fetch(`${API_BASE}/api/chats/auto-reply`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabled })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to update AI mode");
      setAiEnabled(Boolean(data?.enabled));
    } catch (err) {
      setError(err?.message || "Failed to update AI mode");
    }
  };

  const sendManualMessage = async () => {
    const text = manualText.trim();
    if (!activeChat?.id || !text) return;
    try {
      setSending(true);
      setError("");
      const res = await fetch(`${API_BASE}/api/chats/send`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chatId: activeChat.id, text })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to send message");
      setManualText("");
    } catch (err) {
      setError(err?.message || "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex min-h-[380px] max-h-[calc(100dvh-7.5rem)] flex-col space-y-6 overflow-hidden md:max-h-[calc(100dvh-9.5rem)]">
      <div className="shrink-0">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-600">
          Workspace / Chats
        </div>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#1B254B]">Chats</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">
          Conversations mirror WhatsApp — pick a thread to review messages, media, and reply history.
        </p>

        {loading ? (
          <div className="mt-4 text-sm font-medium text-slate-500">Loading chats…</div>
        ) : null}
        {error ? (
          <div className="mt-4 rounded-xl border border-rose-100 bg-rose-50/80 px-4 py-3 text-sm text-rose-700">
            {error}
          </div>
        ) : null}
      </div>

      {!loading && !error ? (
        <div className="flex min-h-0 w-full flex-1 flex-col gap-5 overflow-hidden lg:flex-row">
          <aside className="flex h-auto max-h-[40vh] w-full shrink-0 flex-col lg:h-full lg:max-h-none lg:w-72">
            <div className="ds-card flex h-full min-h-0 flex-col overflow-hidden p-0 shadow-soft">
              <div className="shrink-0 border-b border-slate-100 px-5 py-4 md:px-6">
                <div className="text-sm font-bold text-[#1B254B]">Threads</div>
                <div className="text-xs text-slate-500">Inbox · {chats.length} conversation(s)</div>
              </div>
              <div className="min-h-0 flex-1 space-y-2 overflow-y-auto overscroll-contain p-3 [scrollbar-width:thin] md:p-4">
                {chats.length ? (
                  chats.map((chat) => {
                    const name = chat.name || chat.id || "Chat";
                    const initial = (String(name)[0] || "?").toUpperCase();
                    const active = (activeChat?.id || "") === chat.id;
                    return (
                      <button
                        key={chat.id}
                        type="button"
                        onClick={() => setActiveId(chat.id)}
                        className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left transition-all ${
                          active
                            ? "border-indigo-200 bg-gradient-to-r from-indigo-50 to-violet-50/80 shadow-sm ring-1 ring-indigo-100/70"
                            : "border-slate-100 bg-slate-50/50 hover:border-violet-100 hover:bg-white hover:shadow-sm"
                        }`}
                      >
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold shadow-sm ${
                            active
                              ? "bg-gradient-to-br from-violet-400 to-indigo-500 text-white"
                              : "bg-gradient-to-br from-indigo-100 to-violet-100 text-indigo-800"
                          }`}
                        >
                          {initial}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                active ? "bg-emerald-500" : "bg-slate-300"
                              }`}
                            />
                            <div className="truncate text-sm font-semibold text-[#1B254B]">{name}</div>
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-slate-500">
                            {getContactNumber(chat.id)} · {formatTime(chat.lastMessageAt)}
                          </div>
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
                    No conversations yet.
                  </div>
                )}
              </div>
            </div>
          </aside>

          <section className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            {activeChat ? (
              <div className="ds-card flex min-h-0 flex-1 flex-col overflow-hidden p-0 shadow-soft">
                <div className="flex shrink-0 flex-col gap-3 border-b border-slate-100 bg-slate-50/90 px-5 py-4 md:flex-row md:items-center md:justify-between md:px-6">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-400 to-indigo-500 text-sm font-bold text-white shadow-sm">
                      {(String(activeChat.name || activeChat.id || "?")[0] || "?").toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="truncate text-base font-bold text-[#1B254B]">
                        {activeChat.name || activeChat.id}
                      </div>
                      <div className="truncate text-xs font-medium text-slate-500">
                        {getContactNumber(activeChat.id)}
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 rounded-xl border border-slate-100 bg-white px-3 py-2 text-[11px] text-slate-500 shadow-sm md:text-xs">
                    <span className="font-semibold text-slate-400">Last message</span>
                    <span className="mt-0.5 block font-medium text-slate-600">
                      {formatTime(activeChat.lastMessageAt)}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 flex-col gap-2 border-b border-slate-100 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="text-xs font-medium text-slate-600">
                    {aiEnabled ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-emerald-500" />
                        AI auto-reply is on
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="h-2 w-2 rounded-full bg-amber-400" />
                        Manual mode — you can send messages below
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {aiEnabled ? (
                      <button
                        type="button"
                        className="ds-btn-secondary py-2 pl-3 pr-3 text-xs font-semibold"
                        onClick={() => toggleAiReplies(false)}
                      >
                        Stop AI replies
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="ds-btn-primary py-2 pl-3 pr-3 text-xs font-semibold"
                        onClick={() => toggleAiReplies(true)}
                      >
                        Enable AI replies
                      </button>
                    )}
                  </div>
                </div>

                <div
                  ref={messagesContainerRef}
                  className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[#f4f6fb]/90 p-4 [scrollbar-width:thin] md:p-5"
                >
                  {(activeChat.messages || []).length ? (
                    activeChat.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex ${msg.fromMe ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[min(82%,420px)] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                            msg.fromMe
                              ? "rounded-tr-md border border-indigo-200/90 bg-gradient-to-br from-indigo-50 to-violet-50/80 text-[#1B254B] shadow-soft"
                              : "rounded-tl-md border border-slate-200/80 bg-white text-[#1B254B] shadow-soft"
                          }`}
                        >
                          {msg.mediaPath ? (
                            <div className="space-y-2">
                              <img
                                src={`${API_BASE}/api/items/${msg.mediaPath}`}
                                alt="chat media"
                                className="max-h-56 w-full rounded-xl object-cover ring-1 ring-slate-200/60"
                              />
                              {msg.body && msg.body !== "[image]" ? (
                                <div className="text-slate-700">{msg.body}</div>
                              ) : null}
                            </div>
                          ) : (
                            <div className="text-[#1B254B]">
                              {msg.body || `[${msg.type || "chat"}]`}
                            </div>
                          )}
                          <div className="mt-1.5 text-right text-[10px] font-medium text-slate-400">
                            {formatTime(msg.timestamp)}
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="rounded-xl border border-dashed border-slate-200 bg-white py-16 text-center text-sm text-slate-500 shadow-sm">
                      No messages in this conversation yet.
                    </div>
                  )}
                </div>

                {!aiEnabled ? (
                  <div className="shrink-0 border-t border-slate-100 bg-white p-3 md:p-4">
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={manualText}
                        onChange={(e) => setManualText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") sendManualMessage();
                        }}
                        placeholder="Type a message to send manually…"
                        className="ds-input rounded-xl py-2.5"
                      />
                      <button
                        type="button"
                        onClick={sendManualMessage}
                        disabled={sending || !manualText.trim()}
                        className="ds-btn-primary shrink-0 px-6 disabled:pointer-events-none disabled:opacity-50"
                      >
                        {sending ? "Sending…" : "Send"}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : (
              <div className="ds-card flex min-h-[200px] flex-1 items-center justify-center border-dashed text-sm text-slate-500 shadow-soft">
                Select a conversation
              </div>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
