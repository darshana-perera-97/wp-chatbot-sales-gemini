import { useEffect, useMemo, useState } from "react";
import { API_BASE } from "../../config/api";

function ModalShell({ title, children, onClose, footer }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        // Click outside closes the modal; clicks inside should not.
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[85vh] overflow-hidden rounded-xl bg-white shadow-lg ring-1 ring-zinc-200 flex flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-zinc-200 px-5 py-3">
          <div className="min-w-0">
            <div className="text-sm font-semibold text-zinc-900">{title}</div>
          </div>
          <button
            type="button"
            className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-auto p-5">{children}</div>
        {footer ? <div className="border-t border-zinc-200 p-5">{footer}</div> : null}
      </div>
    </div>
  );
}

export default function Items() {
  const EMPTY_DETAILS = {
    brand: "",
    category: "",
    gender: "",
    color: "",
    material: "",
    fitType: "",
    occasion: "",
    closure: "",
    warranty: "",
    care: ""
  };
  const PRODUCT_DETAIL_OPTIONS = {
    brand: ["Urban Pace", "Street Core", "Pro Motion", "Courtline", "Trail Guard", "SwiftEase", "PowerCore", "Ocean Step", "Cloud Step", "Velocity Gear", "Retro Vault", "Sales Chat Essentials"],
    category: ["Running Shoes", "Sneakers", "Casual Shoes", "Canvas Shoes", "Training Shoes", "Comfort Shoes", "Boots", "High-Top Sneakers"],
    gender: ["Men", "Women", "Unisex"],
    color: ["Black", "White", "Black/White", "Blue/Gray", "Brown", "Gray", "Red/Black", "Navy Blue", "Neon/Black", "Green/White"],
    material: ["Synthetic Leather", "Breathable Mesh", "Engineered Mesh", "PU + Rubber Sole", "Water-Resistant Synthetic", "Knit Fabric", "Synthetic Mesh", "Canvas", "Foam + Knit", "Mesh + TPU"],
    fitType: ["Regular Fit", "Sport Fit", "Performance Fit", "Comfort Fit", "Stable Fit", "Athletic Fit", "Ankle Support Fit"],
    occasion: ["Daily Wear", "Running", "Sports", "Streetwear", "Casual", "Hiking", "Gym & Training", "Office & Daily"],
    closure: ["Lace-Up", "Slip-On", "Velcro"],
    warranty: ["No Warranty", "1 Month", "3 Months", "6 Months", "12 Months"],
    care: ["Wipe with dry cloth", "Hand wash gently", "Use soft brush for cleaning", "Clean with damp cloth", "Dry clean preferred", "Hand wash only", "Use dry brush for dust", "Spot clean only", "Wipe and air dry", "Do not machine wash", "Clean with soft cloth"]
  };

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState("manual"); // manual | web
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Shared fields (manual + web review)
  const [productName, setProductName] = useState("");
  const [description, setDescription] = useState("");
  /** Customer-facing product page URL (WhatsApp / chatbot). */
  const [productLink, setProductLink] = useState("");
  const [price, setPrice] = useState("");
  const [salePrice, setSalePrice] = useState("");
  const [sizes, setSizes] = useState([{ size: "", stock: "" }]);
  const [details, setDetails] = useState(EMPTY_DETAILS);

  // Manual uploads
  const [imagesFiles, setImagesFiles] = useState([]);

  // Web integration review
  const [webUrl, setWebUrl] = useState("");
  const [webDraft, setWebDraft] = useState(null);
  const [webImages, setWebImages] = useState([]);
  const [webImageUrl, setWebImageUrl] = useState("");
  const [scraping, setScraping] = useState(false);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [itemsError, setItemsError] = useState("");
  const [items, setItems] = useState([]);
  const [itemsFilter, setItemsFilter] = useState("all"); // all | manual | web

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [editItemId, setEditItemId] = useState(null);

  const filteredItems = useMemo(() => {
    const sorted = items
      .slice()
      .sort(
        (a, b) =>
          new Date(b?.createdAt || 0).getTime() -
          new Date(a?.createdAt || 0).getTime()
      );

    if (itemsFilter === "all") return sorted;
    if (itemsFilter === "manual")
      return sorted.filter((it) => it?.source?.type === "manual");
    if (itemsFilter === "web")
      return sorted.filter((it) => it?.source?.type === "web");
    return sorted;
  }, [items, itemsFilter]);

  const modeTabs = useMemo(
    () => [
      { id: "manual", label: "Manual Setup" },
      { id: "web", label: "Web Link" }
    ],
    []
  );

  const resetModal = () => {
    setBusy(false);
    setError("");
    setProductName("");
    setDescription("");
    setProductLink("");
    setPrice("");
    setSalePrice("");
    setSizes([{ size: "", stock: "" }]);
    setDetails(EMPTY_DETAILS);
    setImagesFiles([]);
    setWebUrl("");
    setWebDraft(null);
    setWebImages([]);
    setWebImageUrl("");
    setScraping(false);
  };

  const openModal = () => {
    resetModal();
    setMode("manual");
    setEditItemId(null);
    setOpen(true);
  };

  const closeModal = () => {
    setOpen(false);
    setEditItemId(null);
  };

  const openDetails = (item) => {
    setSelectedItem(item);
    setDetailsOpen(true);
  };

  const openEditModal = (item) => {
    resetModal();
    setMode("manual");
    setEditItemId(item?.id || null);

    setProductName(item?.productName || "");
    setDescription(item?.description || "");
    setProductLink(item?.productLink || "");
    setPrice(item?.prices?.price || "");
    setSalePrice(item?.prices?.salePrice || "");
    setDetails({ ...EMPTY_DETAILS, ...(item?.details || {}) });

    setSizes(
      Array.isArray(item?.sizes) && item.sizes.length
        ? item.sizes.map((s) => ({
            size: s.size || "",
            stock: String(s.stock ?? "")
          }))
        : [{ size: "", stock: "" }]
    );

    setImagesFiles([]);
    setOpen(true);
  };

  const closeDetails = () => {
    setDetailsOpen(false);
    setSelectedItem(null);
  };

  const loadItems = async () => {
    setItemsLoading(true);
    setItemsError("");
    try {
      const res = await fetch(`${API_BASE}/api/items`);
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Failed to load items");
      setItems(Array.isArray(data?.items) ? data.items : []);
    } catch (err) {
      setItemsError(err?.message || "Failed to load items");
      setItems([]);
    } finally {
      setItemsLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
  }, []);

  const addSizeRow = () => {
    setSizes((prev) => [...prev, { size: "", stock: "" }]);
  };

  const removeSizeRow = (idx) => {
    setSizes((prev) => prev.filter((_, i) => i !== idx));
  };

  const saveManual = async () => {
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("productName", productName.trim());
      fd.append("description", description);
      fd.append("productLink", productLink.trim());
      fd.append("price", price);
      fd.append("salePrice", salePrice);
      fd.append("detailsJson", JSON.stringify(details));
      fd.append(
        "sizesJson",
        JSON.stringify(
          sizes
            .map((s) => ({
              size: s.size?.trim(),
              stock: s.stock === "" ? 0 : Number(s.stock)
            }))
            .filter((s) => s.size)
        )
      );
      for (const f of imagesFiles) fd.append("images", f);

      const isEdit = !!editItemId;
      const url = isEdit
        ? `${API_BASE}/api/items/update-manual/${editItemId}`
        : `${API_BASE}/api/items/manual`;

      const res = await fetch(url, {
        method: "POST",
        body: fd
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Save failed");

      setOpen(false);
      setEditItemId(null);
      await loadItems();
    } catch (err) {
      setError(err?.message || "Save failed");
    } finally {
      setBusy(false);
    }
  };

  const scrapeWeb = async () => {
    setScraping(true);
    setError("");
    try {
      const res = await fetch(`${API_BASE}/api/items/scrape`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: webUrl.trim() })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Scrape failed");

      const d = data?.draft || {};

      // Populate review form
      setProductName(d.productName || "");
      setDescription(d.description || "");
      setPrice(d.prices?.price || "");
      setSalePrice(d.prices?.salePrice || "");
      setSizes(
        Array.isArray(d.sizes) && d.sizes.length
          ? d.sizes.map((s) => ({ size: s.size, stock: String(s.stock ?? "") }))
          : [{ size: "", stock: "" }]
      );
      setWebImages(Array.isArray(d.images) ? d.images : []);
      setWebDraft(d);
      setProductLink(webUrl.trim());
    } catch (err) {
      setError(err?.message || "Scrape failed");
    } finally {
      setScraping(false);
    }
  };

  const addWebImageUrl = () => {
    const u = webImageUrl.trim();
    if (!u) return;

    setWebImages((prev) => {
      const next = [...prev, u];
      return [...new Set(next)];
    });

    setWebImageUrl("");
  };

  const saveWeb = async () => {
    setBusy(true);
    setError("");
    try {
      const draft = {
        sourceUrl: webUrl,
        productName,
        description,
        productLink: productLink.trim() || webUrl.trim(),
        prices: { price, salePrice },
        details,
        sizes: sizes
          .map((s) => ({ size: s.size?.trim(), stock: Number(s.stock || 0) }))
          .filter((s) => s.size),
        images: webImages
      };

      const res = await fetch(`${API_BASE}/api/items/save-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Save failed");

      setOpen(false);
      await loadItems();
    } catch (err) {
      setError(err?.message || "Save failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-sm">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 md:text-2xl">
            Items
          </h1>
          <p className="mt-1 text-sm leading-relaxed text-zinc-500 md:text-base">
            Catalog items, SKUs, and inventory will appear here.
          </p>
        </div>
        <button
          type="button"
          className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
          onClick={openModal}
        >
          + Add Item
        </button>
      </div>

      <div className="mt-6">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {[
            { id: "all", label: "All" },
            { id: "manual", label: "Manual" },
            { id: "web", label: "Web Link" }
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
                itemsFilter === f.id
                  ? "border-transparent bg-zinc-900 text-white"
                  : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
              }`}
              onClick={() => setItemsFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {itemsLoading ? (
          <div className="text-sm text-zinc-600">Loading items…</div>
        ) : itemsError ? (
          <div className="text-sm text-red-600">{itemsError}</div>
        ) : filteredItems.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {filteredItems.map((item) => {
                const firstImage =
                  Array.isArray(item.images) && item.images.length
                    ? item.images[0]
                    : null;
                const imageUrl = firstImage?.filename
                  ? `${API_BASE}/api/items/images/${firstImage.filename}`
                  : null;

                return (
                  <div
                    key={item.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => openDetails(item)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") openDetails(item);
                    }}
                    className="cursor-pointer overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm hover:shadow-md"
                  >
                    {imageUrl ? (
                      <div className="h-40 w-full overflow-hidden bg-zinc-50">
                        <img
                          src={imageUrl}
                          alt={item.productName || "item"}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="flex h-40 items-center justify-center bg-zinc-50 text-xs text-zinc-400">
                        No image
                      </div>
                    )}

                    <div className="p-4">
                      <div className="truncate text-base font-semibold text-zinc-900">
                        {item.productName}
                      </div>
                      {item.description ? (
                        <div className="mt-1 max-h-10 overflow-hidden text-sm text-zinc-600">
                          {item.description}
                        </div>
                      ) : null}

                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div className="text-sm font-medium text-zinc-900">
                          {item.prices?.salePrice
                            ? item.prices.salePrice
                            : item.prices?.price || "—"}
                        </div>
                        <div className="text-xs font-medium text-zinc-500">
                          {Array.isArray(item.sizes) ? `${item.sizes.length} sizes` : "—"}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        ) : (
          <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-600">
            No items found for this filter.
          </div>
        )}
      </div>

      {detailsOpen && selectedItem ? (
        <ModalShell
          title="Item details"
          onClose={closeDetails}
          footer={
            <div className="flex justify-end gap-3">
              <button
                type="button"
                className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                onClick={() => {
                  const item = selectedItem;
                  closeDetails();
                  openEditModal(item);
                }}
              >
                Edit
              </button>
            </div>
          }
        >
          <div className="space-y-5">
            <div>
              <div className="text-xl font-semibold text-zinc-900">
                {selectedItem.productName}
              </div>
              {selectedItem.description ? (
                <div className="mt-1 text-sm leading-relaxed text-zinc-600">
                  {selectedItem.description}
                </div>
              ) : null}
              {selectedItem.productLink ? (
                <div className="mt-3 text-sm">
                  <div className="font-medium text-zinc-700">Customer product link</div>
                  <a
                    href={selectedItem.productLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-block break-all text-cyan-700 underline hover:text-cyan-900"
                  >
                    {selectedItem.productLink}
                  </a>
                </div>
              ) : null}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
                <div className="text-xs font-semibold text-zinc-600">
                  Price
                </div>
                <div className="mt-1 text-lg font-semibold text-zinc-900">
                  {selectedItem.prices?.salePrice
                    ? selectedItem.prices.salePrice
                    : selectedItem.prices?.price || "—"}
                </div>
                {selectedItem.prices?.salePrice &&
                selectedItem.prices?.price ? (
                  <div className="mt-1 text-xs text-zinc-500">
                    Original: {selectedItem.prices.price}
                  </div>
                ) : null}
              </div>

              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
                <div className="text-xs font-semibold text-zinc-600">
                  Variants
                </div>
                <div className="mt-1 text-lg font-semibold text-zinc-900">
                  {Array.isArray(selectedItem.sizes)
                    ? `${selectedItem.sizes.length}`
                    : "—"}
                </div>
              </div>
            </div>

            <div>
              <div className="text-sm font-semibold text-zinc-900">
                Sizes & stock
              </div>
              {Array.isArray(selectedItem.sizes) &&
              selectedItem.sizes.length ? (
                <div className="mt-2 overflow-auto">
                  <table className="w-full border-separate border-spacing-0 text-sm">
                    <thead>
                      <tr>
                        <th className="w-1/2 border-b border-zinc-200 py-2 text-left font-medium text-zinc-700">
                          Size
                        </th>
                        <th className="w-1/2 border-b border-zinc-200 py-2 text-left font-medium text-zinc-700">
                          Stock
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedItem.sizes.map((s, idx) => (
                        <tr key={idx}>
                          <td className="border-b border-zinc-100 py-2 pr-2">
                            {s.size}
                          </td>
                          <td className="border-b border-zinc-100 py-2 pl-2">
                            {s.stock}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-2 text-sm text-zinc-600">
                  No size data.
                </div>
              )}
            </div>

            <div>
              <div className="text-sm font-semibold text-zinc-900">
                Images
              </div>
              {Array.isArray(selectedItem.images) &&
              selectedItem.images.length ? (
                <div className="mt-2 grid gap-3 sm:grid-cols-3">
                  {selectedItem.images.map((img, i) => (
                    <div
                      key={`${img.filename || "img"}-${i}`}
                      className="overflow-hidden rounded-lg border border-zinc-200 bg-white p-2"
                    >
                      <img
                        src={`${API_BASE}/api/items/images/${img.filename}`}
                        alt={selectedItem.productName || "item image"}
                        className="h-24 w-full rounded-md object-cover"
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mt-2 text-sm text-zinc-600">
                  No images.
                </div>
              )}
            </div>
          </div>
        </ModalShell>
      ) : null}

      {open ? (
        <ModalShell
          title={editItemId ? "Edit Item" : "Add Item"}
          onClose={closeModal}
          footer={
            error ? <div className="text-sm text-red-600">{error}</div> : null
          }
        >
          <div className="mb-4 flex flex-wrap items-center gap-2">
            {modeTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`rounded-md border px-3 py-1.5 text-sm font-medium transition-colors ${
                  mode === t.id
                    ? "border-transparent bg-zinc-900 text-white"
                    : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                }`}
                onClick={() => setMode(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>

          {mode === "manual" ? (
            <div className="space-y-5">
              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-1">
                  <div className="text-sm font-medium text-zinc-700">
                    Product name
                  </div>
                  <input
                    className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                  />
                </label>

                <label className="space-y-1">
                  <div className="text-sm font-medium text-zinc-700">Price</div>
                  <input
                    className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="e.g. 19.99"
                  />
                </label>

                <label className="space-y-1 md:col-span-1">
                  <div className="text-sm font-medium text-zinc-700">Sale price</div>
                  <input
                    className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value)}
                    placeholder="optional"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <div className="text-sm font-medium text-zinc-700">
                  Description
                </div>
                <textarea
                  className="min-h-[120px] w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>

              <label className="block space-y-1">
                <div className="text-sm font-medium text-zinc-700">
                  Product link (for customers)
                </div>
                <div className="text-xs text-zinc-500">
                  Shown in WhatsApp when this product is suggested or selected. Full URL (https://…). Leave empty to use the store website path only in the bot catalog.
                </div>
                <input
                  className="mt-1 w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                  value={productLink}
                  onChange={(e) => setProductLink(e.target.value)}
                  placeholder="https://yourstore.com/products/..."
                  inputMode="url"
                  autoComplete="off"
                />
              </label>

              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
                <div className="text-sm font-semibold text-zinc-900">Product details</div>
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  {[
                    ["brand", "Brand"],
                    ["category", "Category"],
                    ["gender", "Gender"],
                    ["color", "Color"],
                    ["material", "Material"],
                    ["fitType", "Fit type"],
                    ["occasion", "Occasion"],
                    ["closure", "Closure"],
                    ["warranty", "Warranty"],
                    ["care", "Care"]
                  ].map(([key, label]) => (
                    <label key={key} className="space-y-1">
                      <div className="text-xs font-medium text-zinc-700">{label}</div>
                      <select
                        className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                        value={details[key] || ""}
                        onChange={(e) =>
                          setDetails((prev) => ({ ...prev, [key]: e.target.value }))
                        }
                      >
                        <option value="">{`Select ${label}`}</option>
                        {(PRODUCT_DETAIL_OPTIONS[key] || []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-zinc-900">
                      Sizes & stock
                    </div>
                    <div className="text-xs text-zinc-600">
                      Add one row per size variant.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                    onClick={addSizeRow}
                  >
                    + Add size
                  </button>
                </div>

                <div className="mt-4 overflow-auto">
                  <table className="w-full border-separate border-spacing-0 text-sm">
                    <thead>
                      <tr>
                        <th className="w-1/2 border-b border-zinc-200 py-2 text-left font-medium text-zinc-700">
                          Size
                        </th>
                        <th className="w-1/2 border-b border-zinc-200 py-2 text-left font-medium text-zinc-700">
                          Stock
                        </th>
                        <th className="border-b border-zinc-200 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {sizes.map((row, idx) => (
                        <tr key={idx}>
                          <td className="border-b border-zinc-100 py-2 pr-2">
                            <input
                              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                              value={row.size}
                              onChange={(e) => {
                                const v = e.target.value;
                                setSizes((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, size: v } : r
                                  )
                                );
                              }}
                            />
                          </td>
                          <td className="border-b border-zinc-100 py-2 pl-2">
                            <input
                              className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                              value={row.stock}
                              onChange={(e) => {
                                const v = e.target.value;
                                setSizes((prev) =>
                                  prev.map((r, i) =>
                                    i === idx ? { ...r, stock: v } : r
                                  )
                                );
                              }}
                              placeholder="0"
                              inputMode="numeric"
                            />
                          </td>
                          <td className="border-b border-zinc-100 py-2 pl-2">
                            {sizes.length > 1 ? (
                              <button
                                type="button"
                                className="rounded-md border border-zinc-200 bg-white px-2 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                                onClick={() => removeSizeRow(idx)}
                              >
                                Remove
                              </button>
                            ) : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <label className="block space-y-2">
                <div className="text-sm font-medium text-zinc-700">
                  Upload images
                </div>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm"
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    setImagesFiles(files);
                  }}
                />

                {imagesFiles.length ? (
                  <div className="grid gap-3 sm:grid-cols-3">
                    {imagesFiles.map((f, i) => (
                      <div
                        key={i}
                        className="overflow-hidden rounded-lg border border-zinc-200 bg-white p-2"
                      >
                        <div className="truncate text-xs text-zinc-600">
                          {f.name}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
              </label>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                  onClick={closeModal}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                  onClick={saveManual}
                  disabled={busy}
                >
                  {busy ? "Saving..." : "Save Item"}
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
                <label className="w-full space-y-1">
                  <div className="text-sm font-medium text-zinc-700">Product URL</div>
                  <input
                    className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                    value={webUrl}
                    onChange={(e) => setWebUrl(e.target.value)}
                    placeholder="https://example.com/product/..."
                  />
                </label>
                <button
                  type="button"
                  className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                  onClick={scrapeWeb}
                  disabled={scraping || !webUrl.trim()}
                >
                  {scraping ? "Scraping..." : "Scrape"}
                </button>
              </div>

              {webDraft ? (
                <div className="space-y-5">
                  <div className="grid gap-4 md:grid-cols-2">
                    <label className="space-y-1">
                      <div className="text-sm font-medium text-zinc-700">
                        Product name
                      </div>
                      <input
                        className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                        value={productName}
                        onChange={(e) => setProductName(e.target.value)}
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="text-sm font-medium text-zinc-700">Price</div>
                      <input
                        className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                      />
                    </label>

                    <label className="space-y-1 md:col-span-1">
                      <div className="text-sm font-medium text-zinc-700">
                        Sale price
                      </div>
                      <input
                        className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                        value={salePrice}
                        onChange={(e) => setSalePrice(e.target.value)}
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <div className="text-sm font-medium text-zinc-700">
                      Description
                    </div>
                    <textarea
                      className="min-h-[120px] w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="text-sm font-medium text-zinc-700">
                      Product link (for customers)
                    </div>
                    <input
                      className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                      value={productLink}
                      onChange={(e) => setProductLink(e.target.value)}
                      placeholder="https://… (defaults to scraped URL if empty)"
                    />
                  </label>

                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
                    <div className="text-sm font-semibold text-zinc-900">Product details</div>
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      {[
                        ["brand", "Brand"],
                        ["category", "Category"],
                        ["gender", "Gender"],
                        ["color", "Color"],
                        ["material", "Material"],
                        ["fitType", "Fit type"],
                        ["occasion", "Occasion"],
                        ["closure", "Closure"],
                        ["warranty", "Warranty"],
                        ["care", "Care"]
                      ].map(([key, label]) => (
                        <label key={key} className="space-y-1">
                          <div className="text-xs font-medium text-zinc-700">{label}</div>
                          <select
                            className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                            value={details[key] || ""}
                            onChange={(e) =>
                              setDetails((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                          >
                            <option value="">{`Select ${label}`}</option>
                            {(PRODUCT_DETAIL_OPTIONS[key] || []).map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        </label>
                      ))}
                    </div>
                  </div>

                  <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-semibold text-zinc-900">
                          Sizes & stock
                        </div>
                        <div className="text-xs text-zinc-600">
                          Review extracted variants.
                        </div>
                      </div>
                      <button
                        type="button"
                        className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                        onClick={addSizeRow}
                      >
                        + Add size
                      </button>
                    </div>

                    <div className="mt-4 overflow-auto">
                      <table className="w-full border-separate border-spacing-0 text-sm">
                        <thead>
                          <tr>
                            <th className="w-1/2 border-b border-zinc-200 py-2 text-left font-medium text-zinc-700">
                              Size
                            </th>
                            <th className="w-1/2 border-b border-zinc-200 py-2 text-left font-medium text-zinc-700">
                              Stock
                            </th>
                            <th className="border-b border-zinc-200 py-2" />
                          </tr>
                        </thead>
                        <tbody>
                          {sizes.map((row, idx) => (
                            <tr key={idx}>
                              <td className="border-b border-zinc-100 py-2 pr-2">
                                <input
                                  className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                                  value={row.size}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    setSizes((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, size: v } : r
                                      )
                                    );
                                  }}
                                />
                              </td>
                              <td className="border-b border-zinc-100 py-2 pl-2">
                                <input
                                  className="w-full rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                                  value={row.stock}
                                  onChange={(e) => {
                                    const v = e.target.value;
                                    setSizes((prev) =>
                                      prev.map((r, i) =>
                                        i === idx ? { ...r, stock: v } : r
                                      )
                                    );
                                  }}
                                  placeholder="0"
                                  inputMode="numeric"
                                />
                              </td>
                              <td className="border-b border-zinc-100 py-2 pl-2">
                                {sizes.length > 1 ? (
                                  <button
                                    type="button"
                                    className="rounded-md border border-zinc-200 bg-white px-2 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                                    onClick={() => removeSizeRow(idx)}
                                  >
                                    Remove
                                  </button>
                                ) : null}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {webImages.length ? (
                    <div>
                      <div className="text-sm font-medium text-zinc-700">
                        Scraped images (editable)
                      </div>

                      <div className="mt-2 grid gap-3 sm:grid-cols-3">
                        {webImages.map((src, i) => (
                          <div
                            key={`${src}-${i}`}
                            className="relative overflow-hidden rounded-lg border border-zinc-200 bg-white"
                          >
                            <button
                              type="button"
                              className="absolute right-2 top-2 rounded-md bg-white/90 px-2 py-1 text-[11px] font-medium text-zinc-700 ring-1 ring-zinc-200 hover:bg-white"
                              onClick={() =>
                                setWebImages((prev) =>
                                  prev.filter((_, idx) => idx !== i)
                                )
                              }
                            >
                              Remove
                            </button>
                            <img
                              src={src}
                              alt="scraped"
                              className="h-24 w-full object-cover"
                            />
                          </div>
                        ))}
                      </div>

                      <div className="mt-4 space-y-2">
                        <div className="text-xs font-medium text-zinc-600">
                          Add image URL (will be downloaded on save)
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                          <input
                            className="w-full flex-1 rounded-md border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-zinc-400"
                            value={webImageUrl}
                            onChange={(e) => setWebImageUrl(e.target.value)}
                            placeholder="https://example.com/image.jpg"
                          />
                          <button
                            type="button"
                            className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                            onClick={addWebImageUrl}
                            disabled={!webImageUrl.trim()}
                          >
                            + Add
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  <div className="flex justify-end gap-3">
                    <button
                      type="button"
                      className="rounded-md border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 hover:bg-zinc-50"
                      onClick={closeModal}
                      disabled={busy}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="rounded-md bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
                      onClick={saveWeb}
                      disabled={busy || !productName.trim()}
                    >
                      {busy ? "Saving..." : "Review & Save"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-sm text-zinc-600">
                  Paste a product URL and click <b>Scrape</b> to extract product data.
                </div>
              )}
            </div>
          )}
        </ModalShell>
      ) : null}
    </div>
  );
}
