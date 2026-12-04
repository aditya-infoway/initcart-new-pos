// src/app/pages/sales-master/b2b-sales/create.tsx(theme)
import {
  Dialog, DialogPanel, Transition, TransitionChild,
} from "@headlessui/react";
import {
  ArrowLeftIcon, BuildingOfficeIcon, CameraIcon, CheckCircleIcon,
  ClipboardDocumentListIcon, ClockIcon, CubeIcon,
  DocumentCheckIcon, MagnifyingGlassIcon, PauseIcon,
  PlayIcon, QrCodeIcon, TrashIcon, XMarkIcon,
  InformationCircleIcon,
} from "@heroicons/react/24/outline";
import clsx from "clsx";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import { Page } from "@/components/shared/Page";
import { Badge, Button, Card, Input, Table, THead, TBody, Tr, Th, Td, Textarea } from "@/components/ui";
import { DatePicker } from "@/components/shared/form/DatePicker";
import { Combobox } from "@/components/shared/form/StyledCombobox";
import { Get, Post } from "@/ApiHelper";
import { isNativeApp, scanBarcodeWithCamera } from "@/utils/cameraBarcodeScanner";

// ═══════════════════════════════════════════════════════════════════════════
// HOLD STORAGE
// ═══════════════════════════════════════════════════════════════════════════
interface HeldSale {
  holdId: string;
  heldAt: string;
  saleDate: string;
  toBranchId: number;
  toBranchName: string;
  note: string;
  cart: CartRow[];
}
const HOLDS_STORAGE_KEY = "b2b_sales_holds";

const loadHolds = (): HeldSale[] => {
  try {
    const raw = localStorage.getItem(HOLDS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
};
const saveHolds = (holds: HeldSale[]) => {
  try { localStorage.setItem(HOLDS_STORAGE_KEY, JSON.stringify(holds)); }
  catch (e) { console.error("Failed to save holds", e); }
};

// ═══════════════════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════════════════
interface FranchiseBranch {
  id: number;
  branch_name: string;
  city: string;
  state: string;
  owner_name?: string;
  phone?: string;
  email?: string;
  address?: string;
  pincode?: string;
}

interface VariantOption {
  variant_id: number;
  variant_label: string;
  size: string | null;
  color: string | null;
  barcode: string | null;
  branch_price: number;
  current_stock: number;
  hsnCode?: string;
  taxSlab?: string;
  display?: string;
}

interface SourceItem {
  item_id: number;
  item_name: string;
  hsnCode?: string;
  taxSlab?: string;
  unit?: string;
  unit_name?: string;
  variants: VariantOption[];
}

interface CartRow {
  id: number;
  variantId: number;
  itemName: string;
  hsnCode: string;
  barcode: string;
  unit: string;
  quantity: number;
  rate: number;
  taxSlab: string;
  basicAmount: number;
  taxAmount: number;
  netValue: number;
  cgst: number;
  sgst: number;
  igst: number;
}

// ═══════════════════════════════════════════════════════════════════════════
// HELPERS
// ═══════════════════════════════════════════════════════════════════════════
const ITEMS_PAGE_LIMIT = 50;

const safeNum = (val: any): number => {
  if (val === null || val === undefined || val === "") return 0;
  const n = typeof val === "string" ? parseFloat(val) : val;
  return isNaN(n) ? 0 : n;
};
const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const emptyCurrentItem = {
  variantId: 0, itemName: "", hsnCode: "", barcode: "", unit: "",
  quantity: "", rate: 0, taxSlab: "", availableStock: 0, isInterState: false,
  basicAmount: "0.00", taxAmount: "0.00", netValue: "0.00",
  cgst: "0.00", sgst: "0.00", igst: "0.00",
};

function ReadField({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-semibold text-gray-700 dark:text-dark-200">{label}</label>
      <div className="flex h-9 items-center rounded-lg border border-gray-300 bg-gray-50 px-3 text-sm text-gray-700 dark:border-dark-500 dark:bg-dark-800 dark:text-dark-200">
        {value || "—"}
      </div>
    </div>
  );
}

function SectionHeader({ icon: Icon, title }: { icon: React.ComponentType<{ className?: string }>; title: string }) {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold text-primary-600 dark:text-primary-400">
      <Icon className="size-4" /> {title}
    </div>
  );
}

function BranchDetailsCard({ branch }: { branch: FranchiseBranch }) {
  return (
    <div className="bg-primary/5 border border-primary/20 rounded-xl p-5">
      <div className="flex items-center gap-2 mb-4">
        <BuildingOfficeIcon className="size-5 text-primary" />
        <h3 className="text-sm font-semibold text-gray-800 dark:text-dark-100">Destination Branch</h3>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-sm">
        <div>
          <p className="text-xs text-gray-500 dark:text-dark-400">Branch</p>
          <p className="font-semibold text-gray-800 dark:text-dark-100">{branch.branch_name || "-"}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500 dark:text-dark-400">Owner</p>
          <p className="font-medium text-gray-700 dark:text-dark-200">{branch.owner_name || "-"}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500 dark:text-dark-400">Phone</p>
          <p className="font-medium text-gray-700 dark:text-dark-200">{branch.phone || "-"}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500 dark:text-dark-400">Email</p>
          <p className="font-medium text-gray-700 dark:text-dark-200 truncate">{branch.email || "-"}</p>
        </div>
        <div className="sm:col-span-2">
          <p className="text-xs text-gray-500 dark:text-dark-400">Address</p>
          <p className="font-medium text-gray-700 dark:text-dark-200">{branch.address || "-"}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500 dark:text-dark-400">City</p>
          <p className="font-medium text-gray-700 dark:text-dark-200">{branch.city || "-"}</p>
        </div>
        <div>
          <p className="text-xs text-gray-500 dark:text-dark-400">State</p>
          <p className="font-medium text-gray-700 dark:text-dark-200">
            {branch.state || "-"} {branch.pincode ? `— ${branch.pincode}` : ""}
          </p>
        </div>
      </div>
    </div>
  );
}

// ── Item Pick Modal (server-side search + Load More) ───────────────────────
function ItemPickModal({
  isOpen, onClose, onPick, toBranchId, addedVariantIds,
}: {
  isOpen: boolean; onClose: () => void;
  onPick: (item: SourceItem, variant: VariantOption) => void;
  toBranchId: number;
  addedVariantIds: Set<number>;
}) {
  const [query, setQuery] = useState("");
  const [dq, setDq] = useState("");
  const [items, setItems] = useState<SourceItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<number | null>(null);
  const reqIdRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDq(query.trim()), 300);
    return () => clearTimeout(t);
  }, [query]);

  // cursor null = fresh list, otherwise append next batch
  const fetchItems = useCallback(async (search: string, cursor: number | null) => {
    if (!toBranchId) return;
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const params: Record<string, any> = { limit: ITEMS_PAGE_LIMIT };
      if (search) params.query = search;
      if (cursor) params.after_id = cursor;
      const res: any = await Get("pos/b2b-sales/my-branch-items-paged/", params);
      if (reqId !== reqIdRef.current) return;
      const body = res?.data ?? res;
      const rows: SourceItem[] = body?.data || [];
      setItems((prev) => (cursor ? [...prev, ...rows] : rows));
      setHasMore(!!body?.has_more);
      setNextCursor(body?.next_cursor ?? null);
    } catch {
      if (reqId !== reqIdRef.current) return;
      toast.error("Could not load items.");
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, [toBranchId]);

  // modal close → reset everything
  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setDq("");
      setItems([]);
      setHasMore(false);
      setNextCursor(null);
    }
  }, [isOpen]);

  // modal open / search change → fresh first batch
  useEffect(() => {
    if (!isOpen) return;
    fetchItems(dq, null);
  }, [isOpen, dq, fetchItems]);

  const handleLoadMore = () => {
    if (loading || !hasMore || !nextCursor) return;
    fetchItems(dq, nextCursor);
  };

  const loadedCount = items.reduce((s, it) => s + it.variants.length, 0);

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-[210]" onClose={onClose}>
        <TransitionChild as="div"
          enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100"
          leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0"
          className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm dark:bg-black/50"
        />
        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <TransitionChild as={DialogPanel}
              enter="ease-out duration-200" enterFrom="opacity-0 scale-95" enterTo="opacity-100 scale-100"
              leave="ease-in duration-150" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95"
              className="w-full max-w-6xl overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-dark-700"
            >
              <div className="flex items-center justify-between bg-primary px-5 py-4">
                <div>
                  <h3 className="text-base font-bold text-white">Select Item Variant</h3>
                  <p className="mt-0.5 text-xs text-white/70">{loadedCount} loaded</p>
                </div>
                <Button onClick={onClose} variant="flat" isIcon
                  className="size-8 rounded-full text-white hover:bg-white/10">
                  <XMarkIcon className="size-5" />
                </Button>
              </div>
              <div className="border-b border-gray-200 px-5 py-3 dark:border-dark-500">
                <Input value={query} onChange={(e) => setQuery(e.target.value)}
                  prefix={<MagnifyingGlassIcon className="size-4" />}
                  placeholder="Search item, HSN, barcode, size, color…"
                  classNames={{ input: "h-9 text-sm" }} autoFocus />
              </div>
              <div className="max-h-[55vh] overflow-y-auto overflow-x-auto">
                {loading && items.length === 0 ? (
                  <div className="flex items-center justify-center py-16">
                    <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  </div>
                ) : items.length === 0 ? (
                  <div className="py-16 text-center text-sm text-gray-400">
                    {dq ? "No items match your search." : "No items available."}
                  </div>
                ) : (
                  <div className="min-w-full overflow-x-auto">
                    <Table hoverable className="w-full text-left">
                      <THead>
                        <Tr>
                          {["Action", "Item", "Variant", "Size", "Color", "Barcode", "HSN", "GST%", "Price ₹", "Stock"].map((h) => (
                            <Th key={h} className="dark:bg-dark-800 dark:text-dark-100 bg-gray-100 font-semibold text-gray-700 uppercase tracking-wide text-xs whitespace-nowrap">
                              {h}
                            </Th>
                          ))}
                        </Tr>
                      </THead>
                      <TBody>
                        {items.flatMap((item) => item.variants.map((v) => {
                          const inCart = addedVariantIds.has(v.variant_id);
                          return (
                            <Tr key={`${item.item_id}-${v.variant_id}`}
                              className={clsx("dark:border-b-dark-500 border-b border-gray-100", inCart && "opacity-40")}>
                              <Td>
                                {inCart ? (
                                  <Badge color="primary" variant="soft" className="text-xs font-semibold">✓ Added</Badge>
                                ) : (
                                  <Button color="primary" className="h-7 rounded-md px-3 text-xs"
                                    disabled={v.current_stock <= 0}
                                    onClick={() => { onPick(item, v); onClose(); }}>
                                    Select
                                  </Button>
                                )}
                              </Td>
                              <Td className="font-medium text-gray-800 dark:text-dark-100">{item.item_name}</Td>
                              <Td><Badge color="info" variant="soft" className="text-xs">{v.variant_label || v.display || "Default"}</Badge></Td>
                              <Td className="text-gray-600 dark:text-dark-200">{v.size || "—"}</Td>
                              <Td className="text-gray-600 dark:text-dark-200">{v.color || "—"}</Td>
                              <Td className="text-xs text-gray-500">{v.barcode || "—"}</Td>
                              <Td className="text-xs text-gray-500">{v.hsnCode || item.hsnCode || "—"}</Td>
                              <Td className="text-center">
                                <Badge color="info" variant="soft" className="text-xs">{v.taxSlab || item.taxSlab || "0%"}</Badge>
                              </Td>
                              <Td className="tabular-nums text-gray-700">₹{v.branch_price}</Td>
                              <Td className="text-center">
                                <Badge color={v.current_stock > 0 ? "success" : "error"} variant="soft" className="text-xs font-semibold">
                                  {v.current_stock}
                                </Badge>
                              </Td>
                            </Tr>
                          );
                        }))}
                      </TBody>
                    </Table>
                  </div>
                )}
              </div>
              {hasMore && (
                <div className="flex items-center justify-center border-t border-gray-200 px-5 py-3 dark:border-dark-500">
                  <Button variant="outlined" className="h-8 gap-2 px-6 text-xs"
                    disabled={loading} onClick={handleLoadMore}>
                    {loading ? (
                      <><span className="size-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent" />Loading...</>
                    ) : (
                      "Load More"
                    )}
                  </Button>
                </div>
              )}
              <div className="flex justify-end border-t border-gray-200 px-5 py-3 dark:border-dark-500">
                <Button variant="outlined" className="px-6" onClick={onClose}>Close</Button>
              </div>
            </TransitionChild>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}

// ── Hold List Modal ────────────────────────────────────────────────────────
function HoldListModal({
  isOpen, holds, onClose, onResume, onDelete, formatTime,
}: {
  isOpen: boolean;
  holds: HeldSale[];
  onClose: () => void;
  onResume: (h: HeldSale) => void;
  onDelete: (holdId: string) => void;
  formatTime: (iso: string) => string;
}) {
  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-[210]" onClose={onClose}>
        <TransitionChild as="div"
          enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100"
          leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0"
          className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm dark:bg-black/50" />
        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <TransitionChild as={DialogPanel}
              enter="ease-out duration-200" enterFrom="opacity-0 scale-95" enterTo="opacity-100 scale-100"
              leave="ease-in duration-150" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95"
              className="w-full max-w-3xl overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-dark-700">
              <div className="flex items-center justify-between bg-primary px-5 py-4">
                <div>
                  <h3 className="text-base font-bold text-white flex items-center gap-2">
                    <ClipboardDocumentListIcon className="size-5" /> Held Sales ({holds.length})
                  </h3>
                  <p className="mt-0.5 text-xs text-white/70">Resume a draft or delete it</p>
                </div>
                <Button onClick={onClose} variant="flat" isIcon
                  className="size-8 rounded-full text-white hover:bg-white/10">
                  <XMarkIcon className="size-5" />
                </Button>
              </div>
              <div className="max-h-[65vh] overflow-y-auto p-5">
                {holds.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-gray-400">
                    <PauseIcon className="mb-3 size-12 text-gray-200 dark:text-dark-600" />
                    <p className="text-base">No held sales yet</p>
                    <p className="mt-1 text-xs">Add items and click <b>Hold</b> to save a draft</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {holds.map((h) => (
                      <div key={h.holdId}
                        className="rounded-xl border border-gray-200 bg-gray-50 p-4 transition hover:border-primary/40 hover:shadow-md dark:border-dark-500 dark:bg-dark-800">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-[200px] flex-1">
                            <div className="mb-1 flex items-center gap-2">
                              <BuildingOfficeIcon className="size-4 text-primary-500" />
                              <span className="font-semibold text-gray-800 dark:text-dark-100">{h.toBranchName}</span>
                              <Badge color="info" variant="soft" className="text-xs">
                                {h.cart.length} item{h.cart.length > 1 ? "s" : ""}
                              </Badge>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500 dark:text-dark-300">
                              <span className="flex items-center gap-1">
                                <ClockIcon className="size-3" /> {formatTime(h.heldAt)}
                              </span>
                              <span>Date: {h.saleDate}</span>
                              {h.note && <span className="max-w-[200px] truncate italic">"{h.note}"</span>}
                            </div>
                          </div>
                          <div className="flex gap-2">
                            <Button color="primary" className="h-8 gap-1.5 rounded-lg px-3 text-xs" onClick={() => onResume(h)}>
                              <PlayIcon className="size-3.5" /> Resume
                            </Button>
                            <Button isIcon variant="flat" className="size-8 rounded-full text-error-500 hover:bg-error-50"
                              onClick={() => onDelete(h.holdId)} title="Delete hold">
                              <TrashIcon className="size-4" />
                            </Button>
                          </div>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-gray-200 pt-3 dark:border-dark-600">
                          {h.cart.slice(0, 5).map((it, i) => (
                            <span key={i} className="rounded border border-gray-200 bg-white px-2 py-0.5 text-[11px] text-gray-600 dark:border-dark-600 dark:bg-dark-700 dark:text-dark-200">
                              {it.itemName} × {it.quantity}
                            </span>
                          ))}
                          {h.cart.length > 5 && (
                            <span className="px-2 py-0.5 text-[11px] text-gray-500 dark:text-dark-400">
                              +{h.cart.length - 5} more
                            </span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex justify-end border-t border-gray-200 px-5 py-3 dark:border-dark-500">
                <Button variant="outlined" className="px-6" onClick={onClose}>Close</Button>
              </div>
            </TransitionChild>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}

// ── Inline Barcode Scanner (backend exact-match + camera scan) ─────────────
function InlineBarcodeScanner({
  toBranchId, onItemFound,
}: {
  toBranchId: number;
  onItemFound: (item: SourceItem, variant: VariantOption) => void;
}) {
  const [barcodeValue, setBarcodeValue] = useState("");
  const [scanning, setScanning] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const focusInput = () => {
    setTimeout(() => wrapRef.current?.querySelector<HTMLInputElement>("input")?.focus(), 50);
  };

  useEffect(() => {
    const t = setTimeout(
      () => wrapRef.current?.querySelector<HTMLInputElement>("input")?.focus(),
      300,
    );
    return () => clearTimeout(t);
  }, []);

  const handleBarcodeSearch = async (barcode: string) => {
    const trimmed = barcode.trim();
    if (!trimmed) return;
    if (!toBranchId) {
      toast.error("Please select destination branch first.");
      setBarcodeValue("");
      focusInput();
      return;
    }
    setScanning(true);
    try {
      const res: any = await Get("pos/b2b-sales/my-branch-items-paged/", { barcode: trimmed, limit: 5 });
      const body = res?.data ?? res;
      const rows: SourceItem[] = body?.data || [];

      let foundItem: SourceItem | null = null;
      let foundVariant: VariantOption | null = null;
      for (const it of rows) {
        const v = (it.variants || []).find(
          (x) => x.barcode && x.barcode.toLowerCase() === trimmed.toLowerCase(),
        );
        if (v) { foundItem = it; foundVariant = v; break; }
      }

      if (!foundItem || !foundVariant) {
        toast.error(`No in-stock item found with barcode "${trimmed}".`);
      } else if ((foundVariant.current_stock || 0) <= 0) {
        toast.error(`Item "${foundItem.item_name}" is out of stock.`);
      } else {
        onItemFound(foundItem, foundVariant);
        toast.success(`✓ Item selected: ${foundItem.item_name}`);
      }
    } catch {
      toast.error("Barcode search failed. Please try again.");
    } finally {
      setBarcodeValue("");
      setScanning(false);
      focusInput();
    }
  };

  const handleCameraScan = async () => {
    try {
      const v = await scanBarcodeWithCamera();
      if (v) await handleBarcodeSearch(v);
    } catch (e: any) {
      if (!/cancel/i.test(String(e?.message || e))) toast.error(e?.message || "Camera scan failed");
    }
  };

  return (
    <div ref={wrapRef} className="flex items-center gap-2">
      <Input
        value={barcodeValue}
        onChange={(e) => setBarcodeValue(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleBarcodeSearch(barcodeValue); } }}
        placeholder="Scan barcode..."
        disabled={scanning}
        prefix={<QrCodeIcon className="size-4" />}
        classNames={{ input: "h-9 w-56 text-sm" }}
      />
      {scanning && (
        <div className="size-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      )}
      {isNativeApp() && (
        <Button isIcon variant="outlined" className="size-9 rounded-lg"
          title="Scan with camera" disabled={scanning} onClick={handleCameraScan}>
          <CameraIcon className="size-4" />
        </Button>
      )}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════════════════
// MAIN PAGE
// ═══════════════════════════════════════════════════════════════════════════
export default function CreateB2BSalesPage() {
  const navigate = useNavigate();
  const today = new Date().toISOString().split("T")[0];

  const [saleNo, setSaleNo] = useState("Loading…");
  const [saleDate, setSaleDate] = useState(today);
  const [note, setNote] = useState("");
  const [creating, setCreating] = useState(false);

  const [branches, setBranches] = useState<FranchiseBranch[]>([]);
  const [selectedBranch, setSelectedBranch] = useState<any>(null);
  const [branchDetails, setBranchDetails] = useState<FranchiseBranch | null>(null);
  const [branchesLoading, setBranchesLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [cart, setCart] = useState<CartRow[]>([]);
  const [idCounter, setIdCounter] = useState(1);

  const [holds, setHolds] = useState<HeldSale[]>([]);
  const [showHoldListModal, setShowHoldListModal] = useState(false);

  const [currentItem, setCurrentItem] = useState({ ...emptyCurrentItem });
  const [currentItemErrors, setCurrentItemErrors] = useState<Record<string, string>>({});

  useEffect(() => { setHolds(loadHolds()); }, []);

  useEffect(() => {
    Get("pos/b2b-sales/next-number/")
      .then((res: any) => { if (res?.data?.success) setSaleNo(res.data.sale_no); })
      .catch(() => setSaleNo("—"));
  }, []);

  useEffect(() => {
    setBranchesLoading(true);
    Get("pos/b2b-sales/franchise-branches/")
      .then((res: any) => setBranches(res?.data?.data || []))
      .catch(() => toast.error("Failed to load franchise branches"))
      .finally(() => setBranchesLoading(false));
  }, []);

  useEffect(() => {
    if (selectedBranch) {
      setBranchDetails(branches.find((b) => b.id === selectedBranch.value) || null);
    } else setBranchDetails(null);
  }, [selectedBranch, branches]);

  // ── STEP 1: server se sirf intra-state / inter-state flag lo ──
  useEffect(() => {
    if (!currentItem.variantId || !selectedBranch?.value) {
      setCurrentItem((prev) => ({
        ...prev,
        basicAmount: "0.00", taxAmount: "0.00", netValue: "0.00",
        cgst: "0.00", sgst: "0.00", igst: "0.00",
      }));
      return;
    }
    const fetchTaxType = async () => {
      try {
        const res: any = await Post("pos/b2b-sales/item-tax/", {
          from_variant_id: currentItem.variantId,
          to_branch_id: selectedBranch.value,
          quantity: 1,
        });
        const d = res?.data;
        const isInterState = !(Number(d?.cgst) > 0 || Number(d?.sgst) > 0);
        setCurrentItem((prev) => ({ ...prev, isInterState }));
      } catch (e) { console.error("Failed to determine CGST/SGST vs IGST for this branch", e); }
    };
    fetchTaxType();
  }, [currentItem.variantId, selectedBranch?.value]);

  // ── STEP 2: local money calculation (rate editable) ──
  //   net = rate × qty ; tax = net × taxSlab% / 100 ; basic = net − tax
  useEffect(() => {
    if (!currentItem.variantId || !selectedBranch?.value) return;
    const qty = Number(currentItem.quantity) || 0;
    const rate = Number(currentItem.rate) || 0;
    const taxPercent = parseFloat(currentItem.taxSlab) || 0;

    const net = qty * rate;
    const tax = (net * taxPercent) / 100;
    const basic = net - tax;

    let cgst = "0.00";
    let sgst = "0.00";
    let igst = "0.00";
    if (currentItem.isInterState) {
      igst = tax.toFixed(2);
    } else {
      cgst = (tax / 2).toFixed(2);
      sgst = (tax / 2).toFixed(2);
    }

    setCurrentItem((prev) => ({
      ...prev,
      basicAmount: basic.toFixed(2),
      taxAmount: tax.toFixed(2),
      netValue: net.toFixed(2),
      cgst, sgst, igst,
    }));
  }, [currentItem.quantity, currentItem.rate, currentItem.taxSlab, currentItem.isInterState, currentItem.variantId, selectedBranch?.value]);

  const branchOptions = useMemo(
    () => branches.map((b) => ({ value: b.id, label: `${b.branch_name}${b.city ? ` — ${b.city}` : ""}` })),
    [branches],
  );

  const totals = useMemo(() => {
    const totalBasic = cart.reduce((s, it) => s + safeNum(it.basicAmount), 0);
    const totalTax = cart.reduce((s, it) => s + safeNum(it.taxAmount), 0);
    const totalNet = cart.reduce((s, it) => s + safeNum(it.netValue), 0);
    const totalCgst = cart.reduce((s, it) => s + safeNum(it.cgst), 0);
    const totalSgst = cart.reduce((s, it) => s + safeNum(it.sgst), 0);
    const totalIgst = cart.reduce((s, it) => s + safeNum(it.igst), 0);
    return {
      totalBasic: round2(totalBasic), totalTax: round2(totalTax), totalNet: round2(totalNet),
      totalCgst: round2(totalCgst), totalSgst: round2(totalSgst), totalIgst: round2(totalIgst),
    };
  }, [cart]);

  const applyItemToForm = (item: SourceItem, variant: VariantOption) => {
    setCurrentItem({
      ...emptyCurrentItem,
      variantId: variant.variant_id,
      itemName: item.item_name,
      hsnCode: variant.hsnCode || item.hsnCode || "",
      barcode: variant.barcode || "",
      unit: item.unit || "pc",
      quantity: "1",
      rate: variant.branch_price,
      taxSlab: variant.taxSlab || item.taxSlab || "0",
      availableStock: variant.current_stock,
    });
    setCurrentItemErrors({});
  };

  // Barcode se item mila → form me bharo aur cursor Qty me le jao
  const handleBarcodeItemFound = (item: SourceItem, variant: VariantOption) => {
    applyItemToForm(item, variant);
    setTimeout(() => {
      document.querySelector<HTMLInputElement>('[data-qty-wrap="true"] input')?.focus();
    }, 150);
  };

  const handleAddItem = () => {
    const errors: Record<string, string> = {};
    if (!selectedBranch?.value) { toast.error("Please select destination branch first."); return; }
    if (!currentItem.variantId) errors.variantId = "Please select an item";
    if (!currentItem.quantity || Number(currentItem.quantity) <= 0) errors.quantity = "Please enter valid quantity";
    if (Number(currentItem.quantity) > currentItem.availableStock) errors.quantity = `Max available: ${currentItem.availableStock}`;
    if (!currentItem.rate || Number(currentItem.rate) <= 0) errors.rate = "Please enter valid rate";
    if (Object.keys(errors).length > 0) { setCurrentItemErrors(errors); return; }
    setCurrentItemErrors({});

    setCart((prev) => [
      ...prev,
      {
        id: idCounter,
        variantId: currentItem.variantId,
        itemName: currentItem.itemName,
        hsnCode: currentItem.hsnCode,
        barcode: currentItem.barcode,
        unit: currentItem.unit,
        quantity: Number(currentItem.quantity),
        rate: Number(currentItem.rate),
        taxSlab: currentItem.taxSlab,
        basicAmount: Number(currentItem.basicAmount),
        taxAmount: Number(currentItem.taxAmount),
        netValue: Number(currentItem.netValue),
        cgst: Number(currentItem.cgst),
        sgst: Number(currentItem.sgst),
        igst: Number(currentItem.igst),
      },
    ]);
    setIdCounter((p) => p + 1);
    setCurrentItem({ ...emptyCurrentItem });
    setCurrentItemErrors({});
    toast.success("Item added.");
  };

  const handleDeleteItem = (id: number) => setCart((prev) => prev.filter((i) => i.id !== id));
  const handleClearAll = () => { setCart([]); setIdCounter(1); };

  // ── Hold handlers ──────────────────────────────────────────────────────
  const handleHold = () => {
    if (!selectedBranch?.value) { toast.error("Select destination branch before holding."); return; }
    if (cart.length === 0) { toast.error("Add at least one item before holding."); return; }

    const newHold: HeldSale = {
      holdId: `HOLD-${Date.now()}`,
      heldAt: new Date().toISOString(),
      saleDate,
      toBranchId: selectedBranch.value,
      toBranchName: selectedBranch.label,
      note: note || "",
      cart,
    };
    const updated = [newHold, ...holds];
    setHolds(updated);
    saveHolds(updated);
    setCart([]);
    setIdCounter(1);
    setNote("");
    setSelectedBranch(null);
    setCurrentItem({ ...emptyCurrentItem });
    setCurrentItemErrors({});
    toast.success("Sale held. Find it in Hold List.");
    setShowHoldListModal(true);
  };

  const handleResumeHold = (hold: HeldSale) => {
    const opt = branchOptions.find((b) => b.value === hold.toBranchId);
    if (opt) setSelectedBranch(opt);
    setSaleDate(hold.saleDate);
    setNote(hold.note || "");
    const restored = hold.cart.map((it, idx) => ({ ...it, id: idx + 1 }));
    setCart(restored);
    setIdCounter(restored.length + 1);
    const updated = holds.filter((h) => h.holdId !== hold.holdId);
    setHolds(updated);
    saveHolds(updated);
    setShowHoldListModal(false);
    toast.success("Held sale resumed.");
  };

  const handleDeleteHold = (holdId: string) => {
    const updated = holds.filter((h) => h.holdId !== holdId);
    setHolds(updated);
    saveHolds(updated);
    toast.success("Hold removed.");
  };

  const formatHoldTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleString("en-IN", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit",
      });
    } catch { return iso; }
  };

  const handleSubmit = async () => {
    if (cart.length === 0) { toast.error("At least one item required."); return; }
    if (!selectedBranch?.value) { toast.error("Select destination branch."); return; }
    const payload = {
      to_branch_id: selectedBranch.value,
      sale_date: saleDate,
      note: note || "",
      items: cart.map((it) => ({
        from_variant_id: it.variantId,
        quantity: it.quantity,
        rate: it.rate,
      })),
    };
    setCreating(true);
    try {
      const res: any = await Post("pos/b2b-sales/", payload);
      if (res?.data?.success) {
        toast.success(res.data.message || "B2B Sale created.");
        navigate("/b2bsales");
      } else {
        toast.error(res?.data?.message || "Error saving B2B sale.");
      }
    } catch (err: any) {
      const errs = err?.response?.data?.errors;
      const msg = Array.isArray(errs) ? errs.join(", ") : (err?.response?.data?.message || "Error saving B2B sale.");
      toast.error(msg);
    } finally {
      setCreating(false);
    }
  };

  const addedVariantIds = useMemo(() => new Set(cart.map((c) => c.variantId)), [cart]);

  return (
    <Page title="Create B2B Sale">
      <div className="transition-content w-full pb-8 space-y-4">
        {/* Header */}
        <div className="px-(--margin-x) flex flex-wrap items-center justify-between gap-4 pt-4 pb-2">
          <div className="flex items-center gap-3">
            <Button variant="outlined" className="h-8 gap-2 rounded-md px-3 text-sm"
              onClick={() => navigate("/b2bsales")}>
              <ArrowLeftIcon className="size-4" /> Back
            </Button>
            <div>
              <h2 className="text-xl font-medium tracking-wide text-gray-800 dark:text-dark-50">Create B2B Sale</h2>
              <p className="mt-0.5 text-sm text-gray-500 dark:text-dark-300">Superadmin → Franchise branch stock transfer</p>
            </div>
          </div>
          <Button variant="outlined" className="relative h-8 gap-2 rounded-md px-3 text-sm"
            onClick={() => setShowHoldListModal(true)}>
            <ClipboardDocumentListIcon className="size-4" /> Hold List
            {holds.length > 0 && (
              <span className="absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-error-500 px-1 text-[10px] font-bold text-white">
                {holds.length}
              </span>
            )}
          </Button>
        </div>

        {/* Sale details */}
        <div className="px-(--margin-x)">
          <Card skin="bordered" className="p-4">
            <SectionHeader icon={DocumentCheckIcon} title="Sale Details" />
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-gray-700 dark:text-dark-200">Sale Date</label>
                <DatePicker value={saleDate} onChange={setSaleDate} className="h-9 w-full" />
              </div>
              <ReadField label="Sale No." value={saleNo} />
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-gray-700 dark:text-dark-200">To Branch (Franchise)</label>
                <Combobox data={branchOptions} displayField="label" searchFields={["label"]}
                  value={selectedBranch} onChange={setSelectedBranch} placeholder="Select Franchise Branch" />
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-gray-700 dark:text-dark-200">Note</label>
                <Textarea value={note} onChange={(e: any) => setNote(e.target.value)} placeholder="Optional notes..." rows={1} className="h-9" />
              </div>
            </div>
          </Card>
        </div>

        {branchDetails && (
          <div className="px-(--margin-x)"><BranchDetailsCard branch={branchDetails} /></div>
        )}

        {/* Item entry */}
        <div className="px-(--margin-x)">
          <Card skin="bordered" className="p-4">
            <SectionHeader icon={CubeIcon} title="Item Entry" />
            {currentItem.itemName && (
              <div className="mt-2 text-sm text-success-600 dark:text-success-400">
                — {currentItem.itemName} (Stock: {currentItem.availableStock})
              </div>
            )}
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-8 gap-2 items-end">
              <div>
                <Button color="primary" className="w-full h-9" disabled={!selectedBranch?.value}
                  onClick={() => setModalOpen(true)}>
                  <MagnifyingGlassIcon className="size-4" /> Select
                </Button>
                {currentItemErrors.variantId && <p className="text-xs text-error-600 mt-1">{currentItemErrors.variantId}</p>}
              </div>
              <ReadField label="HSN" value={currentItem.hsnCode} />
              <div data-qty-wrap="true">
                <label className="mb-1.5 block text-sm font-semibold text-gray-700 dark:text-dark-200">Qty</label>
                <Input type="number" value={currentItem.quantity}
                  onChange={(e) => {
                    setCurrentItem((prev) => ({ ...prev, quantity: e.target.value }));
                    if (currentItemErrors.quantity) setCurrentItemErrors((prev) => { const n = { ...prev }; delete n.quantity; return n; });
                  }}
                  placeholder="0"
                  classNames={{ input: clsx("h-9", currentItemErrors.quantity && "border-error-500") }} />
                {currentItemErrors.quantity && <p className="text-xs text-error-600 mt-1">{currentItemErrors.quantity}</p>}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-gray-700 dark:text-dark-200">Rate</label>
                <Input type="number" step="0.01" min="0" value={currentItem.rate}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCurrentItem((prev) => ({ ...prev, rate: val === "" ? 0 : Number(val) }));
                    if (currentItemErrors.rate) setCurrentItemErrors((prev) => { const n = { ...prev }; delete n.rate; return n; });
                  }}
                  placeholder="0.00"
                  classNames={{ input: clsx("h-9", currentItemErrors.rate && "border-error-500") }} />
                {currentItemErrors.rate && <p className="text-xs text-error-600 mt-1">{currentItemErrors.rate}</p>}
              </div>
              <ReadField label="Unit" value={currentItem.unit} />
              <ReadField label="Tax%" value={`${currentItem.taxSlab}%`} />
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-gray-700 dark:text-dark-200">Net</label>
                <div className="flex h-9 items-center rounded-lg border border-gray-300 bg-gray-50 px-3 text-sm font-bold text-primary-600 dark:border-dark-500 dark:bg-dark-800 dark:text-primary-400">
                  {currentItem.netValue}
                </div>
              </div>
              <Button color="primary" className="h-9" onClick={handleAddItem}>
                <CheckCircleIcon className="size-4" /> Add
              </Button>
            </div>
          </Card>
        </div>

        {/* Items table + barcode */}
        <div className="px-(--margin-x)">
          <Card skin="bordered" className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-gray-50 px-4 py-3 dark:border-dark-500 dark:bg-dark-800">
              <div className="flex items-center gap-2">
                <CubeIcon className="size-4 text-primary-500" />
                <span className="text-sm font-bold text-gray-800 dark:text-dark-100">Items</span>
                {cart.length > 0 && <Badge color="primary" className="text-xs font-bold">{cart.length}</Badge>}
              </div>
              <InlineBarcodeScanner
                toBranchId={selectedBranch?.value || 0}
                onItemFound={handleBarcodeItemFound}
              />
            </div>
            <div className="max-h-[320px] overflow-y-auto">
              <Table hoverable className="w-full text-left">
                <THead className="sticky top-0 z-10">
                  <Tr>
                    {["#", "Item", "HSN", "Qty", "Rate", "Unit", "Tax%", "Basic", "Tax Amt", "Net", "Action"].map((h) => (
                      <Th key={h} className="dark:bg-dark-800 dark:text-dark-100 bg-gray-100 font-semibold text-gray-700 uppercase tracking-wide text-xs whitespace-nowrap">
                        {h}
                      </Th>
                    ))}
                  </Tr>
                </THead>
                <TBody>
                  {cart.length === 0 ? (
                    <Tr>
                      <Td colSpan={11} className="text-center py-10 text-sm text-gray-400 dark:text-dark-400">
                        <CubeIcon className="mx-auto mb-2 size-8 opacity-30" />
                        No items added yet
                      </Td>
                    </Tr>
                  ) : cart.map((item, idx) => (
                    <Tr key={item.id} className="dark:border-b-dark-500 border-b border-gray-100">
                      <Td className="text-gray-400">{idx + 1}</Td>
                      <Td className="font-medium text-gray-800 dark:text-dark-100">{item.itemName}</Td>
                      <Td className="text-xs text-gray-500">{item.hsnCode}</Td>
                      <Td>{item.quantity}</Td>
                      <Td>₹{item.rate.toFixed(2)}</Td>
                      <Td>{item.unit}</Td>
                      <Td>{item.taxSlab}%</Td>
                      <Td>₹{item.basicAmount.toFixed(2)}</Td>
                      <Td>₹{item.taxAmount.toFixed(2)}</Td>
                      <Td className="font-bold">₹{item.netValue.toFixed(2)}</Td>
                      <Td>
                        <Button isIcon variant="flat" className="size-8 rounded-full" onClick={() => handleDeleteItem(item.id)}>
                          <TrashIcon className="size-4 text-error-600" />
                        </Button>
                      </Td>
                    </Tr>
                  ))}
                </TBody>
              </Table>
            </div>
            {cart.length > 0 && (
              <div className="border-t border-gray-200 dark:border-dark-500 bg-gray-50 dark:bg-dark-800 px-4 py-2 flex justify-end gap-4 text-sm font-semibold">
                <span>Total Basic: ₹{totals.totalBasic.toFixed(2)}</span>
                <span>Total Tax: ₹{totals.totalTax.toFixed(2)}</span>
                <span className="text-primary-600 dark:text-primary-400">Total Net: ₹{totals.totalNet.toFixed(2)}</span>
              </div>
            )}
          </Card>
        </div>

        {/* GST summary */}
        {cart.length > 0 && (
          <div className="px-(--margin-x)">
            <div className="bg-primary/5 border border-primary/20 rounded-xl p-6">
              <div className="flex items-center gap-2 mb-4">
                <InformationCircleIcon className="size-5 text-primary" />
                <h3 className="text-sm font-semibold text-gray-800 dark:text-dark-100">GST Summary</h3>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between py-1.5 border-b border-primary/10">
                  <span className="text-gray-600 dark:text-dark-400">Total Basic</span>
                  <span className="font-medium text-gray-800 dark:text-dark-100">₹ {totals.totalBasic.toFixed(2)}</span>
                </div>
                {totals.totalCgst > 0 || totals.totalSgst > 0 ? (
                  <>
                    <div className="flex justify-between py-1.5 border-b border-primary/10">
                      <span className="text-gray-600 dark:text-dark-400">CGST</span>
                      <span className="font-medium text-gray-800 dark:text-dark-100">₹ {totals.totalCgst.toFixed(2)}</span>
                    </div>
                    <div className="flex justify-between py-1.5 border-b border-primary/10">
                      <span className="text-gray-600 dark:text-dark-400">SGST</span>
                      <span className="font-medium text-gray-800 dark:text-dark-100">₹ {totals.totalSgst.toFixed(2)}</span>
                    </div>
                  </>
                ) : totals.totalIgst > 0 ? (
                  <div className="flex justify-between py-1.5 border-b border-primary/10">
                    <span className="text-gray-600 dark:text-dark-400">IGST</span>
                    <span className="font-medium text-gray-800 dark:text-dark-100">₹ {totals.totalIgst.toFixed(2)}</span>
                  </div>
                ) : null}
                <div className="flex justify-between pt-2 text-base font-bold border-t-2 border-primary/20">
                  <span className="text-gray-800 dark:text-dark-100">Total Tax</span>
                  <span className="text-primary">₹ {totals.totalTax.toFixed(2)}</span>
                </div>
                <div className="flex justify-between pt-2 text-base font-bold">
                  <span className="text-gray-800 dark:text-dark-100">Net Total</span>
                  <span className="text-primary">₹ {totals.totalNet.toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Actions */}
        <div className="px-(--margin-x) flex flex-wrap gap-3 justify-end">
          <Button variant="outlined" color="error" onClick={handleClearAll}>
            <TrashIcon className="size-4" /> Clear
          </Button>
          <Button variant="outlined"
            className="gap-1.5 border-amber-300 text-amber-600 hover:bg-amber-50 dark:border-amber-700 dark:text-amber-400"
            onClick={handleHold}
            disabled={cart.length === 0 || !selectedBranch?.value}>
            <PauseIcon className="size-4" /> Hold
          </Button>
          <Button color="primary" onClick={handleSubmit} disabled={creating}>
            <CheckCircleIcon className="size-4" /> {creating ? "Saving..." : "Save B2B Sale"}
          </Button>
        </div>

        <ItemPickModal
          isOpen={modalOpen}
          onClose={() => setModalOpen(false)}
          onPick={applyItemToForm}
          toBranchId={selectedBranch?.value || 0}
          addedVariantIds={addedVariantIds}
        />

        <HoldListModal
          isOpen={showHoldListModal}
          holds={holds}
          onClose={() => setShowHoldListModal(false)}
          onResume={handleResumeHold}
          onDelete={handleDeleteHold}
          formatTime={formatHoldTime}
        />
      </div>
    </Page>
  );
}