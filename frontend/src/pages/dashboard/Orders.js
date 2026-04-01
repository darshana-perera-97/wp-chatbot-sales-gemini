import { useEffect, useMemo, useState } from "react";
import { API_BASE } from "../../config/api";

function formatDate(value) {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "--";
  return d.toLocaleString();
}

function statusClass(status) {
  if (status === "confirmed") return "border-emerald-200 bg-emerald-50 text-emerald-700";
  if (status === "cancelled") return "border-rose-200 bg-rose-50 text-rose-700";
  return "border-zinc-200 bg-zinc-100 text-zinc-700";
}

export default function Orders() {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedOrder, setSelectedOrder] = useState(null);

  useEffect(() => {
    let cancelled = false;

    const loadOrders = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await fetch(`${API_BASE}/api/orders`);
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok) throw new Error(data?.error || "Failed to load orders");
        setOrders(Array.isArray(data?.orders) ? data.orders : []);
      } catch (err) {
        if (cancelled) return;
        setError(err?.message || "Failed to load orders");
        setOrders([]);
      } finally {
        if (cancelled) return;
        setLoading(false);
      }
    };

    loadOrders();

    return () => {
      cancelled = true;
    };
  }, []);

  const rows = useMemo(
    () => {
      return orders.slice().sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    },
    [orders]
  );

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
      <h1 className="text-xl font-semibold tracking-tight text-zinc-900 md:text-2xl">
        Orders
      </h1>
      <p className="mt-1 text-sm leading-relaxed text-zinc-500 md:text-base">
        Recent customer orders are listed here.
      </p>

      {loading ? <div className="mt-4 text-sm text-zinc-600">Loading orders...</div> : null}
      {error ? <div className="mt-4 text-sm text-red-600">{error}</div> : null}

      {!loading && !error ? (
        rows.length ? (
          <div className="mt-5 overflow-auto rounded-lg border border-zinc-200">
            <table className="w-full min-w-[980px] border-separate border-spacing-0 text-sm">
              <thead>
                <tr className="bg-zinc-50">
                  <th className="border-b border-zinc-200 px-4 py-3 text-left font-medium text-zinc-700">
                    Order ID
                  </th>
                  <th className="border-b border-zinc-200 px-4 py-3 text-left font-medium text-zinc-700">
                    Product
                  </th>
                  <th className="border-b border-zinc-200 px-4 py-3 text-left font-medium text-zinc-700">
                    Customer
                  </th>
                  <th className="border-b border-zinc-200 px-4 py-3 text-left font-medium text-zinc-700">
                    Contact
                  </th>
                  <th className="border-b border-zinc-200 px-4 py-3 text-left font-medium text-zinc-700">
                    Size
                  </th>
                  <th className="border-b border-zinc-200 px-4 py-3 text-left font-medium text-zinc-700">
                    Qty
                  </th>
                  <th className="border-b border-zinc-200 px-4 py-3 text-left font-medium text-zinc-700">
                    Address
                  </th>
                  <th className="border-b border-zinc-200 px-4 py-3 text-left font-medium text-zinc-700">
                    Status
                  </th>
                  <th className="border-b border-zinc-200 px-4 py-3 text-left font-medium text-zinc-700">
                    Date
                  </th>
                  <th className="border-b border-zinc-200 px-4 py-3 text-left font-medium text-zinc-700">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((order) => (
                  <tr key={order.id} className="bg-white">
                    <td className="border-b border-zinc-100 px-4 py-3 font-medium text-zinc-900">
                      {order.id}
                    </td>
                    <td className="border-b border-zinc-100 px-4 py-3 text-zinc-700">
                      {order.productName || "—"}
                    </td>
                    <td className="border-b border-zinc-100 px-4 py-3 text-zinc-700">
                      {order.customerName || "—"}
                    </td>
                    <td className="border-b border-zinc-100 px-4 py-3 text-zinc-700">
                      {order.contactNumber || "—"}
                    </td>
                    <td className="border-b border-zinc-100 px-4 py-3 text-zinc-700">
                      {order.size || "—"}
                    </td>
                    <td className="border-b border-zinc-100 px-4 py-3 text-zinc-700">
                      {order.quantity ?? "—"}
                    </td>
                    <td className="max-w-[280px] border-b border-zinc-100 px-4 py-3 text-zinc-700">
                      <div className="truncate" title={order.deliveryAddress || ""}>
                        {order.deliveryAddress || "—"}
                      </div>
                    </td>
                    <td className="border-b border-zinc-100 px-4 py-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-xs font-semibold ${statusClass(
                          order.status
                        )}`}
                      >
                        {order.status || "pending"}
                      </span>
                    </td>
                    <td className="border-b border-zinc-100 px-4 py-3 text-zinc-600">
                      {formatDate(order.createdAt)}
                    </td>
                    <td className="border-b border-zinc-100 px-4 py-3">
                      <button
                        type="button"
                        className="rounded-md border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                        onClick={() => setSelectedOrder(order)}
                      >
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-5 rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-600">
            No orders found.
          </div>
        )
      ) : null}

      {selectedOrder ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSelectedOrder(null);
          }}
        >
          <div className="w-full max-w-2xl overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-zinc-200">
            <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-3">
              <div>
                <div className="text-sm font-semibold text-zinc-900">
                  Order details
                </div>
                <div className="text-xs text-zinc-500">
                  ID: {selectedOrder.id}
                </div>
              </div>
              <button
                type="button"
                className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                onClick={() => setSelectedOrder(null)}
              >
                ✕
              </button>
            </div>

            <div className="grid gap-3 p-5 text-sm text-zinc-700 md:grid-cols-2">
              <div><span className="font-medium">Order ID:</span> {selectedOrder.id || "—"}</div>
              <div><span className="font-medium">Conversation ID:</span> {selectedOrder.conversationId || "—"}</div>
              <div><span className="font-medium">Product:</span> {selectedOrder.productName || "—"}</div>
              <div><span className="font-medium">Product ID:</span> {selectedOrder.productId || "—"}</div>
              <div><span className="font-medium">Status:</span> {selectedOrder.status || "—"}</div>
              <div><span className="font-medium">Customer:</span> {selectedOrder.customerName || "—"}</div>
              <div><span className="font-medium">Contact:</span> {selectedOrder.contactNumber || "—"}</div>
              <div><span className="font-medium">Size:</span> {selectedOrder.size || "—"}</div>
              <div><span className="font-medium">Quantity:</span> {selectedOrder.quantity ?? "—"}</div>
              <div className="md:col-span-2">
                <span className="font-medium">Delivery address:</span>{" "}
                {selectedOrder.deliveryAddress || "—"}
              </div>
              <div><span className="font-medium">Shoe type:</span> {selectedOrder.shoeType || "—"}</div>
              <div><span className="font-medium">Created:</span> {formatDate(selectedOrder.createdAt)}</div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
