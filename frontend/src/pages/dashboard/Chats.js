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
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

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
    <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-semibold tracking-tight text-zinc-900 md:text-2xl">
        Chats
      </h1>
      <p className="mt-1 text-sm leading-relaxed text-zinc-500 md:text-base">
        All chat conversations are shown as tabs.
      </p>

      {loading ? <div className="mt-4 text-sm text-zinc-500">Loading chats...</div> : null}
      {error ? <div className="mt-4 text-sm text-red-600">{error}</div> : null}

      {!loading && !error ? (
        <div className="mt-5 flex h-[72vh] w-full gap-4">
          <aside className="w-72 shrink-0">
            <div className="h-full space-y-2 overflow-y-auto rounded-2xl border border-zinc-200 bg-zinc-50/70 p-2.5">
              {chats.length ? (
                chats.map((chat) => (
                  <button
                    key={chat.id}
                    type="button"
                    onClick={() => setActiveId(chat.id)}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left text-sm transition-all ${
                      (activeChat?.id || "") === chat.id
                        ? "border-zinc-300 bg-white text-zinc-900 shadow-sm"
                        : "border-transparent bg-transparent text-zinc-700 hover:border-zinc-200 hover:bg-white/80"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      <div className="truncate font-medium">{chat.name || chat.id}</div>
                    </div>
                    <div
                      className={`mt-1 truncate text-[11px] ${
                        (activeChat?.id || "") === chat.id ? "text-zinc-600" : "text-zinc-500"
                      }`}
                    >
                      {getContactNumber(chat.id)} - {formatTime(chat.lastMessageAt)}
                    </div>
                  </button>
                ))
              ) : (
                <div className="rounded-md border border-dashed border-zinc-300 px-4 py-2 text-sm text-zinc-500">
                  No conversations yet.
                </div>
              )}
            </div>
          </aside>

          <section className="min-w-0 flex-1">
            {activeChat ? (
              <div className="flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-white">
                <div className="flex items-center justify-between border-b border-zinc-200 bg-zinc-50/70 px-4 py-3">
                  <div>
                    <div className="text-sm font-semibold text-zinc-900">
                      {activeChat.name || activeChat.id}
                    </div>
                    <div className="text-xs text-zinc-500">{getContactNumber(activeChat.id)}</div>
                  </div>
                  <div className="text-xs text-zinc-500">
                    Last message: {formatTime(activeChat.lastMessageAt)}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 border-b border-zinc-200 bg-white px-4 py-2.5">
                  <div className="text-xs font-medium text-zinc-600">
                    {aiEnabled ? "AI auto reply is ON" : "AI auto reply is OFF (manual mode)"}
                  </div>
                  {aiEnabled ? (
                    <button
                      type="button"
                      className="rounded-md border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                      onClick={() => toggleAiReplies(false)}
                    >
                      Stop AI Replies
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                      onClick={() => toggleAiReplies(true)}
                    >
                      Enable AI Replies
                    </button>
                  )}
                </div>

                <div
                  ref={messagesContainerRef}
                  className="h-full min-h-0 space-y-2 overflow-y-auto bg-[#efeae2] p-4"
                >
                  {(activeChat.messages || []).length ? (
                    activeChat.messages.map((msg) => (
                      <div
                        key={msg.id}
                        className={`flex ${msg.fromMe ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[82%] rounded-lg px-3 py-2 text-sm leading-relaxed shadow-[0_1px_0_rgba(0,0,0,0.08)] ${
                            msg.fromMe
                              ? "rounded-tr-sm bg-[#d9fdd3] text-[#111b21]"
                              : "rounded-tl-sm border border-[#e9edef] bg-white text-[#111b21]"
                          }`}
                        >
                          {msg.mediaPath ? (
                            <div className="space-y-2">
                              <img
                                src={`${API_BASE}/api/items/${msg.mediaPath}`}
                                alt="chat media"
                                className="max-h-56 w-full rounded-md object-cover"
                              />
                              {msg.body && msg.body !== "[image]" ? (
                                <div className="text-xs">{msg.body}</div>
                              ) : null}
                            </div>
                          ) : (
                            <div>{msg.body || `[${msg.type || "chat"}]`}</div>
                          )}
                          <div
                            className={`mt-1 text-right text-[11px] ${
                              msg.fromMe ? "text-[#667781]" : "text-[#667781]"
                            }`}
                          >
                            {formatTime(msg.timestamp)}
                          </div>
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="text-sm text-zinc-500">
                      No messages in this conversation yet.
                    </div>
                  )}
                </div>

                {!aiEnabled ? (
                  <div className="border-t border-zinc-200 bg-white p-3">
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={manualText}
                        onChange={(e) => setManualText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") sendManualMessage();
                        }}
                        placeholder="Type message to send manually..."
                        className="w-full rounded-md border border-zinc-300 px-3 py-2 text-sm outline-none focus:border-zinc-400"
                      />
                      <button
                        type="button"
                        onClick={sendManualMessage}
                        disabled={sending || !manualText.trim()}
                        className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
                      >
                        {sending ? "Sending..." : "Send"}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        </div>
      ) : null}
    </div>
  );
}
