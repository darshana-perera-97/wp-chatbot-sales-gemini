import { useEffect, useMemo, useState } from "react";
import {
  Area,
  Bar,
  BarChart,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";
import { API_BASE } from "../../config/api";

const PURPLE = "#6366f1";
const PURPLE_SOFT = "#a5b4fc";
const VIOLET = "#8b5cf6";
const TEAL = "#14b8a6";

function formatCurrency(n) {
  const x = Number(n);
  if (!Number.isFinite(x)) return "—";
  return x.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

function StatCard({ title, value, icon, accent = "default" }) {
  const borders = {
    default: "border-slate-200/80",
    violet: "border-violet-200/90 ring-1 ring-violet-100/60",
    teal: "border-teal-200/90 ring-1 ring-teal-100/60",
    amber: "border-amber-200/80 ring-1 ring-amber-100/50"
  };
  const iconBg = {
    default: "from-indigo-500/15 to-violet-500/20 text-indigo-600 ring-indigo-100",
    violet: "from-violet-500/25 to-purple-500/20 text-violet-700 ring-violet-200/50",
    teal: "from-teal-400/20 to-emerald-400/15 text-teal-700 ring-teal-100",
    amber: "from-amber-400/25 to-orange-400/15 text-amber-800 ring-amber-100"
  };

  return (
    <div
      className={`ds-card flex items-center justify-between gap-4 border-2 p-5 transition hover:shadow-card ${borders[accent]}`}
    >
      <div className="min-w-0">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
          {title}
        </div>
        <div className="mt-1 text-2xl font-bold leading-tight tracking-tight text-[#1B254B]">{value}</div>
      </div>
      <div
        className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ring-1 ${iconBg[accent]}`}
      >
        {icon}
      </div>
    </div>
  );
}

function DailyTrafficBar({ points }) {
  const chartData = points.map((p) => ({
    day: p.day,
    count: Number(p.count || 0)
  }));
  const total = chartData.reduce((s, d) => s + d.count, 0);
  const last = chartData[chartData.length - 1]?.count ?? 0;
  const prev = chartData[chartData.length - 2]?.count ?? 0;
  let growthLabel = null;
  if (chartData.length >= 2) {
    if (prev === 0) growthLabel = last > 0 ? "+100%" : "0%";
    else {
      const pct = ((last - prev) / prev) * 100;
      growthLabel = `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
    }
  }

  return (
    <div className="ds-card h-full overflow-hidden p-5 md:p-6">
      <div className="mb-1 flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-px">
          <div className="text-sm font-bold leading-tight text-[#1B254B]">Daily traffic</div>
          <div className="text-xs font-semibold leading-snug text-slate-500">
            Messages per day (last 10 days)
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="text-2xl font-bold leading-tight tracking-tight text-[#1B254B]">{total}</div>
            <div className="mt-px text-[11px] font-bold uppercase leading-tight tracking-wide text-slate-500">
              Period total
            </div>
          </div>
          {growthLabel !== null ? (
            <span
              className={`inline-flex rounded-full px-2.5 py-1 text-xs font-bold ${
                growthLabel.startsWith("-")
                  ? "bg-rose-50 text-rose-600 ring-1 ring-rose-100"
                  : "bg-emerald-50 text-emerald-600 ring-1 ring-emerald-100"
              }`}
            >
              {growthLabel}
            </span>
          ) : null}
        </div>
      </div>
      <div className="mt-4 h-72 w-full [&_*:focus]:outline-none">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barCategoryGap="18%">
            <defs>
              <linearGradient id="barPurple" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={VIOLET} stopOpacity={0.95} />
                <stop offset="100%" stopColor={PURPLE} stopOpacity={0.75} />
              </linearGradient>
            </defs>
            <XAxis dataKey="day" tick={{ fill: "#64748b", fontSize: 11 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: "#64748b", fontSize: 11 }} allowDecimals={false} axisLine={false} tickLine={false} />
            <Tooltip
              cursor={{ fill: "rgba(99, 102, 241, 0.06)" }}
              contentStyle={{
                borderRadius: "12px",
                border: "1px solid #e2e8f0",
                boxShadow: "0 10px 40px -10px rgba(15,23,42,0.15)"
              }}
            />
            <Bar dataKey="count" fill="url(#barPurple)" radius={[10, 10, 6, 6]} maxBarSize={48} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function MessageTrendLine({ points }) {
  const chartData = points.map((p) => ({
    day: p.day,
    count: Number(p.count || 0)
  }));
  const lastCount = chartData[chartData.length - 1]?.count ?? 0;
  const progress = Math.min(100, Math.round((lastCount / Math.max(...chartData.map((d) => d.count), 1)) * 100));

  return (
    <div className="ds-card h-full p-5 md:p-6">
      <div className="mb-2 flex items-start justify-between gap-3">
        <div className="flex flex-col gap-px">
          <div className="text-sm font-bold leading-tight text-[#1B254B]">Session activity</div>
          <div className="text-xs font-semibold leading-snug text-slate-500">
            Smoothed message curve vs. peak day
          </div>
        </div>
        <div className="rounded-xl bg-violet-50 px-3 py-1.5 text-center ring-1 ring-violet-100">
          <div className="text-[10px] font-bold uppercase leading-tight tracking-wide text-violet-600">
            vs peak
          </div>
          <div className="mt-px text-lg font-bold leading-tight text-violet-900">{progress}%</div>
        </div>
      </div>
      <div className="h-56 w-full [&_*:focus]:outline-none">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
            <defs>
              <linearGradient id="lineArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={PURPLE_SOFT} stopOpacity={0.35} />
                <stop offset="100%" stopColor={PURPLE_SOFT} stopOpacity={0.02} />
              </linearGradient>
            </defs>
            <XAxis dataKey="day" tick={{ fill: "#64748b", fontSize: 10 }} axisLine={false} tickLine={false} />
            <YAxis tick={{ fill: "#64748b", fontSize: 10 }} allowDecimals={false} axisLine={false} tickLine={false} />
            <Tooltip />
            <Area
              type="monotone"
              dataKey="count"
              stroke="none"
              fill="url(#lineArea)"
            />
            <Line
              type="monotone"
              dataKey="count"
              stroke={VIOLET}
              strokeWidth={3}
              dot={{ fill: VIOLET, strokeWidth: 2, r: 4, stroke: "#fff" }}
              activeDot={{ r: 6 }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function ConversionGauge({ convertedChats, totalChats }) {
  const converted = Number(convertedChats || 0);
  const total = Math.max(1, Number(totalChats || 0));
  const ratio = Math.max(0, Math.min(1, converted / total));
  const percent = Math.round(ratio * 100);
  const remaining = Math.max(0, total - converted);
  const pieData = [
    { name: "Converted", value: converted },
    { name: "Remaining", value: remaining }
  ];
  const colors = [TEAL, "#e2e8f0"];

  return (
    <div className="ds-card h-full p-5 md:p-6">
      <div className="mb-px text-sm font-bold leading-tight text-[#1B254B]">Conversion bridge</div>
      <div className="mb-2 text-xs font-semibold leading-snug text-slate-500">
        Chats that led to a confirmed order
      </div>
      <div className="flex flex-col items-center justify-center py-2">
        <div className="relative h-72 w-full max-w-[300px] [&_*:focus]:outline-none">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={pieData}
                dataKey="value"
                nameKey="name"
                innerRadius={62}
                outerRadius={86}
                stroke="none"
                paddingAngle={2}
              >
                {pieData.map((_, i) => (
                  <Cell key={i} fill={colors[i % colors.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-px">
            <span className="text-3xl font-bold leading-none text-[#1B254B]">{percent}%</span>
            <span className="text-[11px] font-bold leading-tight text-slate-500">convert</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function RevenueSpotlight({ totalSale, orderCount, conversionPercent, salePerChat }) {
  return (
    <div
      className="relative h-full overflow-hidden rounded-2xl p-6 text-[#1B254B] shadow-[0_14px_44px_-14px_rgba(14,165,233,0.18)] ring-1 ring-sky-200/80"
      style={{
        background:
          "linear-gradient(128deg, rgba(240,249,255,0.98) 0%, rgba(224,242,254,0.96) 24%, rgba(207,250,254,0.94) 52%, rgba(239,246,255,0.97) 80%, rgba(248,250,252,0.99) 100%)"
      }}
    >
      <div className="pointer-events-none absolute -right-6 -top-6 h-40 w-40 rounded-full bg-gradient-to-br from-sky-300/30 to-blue-400/22 blur-2xl" />
      <div className="pointer-events-none absolute -bottom-10 left-[12%] h-32 w-64 rounded-full bg-gradient-to-tr from-cyan-200/35 to-sky-200/25 blur-3xl" />
      <div className="pointer-events-none absolute bottom-1/4 right-[8%] h-28 w-28 rounded-full bg-gradient-to-br from-blue-300/25 to-indigo-200/22 blur-2xl" />
      <div className="relative">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-transparent bg-clip-text bg-gradient-to-r from-sky-600 via-blue-600 to-cyan-600 leading-tight">
          Revenue spotlight
        </div>
        <div className="mt-1.5 text-3xl font-bold leading-tight tracking-tight text-[#1B254B]">
          {formatCurrency(totalSale)}
        </div>
        <div className="mt-0.5 text-sm leading-snug text-slate-600">
          Estimated from confirmed orders × catalog price
        </div>
        <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 border-t border-sky-200/50 pt-3">
          <div className="flex flex-col gap-px">
            <div className="text-[11px] font-bold leading-tight text-slate-600">Confirmed orders</div>
            <div className="text-lg font-semibold leading-tight text-[#1B254B]">{orderCount}</div>
            <div className="text-[10px] leading-snug text-slate-400">In your orders list</div>
          </div>
          <div className="flex flex-col gap-px">
            <div className="text-[11px] font-bold leading-tight text-slate-600">Avg. hint</div>
            <div className="text-lg font-semibold leading-tight text-[#1B254B]">
              {orderCount > 0 ? formatCurrency(totalSale / orderCount) : "—"}
            </div>
            <div className="text-[10px] leading-snug text-slate-400">Per confirmed order</div>
          </div>
          <div className="flex flex-col gap-px">
            <div className="text-[11px] font-bold leading-tight text-slate-600">Conversion</div>
            <div className="text-lg font-semibold leading-tight text-[#1B254B]">
              {conversionPercent != null ? `${conversionPercent}%` : "—"}
            </div>
            <div className="text-[10px] leading-snug text-slate-400">Chats with a confirmed order</div>
          </div>
          <div className="flex flex-col gap-px">
            <div className="text-[11px] font-bold leading-tight text-slate-600">Est. sale / chat</div>
            <div className="text-lg font-semibold leading-tight text-[#1B254B]">
              {salePerChat != null ? formatCurrency(salePerChat) : "—"}
            </div>
            <div className="text-[10px] leading-snug text-slate-400">Total sale ÷ all chats</div>
          </div>
        </div>
      </div>
    </div>
  );
}

function RecentChatsList({ chats }) {
  const rows = useMemo(() => {
    const list = Array.isArray(chats) ? [...chats] : [];
    list.sort(
      (a, b) =>
        new Date(b?.lastMessageAt || 0).getTime() - new Date(a?.lastMessageAt || 0).getTime()
    );
    return list.slice(0, 6);
  }, [chats]);

  return (
    <div className="ds-card h-full p-5 md:p-6">
      <div className="mb-3 flex flex-col gap-px">
        <div className="text-sm font-bold leading-tight text-[#1B254B]">Live conversations</div>
        <div className="text-xs font-semibold leading-snug text-slate-500">
          Recent WhatsApp threads by activity
        </div>
      </div>
      <div className="space-y-3">
        {rows.length ? (
          rows.map((c) => {
            const name = (c.name || c.id || "Chat").slice(0, 28);
            const initial = (name[0] || "?").toUpperCase();
            const last = c.messages?.length
              ? c.messages[c.messages.length - 1]?.body || "Message"
              : "—";
            return (
              <div
                key={c.id}
                className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/50 px-3 py-2.5 transition hover:border-violet-100 hover:bg-white hover:shadow-sm"
              >
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-400 to-indigo-500 text-sm font-bold text-white shadow-md shadow-violet-500/20">
                  {initial}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold leading-tight text-[#1B254B]">{name}</div>
                  <div className="truncate text-xs leading-snug text-slate-500">
                    {String(last).slice(0, 42)}
                  </div>
                </div>
                <span className="shrink-0 text-[11px] font-semibold text-emerald-600">●</span>
              </div>
            );
          })
        ) : (
          <div className="rounded-xl border border-dashed border-slate-200 px-4 py-8 text-center text-sm text-slate-500">
            No conversations yet.
          </div>
        )}
      </div>
    </div>
  );
}

function LatestOrdersTable({ orders }) {
  const rows = useMemo(() => {
    const list = Array.isArray(orders) ? [...orders] : [];
    list.sort(
      (a, b) => new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime()
    );
    return list.slice(0, 6);
  }, [orders]);

  return (
    <div className="ds-card h-full overflow-hidden p-0 md:p-0">
      <div className="border-b border-slate-100 px-5 py-4 md:px-6">
        <div className="flex flex-col gap-px">
          <div className="text-sm font-bold leading-tight text-[#1B254B]">Latest orders</div>
          <div className="text-xs font-semibold leading-snug text-slate-500">
            Most recent confirmations
          </div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="bg-slate-50/90 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <th className="border-b border-slate-100 px-5 py-3 md:px-6">Product</th>
              <th className="border-b border-slate-100 px-3 py-3">Status</th>
              <th className="border-b border-slate-100 px-3 py-3">Qty</th>
              <th className="border-b border-slate-100 px-5 py-3 text-right md:px-6">When</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((o) => (
                <tr key={o.id} className="transition hover:bg-violet-50/40">
                  <td className="border-b border-slate-50 px-5 py-3 font-medium text-[#1B254B] md:px-6">
                    {o.productName || "—"}
                  </td>
                  <td className="border-b border-slate-50 px-3 py-3">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        (o.status || "").toLowerCase() === "confirmed"
                          ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-100"
                          : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {o.status || "—"}
                    </span>
                  </td>
                  <td className="border-b border-slate-50 px-3 py-3 text-slate-600">{o.quantity ?? "—"}</td>
                  <td className="border-b border-slate-50 px-5 py-3 text-right text-xs text-slate-500 md:px-6">
                    {o.createdAt
                      ? new Date(o.createdAt).toLocaleString(undefined, {
                          month: "short",
                          day: "numeric",
                          hour: "2-digit",
                          minute: "2-digit"
                        })
                      : "—"}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={4} className="px-6 py-10 text-center text-sm text-slate-500">
                  No orders yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CatalogOverviewTable({ items }) {
  const rows = useMemo(() => {
    const list = Array.isArray(items) ? [...items] : [];
    list.sort(
      (a, b) => (b.sizes?.length || 0) - (a.sizes?.length || 0)
    );
    return list.slice(0, 7).map((it) => {
      const stock =
        Array.isArray(it.sizes)
          ? it.sizes.reduce((s, z) => s + (Number(z.stock) || 0), 0)
          : 0;
      return {
        id: it.id,
        name: (it.productName || it.name || "—").slice(0, 40),
        variants: Array.isArray(it.sizes) ? it.sizes.length : 0,
        stock,
        price: it.prices?.salePrice || it.prices?.price || "—"
      };
    });
  }, [items]);

  return (
    <div className="ds-card h-full overflow-hidden p-0">
      <div className="border-b border-slate-100 px-5 py-4 md:px-6">
        <div className="flex flex-col gap-px">
          <div className="text-sm font-bold leading-tight text-[#1B254B]">Catalog overview</div>
          <div className="text-xs font-semibold leading-snug text-slate-500">
            SKU breadth and on-hand units (top rows)
          </div>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="bg-slate-50/90 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <th className="border-b border-slate-100 px-5 py-3 md:px-6">Product</th>
              <th className="border-b border-slate-100 px-3 py-3">Variants</th>
              <th className="border-b border-slate-100 px-3 py-3">Units</th>
              <th className="border-b border-slate-100 px-5 py-3 text-right md:px-6">Price</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((r) => (
                <tr key={r.id} className="transition hover:bg-indigo-50/30">
                  <td className="border-b border-slate-50 px-5 py-3 font-medium text-[#1B254B] md:px-6">
                    {r.name}
                  </td>
                  <td className="border-b border-slate-50 px-3 py-3 text-slate-600">{r.variants}</td>
                  <td className="border-b border-slate-50 px-3 py-3">
                    <span className="font-semibold text-indigo-600">{r.stock}</span>
                  </td>
                  <td className="border-b border-slate-50 px-5 py-3 text-right font-medium text-slate-700 md:px-6">
                    {r.price}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={4} className="px-6 py-10 text-center text-sm text-slate-500">
                  No catalog items.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function Analytics() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [data, setData] = useState(null);
  const [chats, setChats] = useState([]);
  const [orders, setOrders] = useState([]);
  const [items, setItems] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const [dashRes, chatsRes, ordersRes, itemsRes] = await Promise.all([
          fetch(`${API_BASE}/api/dashboard-data`),
          fetch(`${API_BASE}/api/chats`),
          fetch(`${API_BASE}/api/orders`),
          fetch(`${API_BASE}/api/items`)
        ]);
        const [dashJson, chatsJson, ordersJson, itemsJson] = await Promise.all([
          dashRes.json(),
          chatsRes.json(),
          ordersRes.json(),
          itemsRes.json()
        ]);
        if (cancelled) return;
        if (!dashRes.ok) throw new Error(dashJson?.error || "Failed to load dashboard data");
        setData(dashJson?.data || null);
        setChats(Array.isArray(chatsJson?.chats) ? chatsJson.chats : []);
        setOrders(Array.isArray(ordersJson?.orders) ? ordersJson.orders : []);
        setItems(Array.isArray(itemsJson?.items) ? itemsJson.items : []);
      } catch (err) {
        if (cancelled) return;
        setError(err?.message || "Failed to load dashboard data");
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

  const dailyPoints = useMemo(() => {
    const arr = data?.dailyMessagesLast10Days;
    if (!Array.isArray(arr)) return [];
    return arr.slice(-10);
  }, [data]);

  const chartFallback = [{ day: "—", count: 0 }];
  const points = dailyPoints.length ? dailyPoints : chartFallback;

  const confirmedOrderCount = useMemo(
    () => orders.filter((o) => (o?.status || "").toLowerCase() === "confirmed").length,
    [orders]
  );

  const revenueSpotlightConversionPct = useMemo(() => {
    const total = Number(data?.conversions?.totalChats ?? data?.totalChats ?? 0);
    const conv = Number(data?.conversions?.convertedChats ?? 0);
    if (!Number.isFinite(total) || total <= 0) return null;
    return Math.round(Math.max(0, Math.min(100, (conv / total) * 100)));
  }, [data]);

  const revenueSpotlightSalePerChat = useMemo(() => {
    const totalChats = Number(data?.totalChats ?? 0);
    const sale = Number(data?.totalSale ?? 0);
    if (!Number.isFinite(totalChats) || totalChats <= 0 || !Number.isFinite(sale) || sale <= 0)
      return null;
    return sale / totalChats;
  }, [data]);

  return (
    <div className="space-y-8">
      <div>
        <div className="text-[11px] font-semibold uppercase tracking-wider text-violet-600">
          Dashboards / Default
        </div>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#1B254B]">Main dashboard</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">
          Traffic, conversions, revenue, and live catalog signals — styled for fast operational reviews.
        </p>
      </div>

      {loading ? (
        <div className="text-sm font-medium text-slate-500">Loading dashboard…</div>
      ) : null}
      {error ? <div className="text-sm font-medium text-rose-600">{error}</div> : null}

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total chats"
          value={data?.totalChats ?? 0}
          accent="violet"
          icon={<span className="text-base font-bold">💬</span>}
        />
        <StatCard
          title="Total messages"
          value={data?.totalMessages ?? 0}
          accent="teal"
          icon={<span className="text-base font-bold">📨</span>}
        />
        <StatCard
          title="Catalog SKUs"
          value={data?.totalItems ?? 0}
          accent="amber"
          icon={<span className="text-base font-bold">👟</span>}
        />
        <StatCard
          title="Total sale"
          value={formatCurrency(data?.totalSale ?? 0)}
          accent="default"
          icon={<span className="text-base font-bold">💳</span>}
        />
      </div>

      <div className="grid items-stretch gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <DailyTrafficBar points={points} />
        </div>
        <div className="lg:col-span-1">
          <ConversionGauge
            convertedChats={data?.conversions?.convertedChats}
            totalChats={data?.conversions?.totalChats ?? data?.totalChats ?? 0}
          />
        </div>
      </div>

      <div className="grid items-stretch gap-5 lg:grid-cols-2">
        <MessageTrendLine points={points} />
        <RevenueSpotlight
          totalSale={data?.totalSale ?? 0}
          orderCount={confirmedOrderCount}
          conversionPercent={revenueSpotlightConversionPct}
          salePerChat={revenueSpotlightSalePerChat}
        />
      </div>

      <div className="grid items-stretch gap-5 lg:grid-cols-3">
        <div className="lg:col-span-1">
          <RecentChatsList chats={chats} />
        </div>
        <div className="lg:col-span-2">
          <LatestOrdersTable orders={orders} />
        </div>
      </div>

      <div className="grid gap-5">
        <CatalogOverviewTable items={items} />
      </div>
    </div>
  );
}
