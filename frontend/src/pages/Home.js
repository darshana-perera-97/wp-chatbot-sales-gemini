import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import { setAuthenticated } from "./Login";

const API_BASE = process.env.REACT_APP_API_BASE || "http://localhost:3090";

const NAV = [
  { to: "/analytics", label: "Analytics", icon: "chart" },
  { to: "/chats", label: "Chats", icon: "chat" },
  { to: "/contacts", label: "Contacts", icon: "users" },
  { to: "/items", label: "Items", icon: "box" },
  { to: "/integration", label: "Integration", icon: "plug" },
  { to: "/settings", label: "Settings", icon: "gear" }
];

function navLinkClass(isActive) {
  const base =
    "group flex items-center gap-3 rounded-md border-l-4 px-6 py-3.5 text-base font-medium transition-colors max-md:px-4 max-md:py-2 max-md:text-sm";

  if (isActive) {
    return `${base} border-cyan-500 bg-cyan-50 text-cyan-700`;
  }

  return `${base} border-transparent text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900`;
}

function Icon({ name, className = "" }) {
  const common = {
    className: `h-5 w-5 ${className}`,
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
    case "users":
      return (
        <svg viewBox="0 0 24 24" {...common}>
          <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle cx="8.5" cy="7" r="4" />
          <path d="M20 8v6" />
          <path d="M23 11h-6" />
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
  const [notifOpen, setNotifOpen] = useState(false);
  const [waLinked, setWaLinked] = useState(false);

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
        // If backend isn't reachable, show disconnected.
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

  return (
    <div className="flex min-h-screen flex-col bg-zinc-50 text-zinc-900 md:flex-row">
      <aside
        className="flex w-full shrink-0 flex-col justify-between bg-white py-7 text-zinc-900 shadow-sm ring-1 ring-zinc-200 max-md:flex-row max-md:flex-wrap max-md:items-center max-md:gap-4 max-md:px-6 md:w-[220px] md:flex-col md:px-0 md:py-9 md:shadow-none md:ring-0 md:border-r md:border-zinc-200"
        aria-label="Main navigation"
      >
        <div className="flex flex-1 flex-col gap-5 max-md:flex-row max-md:flex-wrap max-md:items-center md:gap-6">
          <div className="flex items-center gap-2 px-6 text-lg font-semibold tracking-tight text-zinc-900 max-md:px-0 md:px-6">
            <Icon name="chat" className="text-cyan-600" />
            <span>Sales Chat</span>
          </div>
          <nav className="flex flex-row flex-wrap gap-2 max-md:flex-1 md:flex-col md:gap-0.5">
            {NAV.map(({ to, label, icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) => navLinkClass(isActive)}
              >
                <Icon name={icon} />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <button
          className="mx-7 mt-4 shrink-0 self-stretch rounded-md border border-zinc-200 bg-white px-4 py-3.5 text-center text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900 max-md:mx-0 max-md:mt-0 max-md:w-auto md:mx-4"
          type="button"
          onClick={handleSignOut}
        >
          Sign out
        </button>
      </aside>

      <main className="min-w-0 flex-1 overflow-auto">
        <header className="sticky top-0 z-10 border-b border-zinc-200 bg-white/80 px-5 py-3 text-zinc-900 shadow-sm backdrop-blur md:px-8 lg:px-10">
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3">
              <div className="text-base font-semibold opacity-95 md:text-lg">
                Dashboard
              </div>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-zinc-700 transition-colors hover:bg-zinc-100"
                aria-label="WhatsApp connection status"
              >
                <div className="flex items-center gap-2">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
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

                  <span
                    className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                      waLinked
                        ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                        : "border-zinc-200 bg-zinc-100 text-zinc-600"
                    }`}
                  >
                    {waLinked ? "Connected" : "Disconnected"}
                  </span>
                </div>
              </button>

              <button
                type="button"
                className="rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2 text-zinc-700 transition-colors hover:bg-zinc-100"
                aria-label="Notifications"
                onClick={() => setNotifOpen(true)}
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
                  <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </button>

              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-100">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                    <circle cx="12" cy="7" r="4" />
                  </svg>
                </div>
                <div className="hidden text-sm font-medium md:block">
                  Admin
                </div>
              </div>
            </div>
          </div>
        </header>

        {notifOpen ? (
          <div
            className="fixed inset-0 z-50 flex items-start justify-end bg-black/40 p-4"
            role="dialog"
            aria-modal="true"
          >
            <div className="mt-20 w-full max-w-md overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-zinc-200">
              <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-zinc-900">
                    Notifications
                  </div>
                  <div className="text-xs text-zinc-500">
                    Recent updates for your workspace
                  </div>
                </div>

                <button
                  type="button"
                  className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                  onClick={() => setNotifOpen(false)}
                  aria-label="Close notifications"
                >
                  ✕
                </button>
              </div>

              <div className="max-h-[60vh] overflow-auto p-4">
                <div className="space-y-3">
                  {[
                    {
                      title: "New chat received",
                      desc: "A customer sent a message via WhatsApp.",
                      time: "Just now"
                    },
                    {
                      title: "Integration status",
                      desc: "WhatsApp session is connected and ready.",
                      time: "2m ago"
                    },
                    {
                      title: "Sync completed",
                      desc: "Contacts and items were synced successfully.",
                      time: "Today"
                    }
                  ].map((n, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-zinc-200 bg-zinc-50 p-3"
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-semibold text-zinc-900">
                            {n.title}
                          </div>
                          <div className="mt-0.5 text-xs text-zinc-600">
                            {n.desc}
                          </div>
                        </div>
                        <div className="shrink-0 text-xs font-medium text-zinc-500">
                          {n.time}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : null}

        <div className="p-5 md:p-8 lg:p-10">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
