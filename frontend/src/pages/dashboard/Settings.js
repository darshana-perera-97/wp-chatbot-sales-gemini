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
    <div className="space-y-6">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-600">
          Workspace / Settings
        </div>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#1B254B]">Settings</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">
          Store profile, currency, and website used by the assistant and catalog links.
        </p>
      </div>

      {loading ? (
        <div className="text-sm font-medium text-slate-500">Loading settings…</div>
      ) : null}
      {error ? (
        <div className="rounded-xl border border-rose-100 bg-rose-50/80 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      ) : null}
      {okMsg ? (
        <div className="rounded-xl border border-emerald-100 bg-emerald-50/80 px-4 py-3 text-sm font-medium text-emerald-800">
          {okMsg}
        </div>
      ) : null}

      <div className="ds-card overflow-hidden border-2 border-slate-200/80 p-0 shadow-card">
        <div className="border-b border-slate-100 bg-slate-50/90 px-5 py-4 md:px-6">
          <div className="flex flex-col gap-px">
            <div className="text-sm font-bold leading-tight text-[#1B254B]">Store details</div>
            <div className="text-xs font-semibold leading-snug text-slate-500">
              Identity and defaults for checkout, prompts, and product URLs
            </div>
          </div>
        </div>

        <div className="p-5 md:p-6">
          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold text-slate-600">Store name</span>
              <input
                className="ds-input rounded-xl py-2.5 text-sm"
                value={form.storeName}
                onChange={(e) => updateField("storeName", e.target.value)}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold text-slate-600">Owner name</span>
              <input
                className="ds-input rounded-xl py-2.5 text-sm"
                value={form.ownerName}
                onChange={(e) => updateField("ownerName", e.target.value)}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold text-slate-600">Email</span>
              <input
                type="email"
                className="ds-input rounded-xl py-2.5 text-sm"
                value={form.email}
                onChange={(e) => updateField("email", e.target.value)}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold text-slate-600">Phone</span>
              <input
                className="ds-input rounded-xl py-2.5 text-sm"
                value={form.phone}
                onChange={(e) => updateField("phone", e.target.value)}
              />
            </label>

            <label className="flex flex-col gap-1.5 md:col-span-2">
              <span className="text-[11px] font-bold text-slate-600">Address</span>
              <input
                className="ds-input rounded-xl py-2.5 text-sm"
                value={form.address}
                onChange={(e) => updateField("address", e.target.value)}
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold text-slate-600">Currency</span>
              <select
                className="ds-input rounded-xl py-2.5 text-sm"
                value={form.currency}
                onChange={(e) => updateField("currency", e.target.value)}
              >
                <option value="LKR">LKR</option>
                <option value="USD">USD</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-[11px] font-bold text-slate-600">Timezone</span>
              <select
                className="ds-input rounded-xl py-2.5 text-sm"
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

            <label className="flex flex-col gap-1.5 md:col-span-2">
              <span className="text-[11px] font-bold text-slate-600">Website</span>
              <input
                className="ds-input rounded-xl py-2.5 text-sm"
                value={form.website}
                onChange={(e) => updateField("website", e.target.value)}
                placeholder="https://your-store.com"
              />
            </label>
          </div>

          <div className="mt-6 flex justify-end border-t border-slate-100 pt-5">
            <button
              type="button"
              className="ds-btn-primary px-6 disabled:pointer-events-none disabled:opacity-50"
              onClick={save}
              disabled={saving || loading}
            >
              {saving ? "Saving…" : "Save settings"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
