import { useEffect, useState } from "react";
import { API_BASE } from "../../config/api";

const initial = {
  storeName: "",
  ownerName: "",
  email: "",
  phone: "",
  address: "",
  currency: "USD",
  timezone: "UTC",
  website: ""
};

export default function Settings() {
  const [form, setForm] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [okMsg, setOkMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`${API_BASE}/api/store-settings`);
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(data?.error || "Failed to load settings");
        setForm({ ...initial, ...(data?.settings || {}) });
      } catch (err) {
        if (cancelled) return;
        setError(err?.message || "Failed to load settings");
      } finally {
        if (cancelled) return;
        setLoading(false);
      }
    };
    load();
    return () => {
      cancelled = true;
    };
  }, []);

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const save = async () => {
    setSaving(true);
    setError("");
    setOkMsg("");
    try {
      const res = await fetch(`${API_BASE}/api/store-settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to save settings");
      setForm({ ...initial, ...(data?.settings || {}) });
      setOkMsg("Store settings saved.");
    } catch (err) {
      setError(err?.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-semibold tracking-tight text-zinc-900 md:text-2xl">
        Settings
      </h1>
      <p className="mt-1 text-sm leading-relaxed text-zinc-500 md:text-base">
        Provide the basic details of your store.
      </p>

      {loading ? <div className="mt-4 text-sm text-zinc-600">Loading...</div> : null}
      {error ? <div className="mt-4 text-sm text-red-600">{error}</div> : null}
      {okMsg ? <div className="mt-4 text-sm text-emerald-700">{okMsg}</div> : null}

      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <label className="space-y-1">
          <div className="text-sm font-medium text-zinc-700">Store name</div>
          <input
            className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
            value={form.storeName}
            onChange={(e) => updateField("storeName", e.target.value)}
          />
        </label>

        <label className="space-y-1">
          <div className="text-sm font-medium text-zinc-700">Owner name</div>
          <input
            className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
            value={form.ownerName}
            onChange={(e) => updateField("ownerName", e.target.value)}
          />
        </label>

        <label className="space-y-1">
          <div className="text-sm font-medium text-zinc-700">Email</div>
          <input
            type="email"
            className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
            value={form.email}
            onChange={(e) => updateField("email", e.target.value)}
          />
        </label>

        <label className="space-y-1">
          <div className="text-sm font-medium text-zinc-700">Phone</div>
          <input
            className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
            value={form.phone}
            onChange={(e) => updateField("phone", e.target.value)}
          />
        </label>

        <label className="space-y-1 md:col-span-2">
          <div className="text-sm font-medium text-zinc-700">Address</div>
          <input
            className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
            value={form.address}
            onChange={(e) => updateField("address", e.target.value)}
          />
        </label>

        <label className="space-y-1">
          <div className="text-sm font-medium text-zinc-700">Currency</div>
          <select
            className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
            value={form.currency}
            onChange={(e) => updateField("currency", e.target.value)}
          >
            <option value="LKR">LKR</option>
            <option value="USD">USD</option>
          </select>
        </label>

        <label className="space-y-1">
          <div className="text-sm font-medium text-zinc-700">Timezone</div>
          <select
            className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
            value={form.timezone}
            onChange={(e) => updateField("timezone", e.target.value)}
          >
            <option value="UTC">UTC</option>
            <option value="Asia/Colombo">Asia/Colombo</option>
            <option value="Asia/Kolkata">Asia/Kolkata</option>
            <option value="Asia/Dubai">Asia/Dubai</option>
            <option value="Europe/London">Europe/London</option>
            <option value="America/New_York">America/New_York</option>
          </select>
        </label>

        <label className="space-y-1 md:col-span-2">
          <div className="text-sm font-medium text-zinc-700">Website</div>
          <input
            className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
            value={form.website}
            onChange={(e) => updateField("website", e.target.value)}
            placeholder="https://your-store.com"
          />
        </label>
      </div>

      <div className="mt-6 flex justify-end">
        <button
          type="button"
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
          onClick={save}
          disabled={saving || loading}
        >
          {saving ? "Saving..." : "Save Settings"}
        </button>
      </div>
    </div>
  );
}
