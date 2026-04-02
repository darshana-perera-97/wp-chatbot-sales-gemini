import { useEffect, useMemo, useState } from "react";
import { NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
import { setAuthenticated } from "./Login";
import { API_BASE } from "../config/api";

const NAV = [
  { to: "/analytics", label: "Analytics", icon: "chart" },
  { to: "/chats", label: "Chats", icon: "chat" },
  { to: "/orders", label: "Orders", icon: "box" },
  { to: "/items", label: "Items", icon: "box" },
  { to: "/integration", label: "Integration", icon: "plug" },
  { to: "/settings", label: "Settings", icon: "gear" }
];

const PATH_LABELS = {
  "/analytics": "Analytics",
  "/chats": "Chats",
  "/orders": "Orders",
  "/items": "Items",
  "/integration": "Integration",
  "/settings": "Settings"
};

function formatNotifTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diff = Date.now() - d.getTime();
  const sec = Math.floor(diff / 1000);
  if (sec < 45) return "Just now";
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const day = Math.floor(hr / 24);
  if (day < 7) return `${day}d ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function notifTypeStyle(type) {
  if (type === "order_confirmed") {
    return "bg-emerald-50 text-emerald-700 ring-emerald-100";
  }
  if (type === "chat_message") {
    return "bg-violet-50 text-violet-700 ring-violet-100";
  }
  return "bg-slate-100 text-slate-600 ring-slate-200/80";
}

function navLinkClass(isActive) {
  const base =
    "group flex items-center gap-3 rounded-xl border-l-[3px] py-3 pl-4 pr-3 text-sm font-medium transition-all duration-200";

  if (isActive) {
    return `${base} border-indigo-600 bg-gradient-to-r from-indigo-50 to-violet-50/80 text-indigo-900 shadow-sm`;
  }

  return `${base} border-transparent text-slate-600 hover:bg-white/70 hover:text-slate-900`;
}

function Icon({ name, className = "" }) {
  const common = {
    className: `h-5 w-5 shrink-0 ${className}`,
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round",
    strokeLinejoin: "round"
  };

  switch (name) {
    case "chart":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M3 3v18h18" />
          <path d="M7 14l3-3 3 2 4-6" />
        </svg>
      );
    case "chat":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
        </svg>
      );
    case "box":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
          <path d="M3.3 7 12 12l8.7-5" />
          <path d="M12 22V12" />
        </svg>
      );
    case "plug":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M9 7V3h6v4" />
          <path d="M8 7h8v6a4 4 0 0 1-8 0z" />
          <path d="M12 17v4" />
        </svg>
      );
    case "gear":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v8" />
          <path d="M8 12h8" />
        </svg>
      );
    default:
      return null;
  }
}

export default function Home() {
  const navigate = useNavigate();
  const location = useLocation();
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [waLinked, setWaLinked] = useState(false);

  const pageTitle = useMemo(() => {
    const p = location.pathname.replace(/\/$/, "") || "/analytics";
    return PATH_LABELS[p] || "Dashboard";
  }, [location.pathname]);

  const handleSignOut = () => {
    setAuthenticated(false);
    navigate("/login", { replace: true });
  };

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const statusRes = await fetch(`${API_BASE}/api/whatsapp/status`);
        const status = await statusRes.json();
        if (cancelled) return;
        setWaLinked(!!status.linked);
      } catch {
        if (cancelled) return;
        setWaLinked(false);
      }
    };

    load();
    const interval = setInterval(load, 5000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, []);

  const loadNotifications = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/notifications`);
      const data = await res.json();
      if (res.ok && Array.isArray(data?.notifications)) {
        setNotifications(data.notifications);
      }
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    loadNotifications();
    const interval = setInterval(loadNotifications, 15000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (notifOpen) loadNotifications();
  }, [notifOpen]);

  const dismissNotification = async (id) => {
    try {
      await fetch(`${API_BASE}/api/notifications/dismiss`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id })
      });
      setNotifications((prev) => prev.filter((n) => n.id !== id));
    } catch {
      /* ignore */
    }
  };

  const clearAllNotifications = async () => {
    try {
      await fetch(`${API_BASE}/api/notifications/clear`, { method: "POST" });
      setNotifications([]);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="flex min-h-screen flex-col md:h-screen md:flex-row md:overflow-hidden">
      <aside
        className="flex w-full shrink-0 flex-col border-b border-slate-200/80 bg-white/95 shadow-soft backdrop-blur-md md:h-screen md:w-72 md:border-b-0 md:border-r md:shadow-none"
        aria-label="Main navigation"
      >
        <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto overscroll-contain px-4 pb-4 pt-6 [scrollbar-width:thin] md:px-5 md:pt-8">
          <div className="flex items-center gap-3 px-1">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-premium shadow-md shadow-indigo-500/30">
              <Icon name="chat" className="text-white" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Sales Suite
              </div>
              <div className="text-lg font-bold tracking-tight text-[#1B254B]">
                Sales Chat
              </div>
            </div>
          </div>

          <div className="ds-card-inner mx-0 border-indigo-100 bg-gradient-to-br from-indigo-50/90 to-violet-50/50 p-4 shadow-none">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-600/80">
              WhatsApp
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2">
              <span className="text-sm font-semibold text-[#1B254B]">
                {waLinked ? "Live" : "Offline"}
              </span>
              <span
                className={`h-2 w-2 rounded-full ${waLinked ? "bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]" : "bg-slate-300"}`}
              />
            </div>
            <div className="mt-2 text-xs leading-snug text-slate-600">
              {waLinked ? "Sessions routing to your inbox." : "Connect under Integration."}
            </div>
          </div>

          <nav className="flex flex-row flex-nowrap gap-2 overflow-x-auto pb-1 [scrollbar-width:none] md:flex-col md:flex-nowrap md:overflow-visible md:pb-0 md:gap-1 [&::-webkit-scrollbar]:hidden">
            {NAV.map(({ to, label, icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `${navLinkClass(isActive)} max-md:shrink-0 max-md:whitespace-nowrap`
                }
              >
                <Icon name={icon} />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="shrink-0 border-t border-slate-200/80 bg-white/90 p-4 backdrop-blur-sm md:p-5">
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-slate-50/90 px-3 py-2.5 ring-1 ring-slate-100">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-slate-200 to-slate-300 text-xs font-bold text-slate-700">
              A
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-semibold text-slate-900">
                Admin
              </div>
              <div className="truncate text-xs text-slate-500">Store operator</div>
            </div>
          </div>
          <button
            className="ds-btn-secondary w-full border-slate-200/90 py-2 text-xs"
            type="button"
            onClick={handleSignOut}
          >
            Sign out
          </button>
        </div>
      </aside>

      <main className="flex min-h-0 min-w-0 flex-1 flex-col md:overflow-hidden">
        <header className="sticky top-0 z-30 shrink-0 border-b border-slate-200/80 bg-white/90 px-4 py-3 shadow-[0_1px_0_rgba(15,23,42,0.06)] backdrop-blur-md md:px-8 lg:px-10">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Dashboard
                <span className="mx-1.5 font-normal text-slate-300">/</span>
                <span className="font-medium text-slate-600">{pageTitle}</span>
              </div>
              <h1 className="mt-1 text-xl font-bold tracking-tight text-[#1B254B] md:text-2xl">
                {pageTitle}
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <label className="relative hidden min-w-[200px] md:block lg:min-w-[240px]">
                <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">
                  <svg
                    className="h-4 w-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="11" cy="11" r="8" />
                    <path d="M21 21l-4.3-4.3" />
                  </svg>
                </span>
                <input
                  type="search"
                  placeholder="Search…"
                  className="ds-input rounded-xl py-2 pl-9 pr-3 text-sm"
                  readOnly
                  aria-label="Search (coming soon)"
                />
              </label>

              <button
                type="button"
                className="ds-btn-secondary flex items-center gap-2 py-2 pl-3 pr-3 text-xs"
                aria-label="WhatsApp connection status"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4 text-emerald-600"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l2-4.7A8.38 8.38 0 0 1 4 12a8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9 8.5 8.5 0 0 1 7.6 4.7 8.38 8.38 0 0 1 .9 3.3z" />
                  <path d="M16.5 16.5c-2.2 1.4-5.3-.5-6.5-2.7S8.5 8.7 10.7 7.3" />
                </svg>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    waLinked
                      ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/80"
                      : "bg-slate-100 text-slate-600 ring-1 ring-slate-200/80"
                  }`}
                >
                  {waLinked ? "Connected" : "Disconnected"}
                </span>
              </button>

              <button
                type="button"
                className="ds-btn-secondary relative p-2.5"
                aria-label={`Notifications${notifications.length ? ` (${notifications.length})` : ""}`}
                onClick={() => setNotifOpen(true)}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4 text-slate-600"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
                {notifications.length > 0 ? (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-gradient-to-r from-indigo-600 to-violet-600 px-1 text-[9px] font-bold leading-none text-white shadow-sm ring-2 ring-white">
                    {notifications.length > 99 ? "99+" : notifications.length}
                  </span>
                ) : null}
              </button>
            </div>
          </div>
        </header>

        {notifOpen ? (
          <div
            className="fixed inset-0 z-50 flex items-start justify-end bg-slate-900/30 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            onClick={() => setNotifOpen(false)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setNotifOpen(false);
            }}
          >
            <div
              className="mt-16 w-full max-w-md overflow-hidden rounded-2xl border-2 border-slate-200/90 bg-white shadow-card"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-indigo-50/40 to-violet-50/30 px-5 py-4">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#1B254B]">Notifications</div>
                  <div className="text-xs text-slate-500">
                    Live · new chats and confirmed orders
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {notifications.length > 0 ? (
                    <button
                      type="button"
                      className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
                      onClick={() => clearAllNotifications()}
                    >
                      Clear all
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="rounded-xl border border-slate-200 bg-white px-2.5 py-1 text-sm font-medium text-slate-600 hover:bg-slate-50"
                    onClick={() => setNotifOpen(false)}
                    aria-label="Close notifications"
                  >
                    ✕
                  </button>
                </div>
              </div>
              <div className="max-h-[60vh] overflow-auto p-4">
                {notifications.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-200 bg-slate-50/80 py-12 text-center text-sm text-slate-500">
                    You&apos;re all caught up. New customer messages and orders will
                    show up here.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {notifications.map((n) => (
                      <div
                        key={n.id}
                        role={n.href ? "button" : undefined}
                        tabIndex={n.href ? 0 : undefined}
                        className={`rounded-xl border border-slate-100 bg-slate-50/80 p-3.5 text-left transition hover:border-violet-100 hover:bg-white hover:shadow-soft ${
                          n.href ? "cursor-pointer" : ""
                        }`}
                        onClick={() => {
                          if (n.href) {
                            navigate(n.href);
                            setNotifOpen(false);
                          }
                        }}
                        onKeyDown={(e) => {
                          if (!n.href) return;
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            navigate(n.href);
                            setNotifOpen(false);
                          }
                        }}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ring-1 ${notifTypeStyle(n.type)}`}
                              >
                                {n.type === "order_confirmed"
                                  ? "Order"
                                  : n.type === "chat_message"
                                    ? "Chat"
                                    : "Info"}
                              </span>
                              <span className="text-[11px] font-medium text-slate-400">
                                {formatNotifTime(n.createdAt)}
                              </span>
                            </div>
                            <div className="mt-1 truncate text-sm font-semibold text-[#1B254B]">
                              {n.title}
                            </div>
                            {n.body ? (
                              <div className="mt-0.5 line-clamp-3 text-xs leading-snug text-slate-600">
                                {n.body}
                              </div>
                            ) : null}
                            {n.href ? (
                              <div className="mt-2 text-[11px] font-medium text-violet-600">
                                Open →{" "}
                                {n.href === "/chats"
                                  ? "Chats"
                                  : n.href === "/orders"
                                    ? "Orders"
                                    : n.href}
                              </div>
                            ) : null}
                          </div>
                          <button
                            type="button"
                            className="shrink-0 rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-500 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-800"
                            aria-label="Dismiss notification"
                            onClick={(e) => {
                              e.stopPropagation();
                              dismissNotification(n.id);
                            }}
                          >
                            Clear
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : null}

        <div className="flex-1 overflow-auto p-4 md:p-8 lg:p-10">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
