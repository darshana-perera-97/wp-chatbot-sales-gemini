import { useEffect, useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from "recharts";

const API_BASE = process.env.REACT_APP_API_BASE || "http://localhost:3090";

function StatCard({ title, value, icon }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
      <div className="min-w-0">
        <div className="text-xs font-medium text-zinc-500">{title}</div>
        <div className="mt-1 text-lg font-semibold text-zinc-900">{value}</div>
      </div>
      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
        {icon}
      </div>
    </div>
  );
}

function LineChart({ points }) {
  const chartData = points.map((p) => ({
    day: p.day,
    count: Number(p.count || 0)
  }));

  return (
    <div className="h-full rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
      <div className="mb-2 text-sm font-semibold text-zinc-900">
        Daily Messages (last 10 days)
      </div>
      <div className="h-80 w-full [&_*:focus]:outline-none">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={chartData}
            margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
            accessibilityLayer={false}
          >
            <defs>
              <linearGradient id="messagesFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#60a5fa" stopOpacity={0.45} />
                <stop offset="100%" stopColor="#60a5fa" stopOpacity={0.05} />
              </linearGradient>
            </defs>
            <XAxis dataKey="day" tick={{ fill: "#71717a", fontSize: 11 }} />
            <YAxis tick={{ fill: "#71717a", fontSize: 11 }} allowDecimals={false} />
            <Tooltip />
            <Area
              type="monotone"
              dataKey="count"
              stroke="#2563eb"
              strokeWidth={3}
              fill="url(#messagesFill)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function DonutChart({ convertedChats, totalChats }) {
  const converted = Number(convertedChats || 0);
  const total = Math.max(1, Number(totalChats || 0));
  const ratio = Math.max(0, Math.min(1, converted / total));
  const percent = Math.round(ratio * 100);
  const remaining = Math.max(0, total - converted);
  const pieData = [
    { name: "Converted", value: converted },
    { name: "Remaining", value: remaining }
  ];
  const colors = ["#10b981", "#e4e4e7"];

  return (
    <div className="h-full rounded-xl border border-zinc-200 bg-white p-4 shadow-sm">
      <div className="mb-2 text-sm font-semibold text-zinc-900">Conversions</div>
      <div className="flex flex-col items-center justify-center gap-3 py-4">
        <div className="relative h-80 w-full max-w-[320px] [&_*:focus]:outline-none">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart accessibilityLayer={false}>
              <Pie
                data={pieData}
                dataKey="value"
                nameKey="name"
                innerRadius={56}
                outerRadius={78}
                stroke="none"
              >
                {pieData.map((_, i) => (
                  <Cell key={i} fill={colors[i % colors.length]} />
                ))}
              </Pie>
              <Tooltip
                formatter={(value, name) => [value, name]}
                contentStyle={{
                  borderRadius: "8px",
                  border: "1px solid #e4e4e7"
                }}
              />
            </PieChart>
          </ResponsiveContainer>
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-lg font-semibold text-zinc-900">
            {percent}%
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Analytics() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`${API_BASE}/api/dashboard-data`);
        const payload = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(payload?.error || "Failed to load dashboard data");
        setData(payload?.data || null);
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

  return (
    <div className="space-y-6">
      <div>
        <div className="text-sm font-semibold text-zinc-500">Analytics</div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900">
          Dashboard
        </h1>
      </div>

      {loading ? <div className="text-sm text-zinc-600">Loading dashboard...</div> : null}
      {error ? <div className="text-sm text-red-600">{error}</div> : null}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Chats"
          value={data?.totalChats ?? 0}
          icon={<span className="text-base font-semibold">C</span>}
        />
        <StatCard
          title="Total Messages"
          value={data?.totalMessages ?? 0}
          icon={<span className="text-base font-semibold">M</span>}
        />
        <StatCard
          title="Total Items"
          value={data?.totalItems ?? 0}
          icon={<span className="text-base font-semibold">I</span>}
        />
        <StatCard
          title="Total Sale"
          value={data?.totalSale ?? 0}
          icon={<span className="text-base font-semibold">S</span>}
        />
      </div>

      <div className="grid items-stretch gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <LineChart points={dailyPoints.length ? dailyPoints : [{ day: "N/A", count: 0 }]} />
        </div>
        <div className="lg:col-span-1">
          <DonutChart
            convertedChats={data?.conversions?.convertedChats}
            totalChats={data?.conversions?.totalChats ?? data?.totalChats ?? 0}
          />
        </div>
      </div>
    </div>
  );
}
