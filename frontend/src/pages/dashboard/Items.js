import { useEffect, useMemo, useState } from "react";
import { API_BASE } from "../../config/api";

function ModalShell({ title, subtitle, children, onClose, footer }) {
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose();
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex min-h-[100vh] w-full items-start justify-center overflow-y-auto bg-black/40 px-4 pb-4 pt-4"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="my-4 flex max-h-[min(90vh,calc(100vh-2rem))] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border-2 border-slate-200/80 bg-white shadow-card">
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/90 px-5 py-4 md:px-6">
          <div className="min-w-0">
            <div className="text-sm font-bold leading-tight text-[#1B254B]">{title}</div>
            {subtitle ? (
              <div className="mt-0.5 text-xs font-semibold leading-snug text-slate-500">{subtitle}</div>
            ) : null}
          </div>
          <button
            type="button"
            className="ds-btn-secondary shrink-0 px-3 py-1.5 text-sm"
            onClick={onClose}
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto p-5 md:p-6">{children}</div>
        {footer ? (
          <div className="shrink-0 border-t border-slate-100 bg-slate-50/50 px-5 py-4 md:px-6">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function normalizeDetailColors(raw) {
  if (Array.isArray(raw) && raw.length)
    return raw.map((c) => String(c ?? ""));
  return [""];
}

/** Persist colors[] plus legacy color field (first color) for older data / prompts. */
function detailsForApi(d) {
  const cleaned = normalizeDetailColors(d.colors)
    .map((c) => c.trim())
    .filter(Boolean);
  const unique = [...new Set(cleaned)];
  const { colors: _c, color: _legacy, ...rest } = d;
  return {
    ...rest,
    colors: unique,
    color: unique[0] || ""
  };
}

const MAX_PRODUCT_IMAGES = 4;

const PRODUCT_DETAIL_SELECT_ENTRIES = [
  ["brand", "Brand"],
  ["category", "Category"],
  ["gender", "Gender"],
  ["material", "Material"],
  ["fitType", "Fit type"],
  ["occasion", "Occasion"],
  ["closure", "Closure"],
  ["warranty", "Warranty"],
  ["care", "Care"]
];

export default function Items() {
  const EMPTY_DETAILS = {
    brand: "",
    category: "",
    gender: "",
    material: "",
    fitType: "",
    occasion: "",
    closure: "",
    warranty: "",
    care: "",
    colors: [""]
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

  // Manual uploads (new files) + saved images kept when editing
  const [imagesFiles, setImagesFiles] = useState([]);
  const [keptExistingImages, setKeptExistingImages] = useState([]);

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
    setKeptExistingImages([]);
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
    const raw = { ...EMPTY_DETAILS, ...(item?.details || {}) };
    const { color: legacyColor, colors: legacyColors, ...rest } = raw;
    const fromColors = Array.isArray(legacyColors)
      ? legacyColors.map((c) => String(c)).filter((c) => c.trim() !== "")
      : [];
    const colorList =
      fromColors.length > 0
        ? fromColors
        : legacyColor && String(legacyColor).trim()
          ? [String(legacyColor).trim()]
          : [""];
    setDetails({ ...rest, colors: colorList });

    setSizes(
      Array.isArray(item?.sizes) && item.sizes.length
        ? item.sizes.map((s) => ({
            size: s.size || "",
            stock: String(s.stock ?? "")
          }))
        : [{ size: "", stock: "" }]
    );

    setImagesFiles([]);
    const imgs = Array.isArray(item?.images) ? item.images : [];
    setKeptExistingImages(
      imgs
        .filter((img) => img?.filename)
        .map((img) => ({
          filename: img.filename,
          path: img.path || `images/${img.filename}`,
          originalName: img.originalName || img.originalname || img.filename
        }))
    );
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

  const newImagePreviewUrls = useMemo(
    () => imagesFiles.map((f) => URL.createObjectURL(f)),
    [imagesFiles]
  );

  useEffect(() => {
    return () => {
      newImagePreviewUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [newImagePreviewUrls]);

  const manualImageSlotsUsed = keptExistingImages.length + imagesFiles.length;
  const manualImageSlotsLeft = Math.max(0, MAX_PRODUCT_IMAGES - manualImageSlotsUsed);

  const addSizeRow = () => {
    setSizes((prev) => [...prev, { size: "", stock: "" }]);
  };

  const removeSizeRow = (idx) => {
    setSizes((prev) => prev.filter((_, i) => i !== idx));
  };

  const addDetailColorRow = () => {
    setDetails((prev) => ({
      ...prev,
      colors: [...normalizeDetailColors(prev.colors), ""]
    }));
  };

  const removeDetailColorRow = (idx) => {
    setDetails((prev) => {
      const cur = normalizeDetailColors(prev.colors);
      const next = cur.filter((_, i) => i !== idx);
      return { ...prev, colors: next.length ? next : [""] };
    });
  };

  const setDetailColorAt = (idx, value) => {
    setDetails((prev) => {
      const cur = normalizeDetailColors(prev.colors);
      cur[idx] = value;
      return { ...prev, colors: cur };
    });
  };

  const saveManual = async () => {
    setBusy(true);
    setError("");
    try {
      const imageTotal = keptExistingImages.length + imagesFiles.length;
      if (imageTotal > MAX_PRODUCT_IMAGES) {
        throw new Error(
          `You can have at most ${MAX_PRODUCT_IMAGES} images. Remove some first.`
        );
      }

      const fd = new FormData();
      fd.append("productName", productName.trim());
      fd.append("description", description);
      fd.append("productLink", productLink.trim());
      fd.append("price", price);
      fd.append("salePrice", salePrice);
      fd.append("detailsJson", JSON.stringify(detailsForApi(details)));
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
      if (editItemId) {
        fd.append("keepImagesJson", JSON.stringify(keptExistingImages));
      }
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
      setWebImages(
        Array.isArray(d.images)
          ? d.images.slice(0, MAX_PRODUCT_IMAGES)
          : []
      );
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
    if (webImages.length >= MAX_PRODUCT_IMAGES) return;

    setWebImages((prev) => {
      if (prev.length >= MAX_PRODUCT_IMAGES) return prev;
      const next = [...prev, u];
      return [...new Set(next)].slice(0, MAX_PRODUCT_IMAGES);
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
        details: detailsForApi(details),
        sizes: sizes
          .map((s) => ({ size: s.size?.trim(), stock: Number(s.stock || 0) }))
          .filter((s) => s.size),
        images: webImages.slice(0, MAX_PRODUCT_IMAGES)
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

  const productDetailsSection = (
    <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-4">
      <div className="text-sm font-bold text-[#1B254B]">Product details</div>
      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {PRODUCT_DETAIL_SELECT_ENTRIES.map(([key, label]) => (
          <label key={key} className="space-y-1">
            <div className="text-[11px] font-bold text-slate-600">{label}</div>
            <select
              className="ds-input w-full rounded-xl py-2.5 text-sm"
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
        <div className="md:col-span-2 space-y-3 rounded-xl border border-slate-200/60 bg-white/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold text-slate-600">Colors</div>
              <div className="text-xs text-slate-500">
                Add each color this product is available in.
              </div>
            </div>
            <button
              type="button"
              className="ds-btn-secondary px-3 py-1.5 text-xs font-semibold"
              onClick={addDetailColorRow}
            >
              + Add color
            </button>
          </div>
          <div className="space-y-2">
            {normalizeDetailColors(details.colors).map((val, idx) => (
              <div key={idx} className="flex flex-wrap items-end gap-2">
                <label className="min-w-0 flex-1 space-y-1">
                  <div className="text-[11px] font-bold text-slate-600">
                    {normalizeDetailColors(details.colors).length > 1
                      ? `Color ${idx + 1}`
                      : "Color"}
                  </div>
                  <select
                    className="ds-input w-full rounded-xl py-2.5 text-sm"
                    value={val}
                    onChange={(e) => setDetailColorAt(idx, e.target.value)}
                  >
                    <option value="">Select color</option>
                    {(PRODUCT_DETAIL_OPTIONS.color || []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </label>
                {normalizeDetailColors(details.colors).length > 1 ? (
                  <button
                    type="button"
                    className="ds-btn-secondary shrink-0 px-2 py-1.5 text-xs font-semibold"
                    onClick={() => removeDetailColorRow(idx)}
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="ds-card p-6 md:p-8">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 md:text-3xl">
            Catalog
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-500 md:text-base">
            Product pages, stock, and media for your WhatsApp assistant.
          </p>
        </div>
        <button
          type="button"
          className="ds-btn-primary px-5 py-2.5 text-sm"
          onClick={openModal}
        >
          + Add item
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
              className={`rounded-xl border px-4 py-2 text-sm font-medium transition-all ${
                itemsFilter === f.id
                  ? "border-indigo-200 bg-indigo-600 text-white shadow-md shadow-indigo-500/25"
                  : "border-slate-200/90 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
              }`}
              onClick={() => setItemsFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>

        {itemsLoading ? (
          <div className="text-sm text-slate-600">Loading items…</div>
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
                    className="ds-card cursor-pointer overflow-hidden !p-0 transition hover:shadow-card"
                  >
                    {imageUrl ? (
                      <div className="h-40 w-full overflow-hidden bg-slate-50">
                        <img
                          src={imageUrl}
                          alt={item.productName || "item"}
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ) : (
                      <div className="flex h-40 items-center justify-center bg-slate-50 text-xs text-slate-400">
                        No image
                      </div>
                    )}

                    <div className="p-4">
                      <div className="truncate text-base font-bold text-[#1B254B]">
                        {item.productName}
                      </div>
                      {item.description ? (
                        <div className="mt-1 max-h-10 overflow-hidden text-sm text-slate-600">
                          {item.description}
                        </div>
                      ) : null}

                      <div className="mt-3 flex items-center justify-between gap-3">
                        <div className="text-sm font-bold text-[#1B254B]">
                          {item.prices?.salePrice
                            ? item.prices.salePrice
                            : item.prices?.price || "—"}
                        </div>
                        <div className="text-xs font-semibold text-slate-500">
                          {Array.isArray(item.sizes) ? `${item.sizes.length} sizes` : "—"}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-4 text-sm text-slate-600">
            No items found for this filter.
          </div>
        )}
      </div>

      {detailsOpen && selectedItem ? (
        <ModalShell
          title="Item details"
          subtitle="Catalog preview · open Edit to update fields"
          onClose={closeDetails}
          footer={
            <div className="flex justify-end gap-3">
              <button
                type="button"
                className="ds-btn-primary px-5"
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
              <div className="text-xl font-bold text-[#1B254B]">
                {selectedItem.productName}
              </div>
              {selectedItem.description ? (
                <div className="mt-1 text-sm leading-relaxed text-slate-600">
                  {selectedItem.description}
                </div>
              ) : null}
              {selectedItem.productLink ? (
                <div className="mt-3 text-sm">
                  <div className="text-[11px] font-bold text-slate-600">Customer product link</div>
                  <a
                    href={selectedItem.productLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-1 inline-block break-all text-indigo-600 underline hover:text-indigo-800"
                  >
                    {selectedItem.productLink}
                  </a>
                </div>
              ) : null}
              {(() => {
                const d = selectedItem.details || {};
                const cols = Array.isArray(d.colors)
                  ? d.colors.map((c) => String(c).trim()).filter(Boolean)
                  : [];
                const text =
                  cols.length > 0
                    ? cols.join(", ")
                    : d.color
                      ? String(d.color).trim()
                      : "";
                if (!text) return null;
                return (
                  <div className="mt-3 text-sm">
                    <div className="text-[11px] font-bold text-slate-600">
                      {cols.length > 1 ? "Colors" : "Color"}
                    </div>
                    <div className="mt-1 text-slate-800">{text}</div>
                  </div>
                );
              })()}
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-4">
                <div className="text-[11px] font-bold text-slate-600">
                  Price
                </div>
                <div className="mt-1 text-lg font-bold text-[#1B254B]">
                  {selectedItem.prices?.salePrice
                    ? selectedItem.prices.salePrice
                    : selectedItem.prices?.price || "—"}
                </div>
                {selectedItem.prices?.salePrice &&
                selectedItem.prices?.price ? (
                  <div className="mt-1 text-xs text-slate-500">
                    Original: {selectedItem.prices.price}
                  </div>
                ) : null}
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-4">
                <div className="text-[11px] font-bold text-slate-600">
                  Variants
                </div>
                <div className="mt-1 text-lg font-bold text-[#1B254B]">
                  {Array.isArray(selectedItem.sizes)
                    ? `${selectedItem.sizes.length}`
                    : "—"}
                </div>
              </div>
            </div>

            <div>
              <div className="text-sm font-bold text-[#1B254B]">
                Sizes & stock
              </div>
              {Array.isArray(selectedItem.sizes) &&
              selectedItem.sizes.length ? (
                <div className="mt-2 overflow-auto">
                  <table className="w-full border-separate border-spacing-0 text-sm">
                    <thead>
                      <tr>
                        <th className="w-1/2 border-b border-slate-200/80 py-2 text-left text-[11px] font-bold text-slate-600">
                          Size
                        </th>
                        <th className="w-1/2 border-b border-slate-200/80 py-2 text-left text-[11px] font-bold text-slate-600">
                          Stock
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedItem.sizes.map((s, idx) => (
                        <tr key={idx}>
                          <td className="border-b border-slate-100 py-2 pr-2">
                            {s.size}
                          </td>
                          <td className="border-b border-slate-100 py-2 pl-2">
                            {s.stock}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="mt-2 text-sm text-slate-600">
                  No size data.
                </div>
              )}
            </div>

            <div>
              <div className="text-sm font-bold text-[#1B254B]">
                Images
              </div>
              {Array.isArray(selectedItem.images) &&
              selectedItem.images.length ? (
                <div className="mt-2 grid gap-3 sm:grid-cols-3">
                  {selectedItem.images.map((img, i) => (
                    <div
                      key={`${img.filename || "img"}-${i}`}
                      className="overflow-hidden rounded-xl border border-slate-200/80 bg-white p-2"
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
                <div className="mt-2 text-sm text-slate-600">
                  No images.
                </div>
              )}
            </div>
          </div>
        </ModalShell>
      ) : null}

      {open ? (
        <ModalShell
          title={editItemId ? "Edit item" : "Add item"}
          subtitle={
            editItemId
              ? "Update name, pricing, variants, links, and images."
              : "Manual entry or import from a product page URL."
          }
          onClose={closeModal}
          footer={
            error ? (
              <div className="rounded-xl border border-rose-100 bg-rose-50/80 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            ) : null
          }
        >
          <div className="mb-5 flex flex-wrap gap-2">
            {modeTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                className={`rounded-xl border px-4 py-2 text-sm font-semibold transition-all ${
                  mode === t.id
                    ? "border-indigo-200 bg-indigo-600 text-white shadow-md shadow-indigo-500/25"
                    : "border-slate-200/90 bg-white text-slate-600 hover:border-slate-300 hover:bg-slate-50"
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
                  <div className="text-[11px] font-bold text-slate-600">
                    Product name
                  </div>
                  <input
                    className="ds-input w-full rounded-xl py-2.5 text-sm"
                    value={productName}
                    onChange={(e) => setProductName(e.target.value)}
                  />
                </label>

                <label className="space-y-1">
                  <div className="text-[11px] font-bold text-slate-600">Price</div>
                  <input
                    className="ds-input w-full rounded-xl py-2.5 text-sm"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="e.g. 19.99"
                  />
                </label>

                <label className="space-y-1 md:col-span-1">
                  <div className="text-[11px] font-bold text-slate-600">Sale price</div>
                  <input
                    className="ds-input w-full rounded-xl py-2.5 text-sm"
                    value={salePrice}
                    onChange={(e) => setSalePrice(e.target.value)}
                    placeholder="optional"
                  />
                </label>
              </div>

              <label className="block space-y-1">
                <div className="text-[11px] font-bold text-slate-600">
                  Description
                </div>
                <textarea
                  className="ds-input min-h-[120px] w-full rounded-xl py-2.5 text-sm"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />
              </label>

              <label className="block space-y-1">
                <div className="text-[11px] font-bold text-slate-600">
                  Product link (for customers)
                </div>
                <div className="text-xs text-slate-500">
                  Shown in WhatsApp when this product is suggested or selected. Full URL (https://…). Leave empty to use the store website path only in the bot catalog.
                </div>
                <input
                  className="ds-input mt-1 w-full rounded-xl py-2.5 text-sm"
                  value={productLink}
                  onChange={(e) => setProductLink(e.target.value)}
                  placeholder="https://yourstore.com/products/..."
                  inputMode="url"
                  autoComplete="off"
                />
              </label>

              {productDetailsSection}

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-bold text-[#1B254B]">
                      Sizes & stock
                    </div>
                    <div className="text-xs text-slate-600">
                      Add one row per size variant.
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ds-btn-secondary px-3 py-1.5 text-xs font-semibold"
                    onClick={addSizeRow}
                  >
                    + Add size
                  </button>
                </div>

                <div className="mt-4 overflow-auto">
                  <table className="w-full border-separate border-spacing-0 text-sm">
                    <thead>
                      <tr>
                        <th className="w-1/2 border-b border-slate-200/80 py-2 text-left text-[11px] font-bold text-slate-600">
                          Size
                        </th>
                        <th className="w-1/2 border-b border-slate-200/80 py-2 text-left text-[11px] font-bold text-slate-600">
                          Stock
                        </th>
                        <th className="border-b border-slate-200/80 py-2" />
                      </tr>
                    </thead>
                    <tbody>
                      {sizes.map((row, idx) => (
                        <tr key={idx}>
                          <td className="border-b border-slate-100 py-2 pr-2">
                            <input
                              className="ds-input w-full rounded-xl py-2.5 text-sm"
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
                          <td className="border-b border-slate-100 py-2 pl-2">
                            <input
                              className="ds-input w-full rounded-xl py-2.5 text-sm"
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
                          <td className="border-b border-slate-100 py-2 pl-2">
                            {sizes.length > 1 ? (
                              <button
                                type="button"
                                className="ds-btn-secondary px-2 py-1.5 text-xs font-semibold"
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

              <div className="block space-y-3">
                <div className="flex flex-wrap items-end justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold text-slate-600">
                      Product images
                    </div>
                    <div className="text-xs text-slate-500">
                      Up to {MAX_PRODUCT_IMAGES} images per item
                      {editItemId ? " · saved images stay until you remove them" : ""}.
                      {" "}
                      <span className="font-semibold text-slate-600">
                        {manualImageSlotsUsed} / {MAX_PRODUCT_IMAGES} used
                      </span>
                    </div>
                  </div>
                </div>

                {keptExistingImages.length || imagesFiles.length ? (
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {keptExistingImages.map((img) => (
                      <div
                        key={`saved-${img.filename}`}
                        className="relative overflow-hidden rounded-xl border border-slate-200/80 bg-white"
                      >
                        <button
                          type="button"
                          className="ds-btn-secondary absolute right-2 top-2 z-10 px-2 py-1 text-[11px] font-semibold shadow-md"
                          onClick={() =>
                            setKeptExistingImages((prev) =>
                              prev.filter((x) => x.filename !== img.filename)
                            )
                          }
                        >
                          Remove
                        </button>
                        <img
                          src={`${API_BASE}/api/items/images/${img.filename}`}
                          alt={img.originalName || "Product"}
                          className="h-28 w-full object-cover"
                        />
                        <div className="truncate p-2 text-xs text-slate-600">
                          {img.originalName || img.filename}
                        </div>
                      </div>
                    ))}
                    {imagesFiles.map((f, i) => (
                      <div
                        key={`new-${i}-${f.name}`}
                        className="relative overflow-hidden rounded-xl border border-slate-200/80 bg-white"
                      >
                        <button
                          type="button"
                          className="ds-btn-secondary absolute right-2 top-2 z-10 px-2 py-1 text-[11px] font-semibold shadow-md"
                          onClick={() =>
                            setImagesFiles((prev) =>
                              prev.filter((_, j) => j !== i)
                            )
                          }
                        >
                          Remove
                        </button>
                        <img
                          src={newImagePreviewUrls[i]}
                          alt={f.name}
                          className="h-28 w-full object-cover"
                        />
                        <div className="truncate p-2 text-xs text-slate-600">
                          {f.name}
                          <span className="ml-1 text-slate-400">(new)</span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}

                <label className="block space-y-1">
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    disabled={manualImageSlotsLeft <= 0}
                    className="ds-input cursor-pointer text-sm file:mr-4 file:cursor-pointer file:rounded-lg file:border-0 file:bg-indigo-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-indigo-700 hover:file:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files || []);
                      const cap = Math.max(
                        0,
                        MAX_PRODUCT_IMAGES -
                          keptExistingImages.length -
                          imagesFiles.length
                      );
                      const next = [...imagesFiles, ...picked.slice(0, cap)];
                      setImagesFiles(next);
                      e.target.value = "";
                    }}
                  />
                  {manualImageSlotsLeft <= 0 ? (
                    <div className="text-xs text-slate-500">
                      Remove an image to add a different one.
                    </div>
                  ) : null}
                </label>
              </div>

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  className="ds-btn-secondary"
                  onClick={closeModal}
                  disabled={busy}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="ds-btn-primary"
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
                  <div className="text-[11px] font-bold text-slate-600">Product URL</div>
                  <input
                    className="ds-input w-full rounded-xl py-2.5 text-sm"
                    value={webUrl}
                    onChange={(e) => setWebUrl(e.target.value)}
                    placeholder="https://example.com/product/..."
                  />
                </label>
                <button
                  type="button"
                  className="ds-btn-primary shrink-0"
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
                      <div className="text-[11px] font-bold text-slate-600">
                        Product name
                      </div>
                      <input
                        className="ds-input w-full rounded-xl py-2.5 text-sm"
                        value={productName}
                        onChange={(e) => setProductName(e.target.value)}
                      />
                    </label>

                    <label className="space-y-1">
                      <div className="text-[11px] font-bold text-slate-600">Price</div>
                      <input
                        className="ds-input w-full rounded-xl py-2.5 text-sm"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                      />
                    </label>

                    <label className="space-y-1 md:col-span-1">
                      <div className="text-[11px] font-bold text-slate-600">
                        Sale price
                      </div>
                      <input
                        className="ds-input w-full rounded-xl py-2.5 text-sm"
                        value={salePrice}
                        onChange={(e) => setSalePrice(e.target.value)}
                      />
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <div className="text-[11px] font-bold text-slate-600">
                      Description
                    </div>
                    <textarea
                      className="ds-input min-h-[120px] w-full rounded-xl py-2.5 text-sm"
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </label>

                  <label className="block space-y-1">
                    <div className="text-[11px] font-bold text-slate-600">
                      Product link (for customers)
                    </div>
                    <input
                      className="ds-input w-full rounded-xl py-2.5 text-sm"
                      value={productLink}
                      onChange={(e) => setProductLink(e.target.value)}
                      placeholder="https://… (defaults to scraped URL if empty)"
                    />
                  </label>

                  {productDetailsSection}

                  <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <div className="text-sm font-bold text-[#1B254B]">
                          Sizes & stock
                        </div>
                        <div className="text-xs text-slate-600">
                          Review extracted variants.
                        </div>
                      </div>
                      <button
                        type="button"
                        className="ds-btn-secondary px-3 py-1.5 text-xs font-semibold"
                        onClick={addSizeRow}
                      >
                        + Add size
                      </button>
                    </div>

                    <div className="mt-4 overflow-auto">
                      <table className="w-full border-separate border-spacing-0 text-sm">
                        <thead>
                          <tr>
                            <th className="w-1/2 border-b border-slate-200/80 py-2 text-left text-[11px] font-bold text-slate-600">
                              Size
                            </th>
                            <th className="w-1/2 border-b border-slate-200/80 py-2 text-left text-[11px] font-bold text-slate-600">
                              Stock
                            </th>
                            <th className="border-b border-slate-200/80 py-2" />
                          </tr>
                        </thead>
                        <tbody>
                          {sizes.map((row, idx) => (
                            <tr key={idx}>
                              <td className="border-b border-slate-100 py-2 pr-2">
                                <input
                                  className="ds-input w-full rounded-xl py-2.5 text-sm"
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
                              <td className="border-b border-slate-100 py-2 pl-2">
                                <input
                                  className="ds-input w-full rounded-xl py-2.5 text-sm"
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
                              <td className="border-b border-slate-100 py-2 pl-2">
                                {sizes.length > 1 ? (
                                  <button
                                    type="button"
                                    className="ds-btn-secondary px-2 py-1.5 text-xs font-semibold"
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
                      <div className="text-[11px] font-bold text-slate-600">
                        Scraped images (editable)
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        Up to {MAX_PRODUCT_IMAGES} images ·{" "}
                        <span className="font-semibold text-slate-600">
                          {webImages.length} / {MAX_PRODUCT_IMAGES}
                        </span>
                      </div>

                      <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                        {webImages.map((src, i) => (
                          <div
                            key={`${src}-${i}`}
                            className="relative overflow-hidden rounded-xl border border-slate-200/80 bg-white"
                          >
                            <button
                              type="button"
                              className="ds-btn-secondary absolute right-2 top-2 px-2 py-1 text-[11px] font-semibold shadow-md"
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
                        <div className="text-[11px] font-bold text-slate-600">
                          Add image URL (will be downloaded on save)
                        </div>
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                          <input
                            className="ds-input w-full flex-1 rounded-xl py-2.5 text-sm"
                            value={webImageUrl}
                            onChange={(e) => setWebImageUrl(e.target.value)}
                            placeholder="https://example.com/image.jpg"
                          />
                          <button
                            type="button"
                            className="ds-btn-primary shrink-0"
                            onClick={addWebImageUrl}
                            disabled={
                              !webImageUrl.trim() ||
                              webImages.length >= MAX_PRODUCT_IMAGES
                            }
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
                      className="ds-btn-secondary"
                      onClick={closeModal}
                      disabled={busy}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="ds-btn-primary"
                      onClick={saveWeb}
                      disabled={busy || !productName.trim()}
                    >
                      {busy ? "Saving..." : "Review & Save"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-4 text-sm text-slate-600">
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
