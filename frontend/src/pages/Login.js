import { useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";

const ADMIN_USER = "admin";
const ADMIN_PASS = "admin";
const AUTH_KEY = "wp-chatbot-auth";

export function isAuthenticated() {
  return sessionStorage.getItem(AUTH_KEY) === "1";
}

export function setAuthenticated(value) {
  if (value) sessionStorage.setItem(AUTH_KEY, "1");
  else sessionStorage.removeItem(AUTH_KEY);
}

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const location = useLocation();
  const from = location.state?.from?.pathname || "/";

  useEffect(() => {
    if (isAuthenticated()) navigate(from, { replace: true });
  }, [navigate, from]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError("");
    if (username === ADMIN_USER && password === ADMIN_PASS) {
      setAuthenticated(true);
      navigate(from, { replace: true });
    } else {
      setError("Invalid username or password.");
    }
  };

  return (
    <div className="relative flex min-h-screen">
      <div
        className="relative hidden w-0 flex-1 flex-col justify-between overflow-hidden bg-gradient-login-side p-12 text-slate-800 lg:flex lg:max-w-[460px] lg:w-[42%]"
        aria-hidden
      >
        <div
          className="pointer-events-none absolute -right-24 -top-28 h-[22rem] w-[22rem] rounded-full bg-violet-400/25 blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-32 -left-20 h-[24rem] w-[24rem] rounded-full bg-sky-400/30 blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute left-1/2 top-1/3 h-64 w-64 -translate-x-1/2 rounded-full bg-indigo-300/20 blur-3xl"
          aria-hidden
        />
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/60 bg-white/70 shadow-[0_8px_32px_-8px_rgba(99,102,241,0.35)] backdrop-blur-md">
              <svg
                viewBox="0 0 24 24"
                className="h-6 w-6 text-indigo-600"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M21 15a4 4 0 0 1-4 4H8l-5 3V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4z" />
              </svg>
            </div>
            <span className="text-lg font-bold tracking-tight text-[#1B254B]">
              Sales Chat
            </span>
          </div>
          <h2 className="mt-16 max-w-sm text-3xl font-bold leading-tight tracking-tight text-[#1B254B]">
            Premium commerce dashboard for WhatsApp sales.
          </h2>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-600">
            Track chats, orders, and inventory with a calm, focused workspace
            designed for daily operations.
          </p>
        </div>
        <p className="relative z-10 text-xs text-slate-500">
          © {new Date().getFullYear()} Sales Chat - Nexgen Ai
        </p>
      </div>

      <div className="flex flex-1 items-center justify-center p-6 sm:p-10">
        <form
          className="ds-card w-full max-w-md p-8 shadow-card sm:p-10"
          onSubmit={handleSubmit}
          noValidate
        >
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Welcome back
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Sign in to manage your store and customer conversations.
          </p>

          <div className="mt-8 space-y-5">
            <div>
              <label
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500"
                htmlFor="username"
              >
                Username
              </label>
              <input
                className="ds-input"
                id="username"
                name="username"
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
              />
            </div>
            <div>
              <label
                className="mb-2 block text-xs font-semibold uppercase tracking-wider text-slate-500"
                htmlFor="password"
              >
                Password
              </label>
              <input
                className="ds-input"
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <button className="ds-btn-primary w-full" type="submit">
              Continue
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
