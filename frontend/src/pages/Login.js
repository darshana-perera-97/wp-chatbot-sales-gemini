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
    <div className="flex min-h-screen items-center justify-center bg-zinc-100 px-4 py-6 sm:px-6">
      <form
        className="w-full max-w-sm rounded-lg bg-white p-7 shadow-sm sm:p-8"
        onSubmit={handleSubmit}
        noValidate
      >
        <h1 className="mb-6 text-lg font-semibold tracking-tight text-zinc-900">
          Sign in
        </h1>
        <div className="mb-4">
          <label
            className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500"
            htmlFor="username"
          >
            Username
          </label>
          <input
            className="box-border w-full rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-900 transition-colors focus:border-zinc-400 focus:bg-white focus:outline-none"
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>
        <div className="mb-4">
          <label
            className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-zinc-500"
            htmlFor="password"
          >
            Password
          </label>
          <input
            className="box-border w-full rounded-md border border-zinc-200 bg-zinc-50 px-3 py-2.5 text-sm text-zinc-900 transition-colors focus:border-zinc-400 focus:bg-white focus:outline-none"
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
        {error ? (
          <p className="mb-4 text-sm text-red-600">{error}</p>
        ) : null}
        <button
          className="mt-1 w-full rounded-md bg-zinc-900 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-zinc-900"
          type="submit"
        >
          Continue
        </button>
      </form>
    </div>
  );
}
