// src/app/pages/purchase-master/new.tsx(theme)
// ADDED from non-theme PurchaseEntry:
//  - Item modal: server-side search (limit 50) + local instant filter + cache + "Load more" (no more loading ALL items)
//  - Barcode scanner: server exact barcode lookup + camera scan + auto focus (barcode box / qty) after scan
//  - Branch-type based variant columns in modal
//  - Editable HSN, unit validation, account balance check (account-check) before save
//  - extractErrorMessage + network error handling, tax account names in Payment Summary
//  - Modal refreshes after barcode save, Cancel button route fixed
import {
  Dialog, DialogPanel, Transition, TransitionChild,
} from "@headlessui/react";
import {
  ArrowLeftIcon, BanknotesIcon, BuildingLibraryIcon,
  CalendarDaysIcon, CameraIcon, CheckCircleIcon, CubeIcon,
  DocumentTextIcon, MagnifyingGlassIcon,
  PlusIcon, QrCodeIcon, TrashIcon, TruckIcon, XMarkIcon,
} from "@heroicons/react/24/outline";
import clsx from "clsx";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";

import { Page } from "@/components/shared/Page";
import { Badge, Button, Input } from "@/components/ui";
import { Listbox } from "@/components/shared/form/StyledListbox";
import { DatePicker } from "@/components/shared/form/DatePicker";
import { Get, Post, Put } from "@/ApiHelper";
import { useBranchLocationCheck } from "@/hooks/useBranchLocationCheck";
import { useAuthContext } from "@/app/contexts/auth/context";
import { usePermission } from "@/hooks/usePermissions";
import { useTaxAccounts } from "@/hooks/useTaxAccounts";
import { isNativeApp, scanBarcodeWithCamera } from "@/utils/cameraBarcodeScanner";

const MODAL_LIMIT = 50;
const SEARCH_DEBOUNCE_MS = 120;

const VARIANT_BY_BRANCH: Record<string, string[]> = {
  fashion: ["size", "color"],
  electronics: ["size", "color", "srno", "warrantydate"],
  mart: ["size"],
};
const VARIANT_LABELS: Record<string, string> = {
  size: "Size", color: "Color", srno: "Sr No", warrantydate: "Warranty",
};

const round2 = (val: any): number => {
  const n = Number(val);
  if (isNaN(n)) return 0;
  return Math.round((n + Number.EPSILON) * 100) / 100;
};

// Backend se aane wala koi bhi error shape ho, usme se readable message nikalta hai
const extractErrorMessage = (data: any): string => {
  if (!data) return "Something went wrong. Please try again.";
  if (typeof data === "string") return data;
  if (Array.isArray(data) && data.length > 0) return String(data[0]);
  if (data.non_field_errors?.length) return String(data.non_field_errors[0]);
  if (data.detail) return String(data.detail);
  if (data.error) return String(data.error);
  if (data.alert_message) return String(data.alert_message);
  const firstKey = Object.keys(data)[0];
  if (firstKey) {
    const val = data[firstKey];
    if (Array.isArray(val) && val.length > 0) return `${firstKey}: ${val[0]}`;
    if (typeof val === "string") return `${firstKey}: ${val}`;
  }
  return "Something went wrong. Please try again.";
};

type Terms = "Credit" | "Cash" | "Bank";

interface AccountOption { id: number; label: string; }
interface ModalItem {
  id: number;
  itemId: number;
  itemName: string;
  hsnCode: string;
  purchasePrice: number;
  unit: string;
  unit_supports_fractional: boolean;
  taxSlab: string;
  barcode: string;
  size: string;
  color: string;
  srno: string;
  warrantydate: string;
}

interface AddedItem {
  uid: number;
  itemId: number;
  variantId: number;
  itemName: string;
  hsnCode: string;
  quantity: number;
  altQuantity: number;
  price: number;
  unit: string;
  discountPercent: number;
  basicAmount: number;
  discountAmount: number;
  taxAmount: number;
  cgst: number;
  sgst: number;
  igst: number;
  netValue: number;
  taxSlab: string;
  barcode: string;
}

interface FormValues {
  date: string;
  terms: AccountOption | null;
  account: AccountOption | null;
  partyName: AccountOption | null;
  purchaseBillNo: string;
  billNo: string;
  dueDate: string;
  narration: string;
  freightCharge: string;
  otherExpense: string;
  roundAmount: string;
  curHsn: string;
  curQty: string;
  curAltQty: string;
  curPrice: string;
  curDiscount: string;
}

const TERMS_OPTIONS: AccountOption[] = [
  { id: 1, label: "Credit" },
  { id: 2, label: "Cash" },
  { id: 3, label: "Bank" },
];

const today = new Date().toISOString().split("T")[0];

const mapModalItem = (r: any): ModalItem => ({
  id: Number(r.id ?? 0),
  itemId: Number(r.itemId ?? r.item_id ?? 0),
  itemName: String(r.itemName ?? r.item_name ?? ""),
  hsnCode: String(r.hsnCode ?? r.hsn_code ?? ""),
  purchasePrice: Number(r.purchasePrice ?? r.purchase_price ?? r.per_unit_price ?? 0),
  unit: String(r.unit ?? ""),
  unit_supports_fractional: Boolean(r.unit_supports_fractional),
  taxSlab: String(r.taxSlab ?? r.tax_slab ?? "0"),
  barcode: String(r.barcode ?? ""),
  size: String(r.size ?? "") === "-" ? "" : String(r.size ?? ""),
  color: String(r.color ?? "") === "-" ? "" : String(r.color ?? ""),
  srno: String(r.srno ?? "") === "-" ? "" : String(r.srno ?? ""),
  warrantydate: String(r.warrantydate ?? "") === "-" ? "" : String(r.warrantydate ?? ""),
});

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

// ── Barcode scanner bar (server exact lookup + camera) ────────────────────
function BarcodeScannerBar({
  disabled, onItemFound,
}: {
  disabled: boolean;
  onItemFound: (item: ModalItem) => void;
}) {
  const [value, setValue] = useState("");
  const [scanning, setScanning] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 300);
    return () => clearTimeout(t);
  }, []);

  const handleScan = async (raw: string) => {
    const code = raw.trim();
    if (!code) return;
    if (disabled) {
      toast.error("Select Party Name first.");
      setValue("");
      inputRef.current?.focus();
      return;
    }
    setScanning(true);
    try {
      const res: any = await Get("pos/purchse-item-search/", { barcode: code });
      const body = res?.data ?? res;
      const row = Array.isArray(body) ? body[0] : null;
      if (!row) {
        toast.error(`No item found with barcode "${code}".`);
        return;
      }
      const item = mapModalItem(row);
      onItemFound(item);
      toast.success(`Item selected: ${item.itemName}`);
    } catch {
      toast.error("Barcode search failed. Please try again.");
    } finally {
      setValue("");
      setScanning(false);
      inputRef.current?.focus();
    }
  };

  const handleCameraScan = async () => {
    try {
      const v = await scanBarcodeWithCamera();
      if (v) await handleScan(v);
    } catch (e: any) {
      if (!/cancel/i.test(String(e?.message || e))) toast.error(e?.message || "Camera scan failed.");
    }
  };

  return (
    <div className="flex items-center gap-1.5">
      <div className="flex-1">
        <div className="flex gap-1.5">
          <input
            ref={inputRef}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleScan(value); } }}
            placeholder="Scan barcode here — keep cursor in this field"
            disabled={scanning}
            autoComplete="off"
            className="h-7 flex-1 rounded border border-primary/30 bg-white px-2.5 font-mono text-xs focus:border-primary focus:outline-none focus:ring-1 focus:ring-primary/30 dark:bg-dark-800 dark:text-dark-100"
          />
          <Button type="button" color="primary" className="h-7 gap-1 rounded px-2.5 text-xs"
            disabled={scanning || !value.trim() || disabled} onClick={() => handleScan(value)}>
            {scanning
              ? <span className="size-3 animate-spin rounded-full border-2 border-white border-t-transparent" />
              : <QrCodeIcon className="size-3.5" />}
          </Button>
          {isNativeApp() && (
            <Button type="button" isIcon variant="outlined" className="size-7 rounded"
              title="Scan with camera" disabled={scanning} onClick={handleCameraScan}>
              <CameraIcon className="size-3.5" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Barcode generate/save box ─────────────────────────────────────────────
function BarcodeGenerateBox({
  mode, value, saved, isGenerating, isSaving,
  onModeChange, onValueChange, onGenerate, onSave,
}: {
  mode: "manual" | "autogenerate";
  value: string;
  saved: boolean;
  isGenerating: boolean;
  isSaving: boolean;
  onModeChange: (m: "manual" | "autogenerate") => void;
  onValueChange: (v: string) => void;
  onGenerate: () => void;
  onSave: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (mode === "manual" && !saved) {
      const t = setTimeout(() => inputRef.current?.focus(), 150);
      return () => clearTimeout(t);
    }
  }, [mode, saved]);

  return (
    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-800/60 dark:bg-amber-900/10">
      <div className="mb-3 flex flex-wrap items-center gap-4">
        <span className="flex items-center gap-2 text-sm font-semibold text-amber-700 dark:text-amber-400">
          <QrCodeIcon className="size-4" /> Generate Barcode
        </span>
        <div className="flex items-center gap-4">
          <label className="flex items-center gap-1.5 text-sm text-gray-700 dark:text-dark-200">
            <input type="radio" name="barcodeMode" checked={mode === "manual"} disabled={saved}
              onChange={() => onModeChange("manual")} className="accent-primary" />
            Manual
          </label>
          <label className="flex items-center gap-1.5 text-sm text-gray-700 dark:text-dark-200">
            <input type="radio" name="barcodeMode" checked={mode === "autogenerate"} disabled={saved}
              onChange={() => onModeChange("autogenerate")} className="accent-primary" />
            Auto Generate
          </label>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          value={mode === "autogenerate" ? "" : value}
          onChange={(e) => { if (mode === "manual") onValueChange(e.target.value); }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (mode === "manual" && value && !saved) onSave();
            }
          }}
          disabled={mode === "autogenerate" || saved || isGenerating}
          placeholder={mode === "autogenerate" ? "Click 'Generate' to create barcode" : "Scan or type barcode"}
          className={clsx(
            "h-9 flex-1 min-w-[180px] rounded-lg border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30",
            mode === "autogenerate" || saved
              ? "cursor-not-allowed border-gray-200 bg-gray-100 text-gray-500 dark:border-dark-500 dark:bg-dark-700 dark:text-dark-400"
              : "border-gray-300 bg-white dark:border-dark-500 dark:bg-dark-800 dark:text-dark-100",
          )}
        />

        {mode === "autogenerate" && !saved && (
          <Button type="button" color="primary" className="h-9 gap-2 rounded-lg px-4 text-sm"
            disabled={isGenerating} onClick={onGenerate}>
            {isGenerating
              ? <span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              : <QrCodeIcon className="size-4" />}
            Generate
          </Button>
        )}

        {!saved && value && (
          <Button type="button" color="success" className="h-9 gap-2 rounded-lg px-4 text-sm"
            disabled={isSaving} onClick={onSave}>
            {isSaving
              ? <span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              : <CheckCircleIcon className="size-4" />}
            Save Barcode
          </Button>
        )}
      </div>

      {saved ? (
        <p className="mt-2 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
          ✓ Barcode saved successfully! Now click "Add".
        </p>
      ) : mode === "manual" && value ? (
        <p className="mt-2 text-xs text-primary-600 dark:text-primary-400">✓ Barcode entered. Click "Save Barcode" to save.</p>
      ) : mode === "autogenerate" && !value && !isGenerating ? (
        <p className="mt-2 text-xs text-gray-400">Click "Generate" to create a barcode.</p>
      ) : null}
    </div>
  );
}

// ── Item pick modal (server search + local instant filter + cache + load more) ──
function ItemPickModal({
  isOpen, onClose, onPick, variantFields, refreshKey,
}: {
  isOpen: boolean;
  onClose: () => void;
  onPick: (item: ModalItem) => void;
  variantFields: string[];
  refreshKey: number;
}) {
  const [query, setQuery] = useState("");
  const [rows, setRows] = useState<ModalItem[]>([]);
  const [baseRows, setBaseRows] = useState<ModalItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [limit, setLimit] = useState(MODAL_LIMIT);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reqIdRef = useRef(0);
  const cacheRef = useRef<Map<string, ModalItem[]>>(new Map());

  const fetchRows = useCallback(async (term: string, lim: number) => {
    const reqId = ++reqIdRef.current;
    const key = `${term.toLowerCase()}|${lim}`;
    const cached = cacheRef.current.get(key);
    if (cached) {
      setRows(cached);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const res: any = await Get("pos/purchse-item-search/", { query: term, limit: lim });
      if (reqId !== reqIdRef.current) return;
      const body = res?.data ?? res;
      const list: any[] = Array.isArray(body) ? body : (body?.results ?? []);
      const mapped = list.map(mapModalItem);
      if (cacheRef.current.size > 100) cacheRef.current.clear();
      cacheRef.current.set(key, mapped);
      if (!term && lim === MODAL_LIMIT) setBaseRows(mapped);
      setRows(mapped);
    } catch {
      if (reqId === reqIdRef.current && !term) toast.error("Failed to load items.");
    } finally {
      if (reqId === reqIdRef.current) setLoading(false);
    }
  }, []);

  // page load / barcode save pe pehli 50 rows (poore items nahi)
  useEffect(() => {
    cacheRef.current.clear();
    fetchRows("", MODAL_LIMIT);
  }, [refreshKey, fetchRows]);

  // modal khulte hi turant dikhao + background me fresh data
  useEffect(() => {
    if (!isOpen) return;
    setQuery("");
    setLimit(MODAL_LIMIT);
    setRows(baseRows);
    cacheRef.current.clear();
    fetchRows("", MODAL_LIMIT);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  const localFilter = (term: string) => {
    const tokens = term.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return baseRows;
    return baseRows.filter((r) => {
      const text = `${r.itemName} ${r.hsnCode} ${r.purchasePrice} ${r.size} ${r.color} ${r.barcode} ${r.srno}`.toLowerCase();
      return tokens.every((t) => text.includes(t));
    });
  };

  const handleSearch = (term: string) => {
    setQuery(term);
    setLimit(MODAL_LIMIT);
    if (timerRef.current) clearTimeout(timerRef.current);
    const clean = term.trim();

    const cached = cacheRef.current.get(`${clean.toLowerCase()}|${MODAL_LIMIT}`);
    if (cached) {
      reqIdRef.current++;
      setLoading(false);
      setRows(cached);
      return;
    }
    setRows(localFilter(clean));
    timerRef.current = setTimeout(() => fetchRows(clean, MODAL_LIMIT), SEARCH_DEBOUNCE_MS);
  };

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
              className="w-full max-w-5xl overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-dark-700"
            >
              <div className="flex items-center justify-between bg-primary px-5 py-4">
                <div>
                  <h3 className="text-base font-bold text-white">Select Item</h3>
                  <p className="mt-0.5 text-xs text-white/70">
                    {rows.length}{rows.length >= limit ? "+" : ""} items
                    {loading && " · Searching…"}
                  </p>
                </div>
                <Button onClick={onClose} variant="flat" isIcon className="size-8 rounded-full text-white hover:bg-white/10">
                  <XMarkIcon className="size-5" />
                </Button>
              </div>
              <div className="border-b border-gray-200 px-5 py-3 dark:border-dark-500">
                <Input value={query} onChange={(e) => handleSearch(e.target.value)}
                  prefix={<MagnifyingGlassIcon className="size-4" />}
                  placeholder="Search item, HSN, barcode, variant…"
                  classNames={{ input: "h-9 text-sm" }} autoFocus
                />
              </div>
              <div className="max-h-[55vh] overflow-y-auto overflow-x-auto">
                {loading && rows.length === 0 ? (
                  <div className="flex items-center justify-center py-16">
                    <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  </div>
                ) : rows.length === 0 ? (
                  <div className="py-16 text-center text-sm text-gray-400">No items found.</div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-gray-100 dark:bg-dark-800">
                      <tr>
                        {["Item Name", "HSN", "Barcode", ...variantFields.map((f) => VARIANT_LABELS[f] ?? f), "Unit", "Tax%", "Price", ""].map((h) => (
                          <th key={h} className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-semibold uppercase text-gray-600 dark:text-dark-200">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((item) => (
                        <tr key={`${item.itemId}-${item.id}`}
                          className="border-t border-gray-100 hover:bg-gray-50 dark:border-dark-600 dark:hover:bg-dark-600">
                          <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-dark-100">{item.itemName}</td>
                          <td className="px-4 py-2.5 text-xs text-gray-500">{item.hsnCode || "—"}</td>
                          <td className="px-4 py-2.5 text-xs text-gray-500">
                            {item.barcode || "—"}
                            {item.barcode && <CheckCircleIcon className="ml-1 inline size-3.5 text-emerald-500" />}
                          </td>
                          {variantFields.map((f) => (
                            <td key={f} className="px-4 py-2.5 text-gray-600 dark:text-dark-200">{(item as any)[f] || "—"}</td>
                          ))}
                          <td className="px-4 py-2.5 text-gray-600 dark:text-dark-200">{item.unit}</td>
                          <td className="px-4 py-2.5"><Badge color="warning" variant="soft" className="text-xs">{item.taxSlab}%</Badge></td>
                          <td className="px-4 py-2.5 tabular-nums font-medium text-gray-700 dark:text-dark-200">₹{round2(item.purchasePrice).toFixed(2)}</td>
                          <td className="px-4 py-2.5">
                            <Button color="primary" className="h-7 rounded-md px-3 text-xs"
                              onClick={() => { onPick(item); onClose(); }}>
                              Select
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {rows.length >= limit && (
                  <div className="flex justify-center border-t border-gray-100 py-3 dark:border-dark-600">
                    <Button type="button" variant="outlined" className="h-8 px-5 text-xs"
                      disabled={loading}
                      onClick={() => {
                        const next = limit + MODAL_LIMIT;
                        setLimit(next);
                        fetchRows(query.trim(), next);
                      }}>
                      Load more
                    </Button>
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

// ── Main Page ─────────────────────────────────────────────────────────────
export default function NewPurchasePage() {
  const navigate = useNavigate();

  const { user } = useAuthContext();
  const role = (user as any)?.role;
  const isSuperAdmin = role === "superadmin";
  const isEmployee = role === "employee";
  const { canAdd } = usePermission("/Addpurchaseitem");
  const canManageBarcode = isSuperAdmin || (isEmployee && canAdd);
  const taxAccounts = useTaxAccounts();

  const { checkLocation, isLoading: locationLoading } = useBranchLocationCheck();

  const [suppliers, setSuppliers] = useState<AccountOption[]>([]);
  const [cashAccounts, setCashAccounts] = useState<AccountOption[]>([]);
  const [bankAccounts, setBankAccounts] = useState<AccountOption[]>([]);

  const [branchType, setBranchType] = useState<string | null>(null);
  const variantFields = VARIANT_BY_BRANCH[branchType || ""] || [];

  const [curItem, setCurItem] = useState<ModalItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [modalRefreshKey, setModalRefreshKey] = useState(0);

  const [existingBarcode, setExistingBarcode] = useState("");
  const [barcodeMode, setBarcodeMode] = useState<"manual" | "autogenerate">("manual");
  const [barcodeValue, setBarcodeValue] = useState("");
  const [barcodeSaved, setBarcodeSaved] = useState(false);
  const [isGeneratingBarcode, setIsGeneratingBarcode] = useState(false);
  const [isSavingBarcode, setIsSavingBarcode] = useState(false);

  const [addedItems, setAddedItems] = useState<AddedItem[]>([]);
  const [uidCounter, setUidCounter] = useState(1);
  const [saving, setSaving] = useState(false);
  const [isAddingItem, setIsAddingItem] = useState(false);

  const { control, register, handleSubmit, setValue, watch, formState: { errors } } =
    useForm<FormValues>({
      defaultValues: {
        date: today, terms: null, account: null, partyName: null,
        purchaseBillNo: "", billNo: "", dueDate: "", narration: "",
        freightCharge: "", otherExpense: "", roundAmount: "",
        curHsn: "", curQty: "", curAltQty: "", curPrice: "", curDiscount: "",
      },
      mode: "onTouched",
    });

  const termsVal = watch("terms");
  const curQty = watch("curQty");
  const curPrice = watch("curPrice");
  const curDisc = watch("curDiscount");
  const freight = round2(watch("freightCharge") || 0);
  const other = round2(watch("otherExpense") || 0);
  const roundAmt = round2(watch("roundAmount") || 0);
  const termsLabel = termsVal?.label ?? "";
  const partyVal = watch("partyName");

  const barcodePending = canManageBarcode && !!curItem && !existingBarcode && !barcodeSaved;

  // branch type (modal variant columns)
  useEffect(() => {
    Get("pos/user-branch/").then((res: any) => {
      const b = (res?.data ?? res)?.branch_type?.toLowerCase();
      if (b) setBranchType(b);
    }).catch(() => toast.error("Failed to load branch info."));
  }, []);

  // initial data
  useEffect(() => {
    Promise.all([
      Get("pos/account-type/", { group: "Supplier" }),
      Get("pos/account-terms-type/", { terms: "cash" }),
      Get("pos/account-terms-type/", { terms: "bank" }),
      Get("pos/voucher/generate/", { type: "PI" }),
    ]).then(([supRes, cashRes, bankRes, voucherRes]: any[]) => {
      const toOpts = (r: any) => {
        const body = r?.data ?? r;
        const rows = Array.isArray(body) ? body : (body?.results ?? []);
        return rows.map((a: any) => ({ id: a.id, label: a.account_name }));
      };
      setSuppliers(toOpts(supRes));
      setCashAccounts(toOpts(cashRes));
      setBankAccounts(toOpts(bankRes));
      const vBody = (voucherRes as any)?.data ?? voucherRes;
      if (vBody?.voucher_no) setValue("billNo", vBody.voucher_no);
    }).catch(() => toast.error("Failed to load form data."));
  }, [setValue]);

  // reload cash/bank on terms change
  useEffect(() => {
    setValue("account", null);
    if (!termsLabel || termsLabel === "Credit") return;
    const t = termsLabel.toLowerCase();
    Get("pos/account-terms-type/", { terms: t }).then((res: any) => {
      const body = res?.data ?? res;
      const rows = Array.isArray(body) ? body : (body?.results ?? []);
      const opts = rows.map((a: any) => ({ id: a.id, label: a.account_name }));
      if (t === "cash") setCashAccounts(opts);
      else setBankAccounts(opts);
    }).catch(() => { });
  }, [termsLabel, setValue]);

  const accountOptions = termsLabel === "Cash" ? cashAccounts
    : termsLabel === "Bank" ? bankAccounts : [];

  const liveBasic = round2((Number(curQty) || 0) * (Number(curPrice) || 0));
  const liveDisc = round2(liveBasic * (Number(curDisc) || 0) / 100);
  const liveNet = round2(liveBasic - liveDisc);

  const totals = useMemo(() => ({
    totalBasic: round2(addedItems.reduce((s, i) => s + i.basicAmount, 0)),
    totalDiscount: round2(addedItems.reduce((s, i) => s + i.discountAmount, 0)),
    totalTax: round2(addedItems.reduce((s, i) => s + i.taxAmount, 0)),
    totalNet: round2(addedItems.reduce((s, i) => s + i.netValue, 0)),
    totalCgst: round2(addedItems.reduce((s, i) => s + i.cgst, 0)),
    totalSgst: round2(addedItems.reduce((s, i) => s + i.sgst, 0)),
    totalIgst: round2(addedItems.reduce((s, i) => s + i.igst, 0)),
  }), [addedItems]);

  const grandTotal = round2(totals.totalNet + freight + other + roundAmt);

  const resetCurrentRow = () => {
    setCurItem(null);
    setValue("curHsn", ""); setValue("curQty", ""); setValue("curAltQty", ""); setValue("curPrice", ""); setValue("curDiscount", "");
    setExistingBarcode(""); setBarcodeValue(""); setBarcodeMode("manual"); setBarcodeSaved(false);
  };

  const openItemModal = () => {
    if (!branchType) { toast.error("Please wait, loading branch info..."); return; }
    setModalOpen(true);
  };

  const handlePickItem = (item: ModalItem) => {
    setCurItem(item);
    setValue("curHsn", item.hsnCode);
    setValue("curPrice", String(item.purchasePrice));
    setValue("curQty", "");
    setValue("curAltQty", "");
    setValue("curDiscount", "");
    const hasBarcode = !!item.barcode && item.barcode.trim() !== "";
    setExistingBarcode(hasBarcode ? item.barcode : "");
    setBarcodeValue(hasBarcode ? item.barcode : "");
    setBarcodeMode("manual");
    setBarcodeSaved(false);
  };

  const handleScannedItem = (item: ModalItem) => {
    if (!partyVal) { toast.error("Select Party Name first."); return; }
    handlePickItem(item);
    const hasBarcode = !!item.barcode && item.barcode.trim() !== "";
    // barcode nahi hai to barcode box me, warna qty me cursor
    setTimeout(() => {
      if (!hasBarcode && canManageBarcode) {
        const bc = document.querySelector<HTMLInputElement>('input[placeholder="Scan or type barcode"]');
        if (bc) { bc.focus(); return; }
      }
      document.querySelector<HTMLInputElement>('[data-qty-input="true"]')?.focus();
    }, 150);
  };

  const handleGenerateBarcode = async () => {
    if (!curItem) { toast.error("Select an item first."); return; }
    if (existingBarcode) { toast.error("This item already has a barcode."); return; }
    setIsGeneratingBarcode(true);
    try {
      const res: any = await Post(`pos/barcodes/generate/${curItem.id}/`, {});
      const body = res?.data ?? res;
      if (body?.success && body?.barcode) {
        setBarcodeValue(body.barcode);
        toast.success('Barcode generated. Click "Save Barcode" to save.');
      } else {
        toast.error("Failed to generate barcode.");
      }
    } catch {
      toast.error("Failed to generate barcode.");
    } finally {
      setIsGeneratingBarcode(false);
    }
  };

  const handleSaveBarcode = async () => {
    if (!curItem) { toast.error("Select an item first."); return; }
    if (!barcodeValue) { toast.error("Please generate or enter a barcode first."); return; }
    if (existingBarcode) { toast.error("This item already has a barcode."); return; }
    setIsSavingBarcode(true);
    try {
      await Put(`pos/barcodes/update/${curItem.id}/`, { barcode: barcodeValue });
      setBarcodeSaved(true);
      setExistingBarcode(barcodeValue);
      setModalRefreshKey((k) => k + 1); // naya barcode modal/scanner me bhi dikhe
      toast.success('Barcode saved! Now click "Add".');
    } catch (e: any) {
      toast.error(e?.response?.data?.message ?? "Failed to save barcode.");
    } finally {
      setIsSavingBarcode(false);
    }
  };

  const handleAddItem = async () => {
    if (isAddingItem) return;
    const party = watch("partyName");
    if (!party) { toast.error("Select Party Name first."); return; }
    if (!curItem) { toast.error("Select an item first."); return; }
    const qty = Number(curQty);
    const price = Number(curPrice);
    if (!qty || qty <= 0) { toast.error("Enter a valid quantity."); return; }
    if (!price || price <= 0) { toast.error("Enter a valid price."); return; }
    if (!curItem.unit) { toast.error("Select unit."); return; }

    if (canManageBarcode && !existingBarcode) {
      if (!barcodeValue) { toast.error("Please generate or enter a barcode first."); return; }
      if (!barcodeSaved) { toast.error('Please save the barcode first by clicking "Save Barcode".'); return; }
    }

    const finalBarcode = barcodeValue || existingBarcode || "";
    const finalHsn = watch("curHsn") ?? curItem.hsnCode;
    setIsAddingItem(true);
    try {
      const res: any = await Post("pos/purchase-item-tax/", {
        item_id: curItem.itemId,
        party_id: party.id,
        qty,
        price,
        discount_percent: Number(curDisc || 0),
      });
      const d = res?.data ?? res;
      setAddedItems((prev) => [...prev, {
        uid: uidCounter,
        itemId: curItem.itemId,
        variantId: curItem.id,
        itemName: curItem.itemName,
        hsnCode: finalHsn,
        quantity: round2(qty),
        altQuantity: round2(watch("curAltQty") || 0),
        price: round2(price),
        unit: curItem.unit,
        discountPercent: round2(curDisc || 0),
        basicAmount: round2(d.basic_amount ?? liveBasic),
        discountAmount: round2(d.discount_amount ?? liveDisc),
        taxAmount: round2(d.total_tax ?? 0),
        cgst: round2(d.cgst ?? 0),
        sgst: round2(d.sgst ?? 0),
        igst: round2(d.igst ?? 0),
        netValue: round2(d.net_amount ?? liveNet),
        taxSlab: String(d.tax_percent ?? curItem.taxSlab),
        barcode: finalBarcode,
      }]);
      setUidCounter((p) => p + 1);
      resetCurrentRow();
    } catch (e: any) {
      toast.error(e?.response?.data?.message ?? "Tax calculation failed.");
    } finally {
      setIsAddingItem(false);
    }
  };

  const onSubmit = async (values: FormValues) => {
    if (addedItems.length === 0) { toast.error("Add at least one item."); return; }
    const locationOk = await checkLocation();
    if (!locationOk) return;

    setSaving(true);
    try {
      // Cash/Bank account me balance check
      const accountId = Number(values.account?.id);
      if (accountId) {
        const accRes: any = await Get(`pos/account-check/${accountId}/`, { required_amount: grandTotal });
        const acc = accRes?.data ?? accRes;
        if (acc?.show_alert) {
          toast.error(acc.alert_message);
          return;
        }
      }

      const payload: any = {
        billNo: values.billNo,
        date: values.date,
        dueDate: values.dueDate || null,
        party_name: values.partyName?.id,
        terms: termsLabel,
        narration: values.narration || "",
        purchasebill_no: values.purchaseBillNo || "",
        total_basic: totals.totalBasic,
        total_tax: totals.totalTax,
        total_net: totals.totalNet,
        grand_total: grandTotal,
        frightcharge: freight,
        otherexpnse: other,
        roundamount: roundAmt,
        bank_account: termsLabel === "Bank" ? values.account?.id : null,
        case_account: termsLabel === "Cash" ? values.account?.id : null,
        items: addedItems.map((i) => ({
          itemName: i.itemId,
          variant: i.variantId,
          hsnCode: i.hsnCode,
          quantity: i.quantity,
          altQuantity: i.altQuantity,
          price: i.price,
          per: i.unit,
          discountPercent: i.discountPercent,
          basicAmount: i.basicAmount,
          discountAmount: i.discountAmount,
          taxAmount: i.taxAmount,
          netValue: i.netValue,
          cgst: i.cgst,
          sgst: i.sgst,
          igst: i.igst,
        })),
      };
      await Post("pos/purchase-create/", payload);
      toast.success("Purchase saved successfully.");
      navigate("/Addpurchaseitem");
    } catch (e: any) {
      if (e?.response) toast.error(extractErrorMessage(e.response.data));
      else if (e?.request) toast.error("Network error. Please check your connection and try again.");
      else toast.error("Something went wrong. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const summaryRows: any[] = [
    { label: "Total Basic", value: totals.totalBasic.toFixed(2) },
    { label: "Total Discount", value: totals.totalDiscount.toFixed(2) },
    { label: "Taxable Value", value: round2(totals.totalBasic - totals.totalDiscount).toFixed(2) },
    ...(totals.totalCgst > 0 || totals.totalSgst > 0 ? [
      { label: "CGST", sub: `→ ${taxAccounts.PURCHASE_CGST?.account_name || "Purchase CGST"} (Debit)`, value: totals.totalCgst.toFixed(2) },
      { label: "SGST", sub: `→ ${taxAccounts.PURCHASE_SGST?.account_name || "Purchase SGST"} (Debit)`, value: totals.totalSgst.toFixed(2) },
    ] : totals.totalIgst > 0 ? [
      { label: "IGST", sub: `→ ${taxAccounts.PURCHASE_IGST?.account_name || "Purchase IGST"} (Debit)`, value: totals.totalIgst.toFixed(2) },
    ] : [{ label: "Total Tax", value: totals.totalTax.toFixed(2) }]),
    { label: "Net (incl. Tax)", value: totals.totalNet.toFixed(2), bold: true },
    { label: "Freight", value: freight.toFixed(2) },
    { label: "Other Exp", value: other.toFixed(2) },
    { label: "Round Off", value: roundAmt.toFixed(2) },
  ];

  return (
    <Page title="New Purchase Entry">
      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="transition-content w-full pb-32 space-y-6">

          {/* Header */}
          <div className="px-(--margin-x) flex flex-wrap items-center justify-between gap-4 pt-4 pb-1">
            <div className="flex items-center gap-3">
              <Button type="button" variant="outlined" className="h-8 gap-2 rounded-md px-3 text-sm"
                onClick={() => navigate("/Addpurchaseitem")}>
                <ArrowLeftIcon className="size-4" /> Back
              </Button>
              <div>
                <h2 className="text-xl font-medium tracking-wide text-gray-800 dark:text-dark-50">
                  New Purchase Entry
                </h2>
                <p className="mt-0.5 text-sm text-gray-500 dark:text-dark-300">
                  Fill in details, add items, then save
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-4 py-2 dark:bg-primary/10">
              <DocumentTextIcon className="size-4 text-primary-600 dark:text-primary-400" />
              <span className="text-xs text-gray-500 dark:text-dark-300">Bill No:</span>
              <span className="text-sm font-semibold text-primary-600 dark:text-primary-400">
                {watch("billNo") || "Auto"}
              </span>
            </div>
          </div>

          {/* Bill Details */}
          <div className="px-(--margin-x)">
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-dark-500 dark:bg-dark-750">
              <div className="flex items-center gap-2 border-b border-gray-100 px-5 py-3 dark:border-dark-600">
                <CalendarDaysIcon className="size-4 text-primary-500" />
                <h4 className="text-sm font-semibold text-primary-600 dark:text-primary-400">Bill Details</h4>
              </div>
              <div className="p-5 space-y-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Controller control={control} name="date" rules={{ required: "Required" }}
                    render={({ field }) => (
                      <DatePicker label={<>Date <span className="text-red-500">*</span></>}
                        value={field.value} onChange={field.onChange} error={errors.date?.message} />
                    )}
                  />
                  <Controller control={control} name="terms" rules={{ required: "Required" }}
                    render={({ field: { value, onChange } }) => (
                      <Listbox data={TERMS_OPTIONS} displayField="label" placeholder="Select Terms *"
                        label={<>Terms <span className="text-red-500">*</span></>}
                        value={value ?? null} onChange={onChange}
                        error={(errors.terms as any)?.message} />
                    )}
                  />
                  {termsLabel && termsLabel !== "Credit" && (
                    <Controller control={control} name="account" rules={{ required: "Required" }}
                      render={({ field: { value, onChange } }) => (
                        <Listbox data={accountOptions} displayField="label"
                          placeholder={`Select ${termsLabel} Account *`}
                          label={<>{termsLabel === "Cash"
                            ? <><BanknotesIcon className="mr-1 inline size-3.5 text-emerald-500" />Cash Account</>
                            : <><BuildingLibraryIcon className="mr-1 inline size-3.5 text-sky-500" />Bank Account</>}{" "}
                            <span className="text-red-500">*</span></>}
                          value={value ?? null} onChange={onChange}
                          error={(errors.account as any)?.message} />
                      )}
                    />
                  )}
                  <Controller control={control} name="partyName" rules={{ required: "Required" }}
                    render={({ field: { value, onChange } }) => (
                      <Listbox data={suppliers} displayField="label" placeholder="Select Supplier *"
                        label={<>Party Name <span className="text-red-500">*</span></>}
                        value={value ?? null} onChange={onChange}
                        error={(errors.partyName as any)?.message} />
                    )}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Input {...register("purchaseBillNo")} label="Purchase Bill No."
                    placeholder="Supplier's bill no."
                    prefix={<DocumentTextIcon className="size-4" />}
                    classNames={{ input: "h-9 text-sm" }} />
                  <ReadField label="Bill No. (Auto)" value={watch("billNo")} />
                  {termsLabel === "Credit" && (
                    <Controller control={control} name="dueDate"
                      render={({ field }) => (
                        <DatePicker label="Due Date" value={field.value} onChange={field.onChange} />
                      )}
                    />
                  )}
                  <div className={clsx(termsLabel === "Credit" ? "" : "sm:col-span-2")}>
                    <label className="mb-1.5 block text-sm font-semibold text-gray-700 dark:text-dark-200">
                      Narration
                    </label>
                    <textarea {...register("narration")} rows={1} placeholder="Optional notes…"
                      className="w-full rounded-xl border border-gray-300 bg-white px-3.5 py-2 text-sm transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 dark:border-dark-500 dark:bg-dark-800 dark:text-dark-100" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Item Entry */}
          <div className="px-(--margin-x)">
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-dark-500 dark:bg-dark-750">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-5 py-2 dark:border-dark-600">
                <div className="flex items-center gap-2 shrink-0">
                  <CubeIcon className="size-4 text-primary-500" />
                  <h4 className="text-sm font-semibold text-primary-600 dark:text-primary-400">Item Entry</h4>
                </div>
                <div className="flex items-center gap-3">
                  <div className="max-w-[340px] min-w-[200px]">
                    <BarcodeScannerBar disabled={!partyVal} onItemFound={handleScannedItem} />
                  </div>
                  <Button type="button" color="primary" variant="soft"
                    className="h-8 gap-2 rounded-lg px-3 text-xs shrink-0"
                    onClick={openItemModal}>
                    <MagnifyingGlassIcon className="size-3.5" /> Select Item
                  </Button>
                </div>
              </div>
              <div className="p-5 space-y-4">
                {curItem && (
                  <div className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                    <div>
                      <label className="mb-1 block text-sm font-semibold text-gray-700 dark:text-dark-200">Item</label>
                      <input value={curItem.itemName} disabled
                        className="h-9 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 text-sm text-gray-700 dark:border-dark-500 dark:bg-dark-700 dark:text-dark-100" />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-semibold text-gray-700 dark:text-dark-200">Barcode</label>
                      <input value={existingBarcode || "—"} disabled
                        className="h-9 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 text-sm font-mono text-gray-700 dark:border-dark-500 dark:bg-dark-700 dark:text-dark-100" />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-semibold text-gray-700 dark:text-dark-200">HSN</label>
                      <input {...register("curHsn")} placeholder="HSN"
                        className="h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 dark:border-dark-500 dark:bg-dark-800 dark:text-dark-100" />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-semibold text-gray-700 dark:text-dark-200">Unit</label>
                      <input value={curItem.unit} disabled
                        className="h-9 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 text-sm text-gray-700 dark:border-dark-500 dark:bg-dark-700 dark:text-dark-100" />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-semibold text-gray-700 dark:text-dark-200">Tax</label>
                      <input value={`${curItem.taxSlab}`} disabled
                        className="h-9 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 text-sm text-gray-700 dark:border-dark-500 dark:bg-dark-700 dark:text-dark-100" />
                    </div>
                    <div>
                      <label className="mb-1 block text-sm font-semibold text-gray-700 dark:text-dark-200">Details</label>
                      <input
                        value={variantFields.map((f) => (curItem as any)[f]).filter(Boolean).join(" · ") || "—"}
                        disabled
                        className="h-9 w-full rounded-lg border border-gray-300 bg-gray-50 px-3 text-sm text-gray-700 dark:border-dark-500 dark:bg-dark-700 dark:text-dark-100" />
                    </div>
                    <Button type="button" isIcon variant="flat"
                      className="absolute -top-1 -right-1 size-6 rounded-full text-gray-400 hover:text-error-600"
                      onClick={resetCurrentRow}>
                      <XMarkIcon className="size-4" />
                    </Button>
                  </div>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-gray-700 dark:text-dark-200">
                      Price ₹
                    </label>
                    <input {...register("curPrice")} type="number" step="0.01" min="0"
                      disabled={!curItem} placeholder="0.00"
                      className="h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:bg-gray-100 dark:border-dark-500 dark:bg-dark-800 dark:text-dark-100 dark:disabled:bg-dark-600" />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-gray-700 dark:text-dark-200">
                      Qty <span className="text-red-500">*</span>
                    </label>
                    <input {...register("curQty")} type="number" step="0.001" min="0"
                      data-qty-input="true"
                      disabled={!curItem} placeholder="0"
                      className="h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:bg-gray-100 dark:border-dark-500 dark:bg-dark-800 dark:text-dark-100 dark:disabled:bg-dark-600" />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-gray-700 dark:text-dark-200">Alt Qty</label>
                    <input {...register("curAltQty")} type="number" step="0.001" min="0"
                      disabled={!curItem} placeholder="0"
                      className="h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:bg-gray-100 dark:border-dark-500 dark:bg-dark-800 dark:text-dark-100 dark:disabled:bg-dark-600" />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-gray-700 dark:text-dark-200">Disc %</label>
                    <input {...register("curDiscount")} type="number" step="0.01" min="0" max="100"
                      disabled={!curItem} placeholder="0"
                      className="h-9 w-full rounded-lg border border-gray-300 bg-white px-3 text-sm transition focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:cursor-not-allowed disabled:bg-gray-100 dark:border-dark-500 dark:bg-dark-800 dark:text-dark-100 dark:disabled:bg-dark-600" />
                  </div>
                  <div className="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2 dark:border-dark-500 dark:bg-dark-800">
                    <p className="text-xs text-gray-400 dark:text-dark-400">Basic Amount</p>
                    <p className="text-sm font-bold text-primary-600 dark:text-primary-400">
                      ₹{liveBasic > 0 ? liveBasic.toFixed(2) : "0.00"}
                    </p>
                    {liveDisc > 0 && <p className="text-xs text-gray-400">₹{liveNet.toFixed(2)}</p>}
                  </div>
                  <Button type="button" color="primary"
                    className="h-9 w-9 gap-0 rounded-lg px-0 text-sm"
                    onClick={handleAddItem}
                    disabled={!curItem || barcodePending || isAddingItem}>
                    {isAddingItem
                      ? <span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      : <PlusIcon className="size-5" />}
                  </Button>
                </div>

                {curItem?.unit_supports_fractional && Number(curPrice) > 0 && (
                  <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 dark:border-sky-800/60 dark:bg-sky-900/10">
                    <p className="text-sm text-sky-700 dark:text-sky-300">
                      <span className="font-semibold">Per Unit Price:</span>{" "}
                      ₹{Number(curPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })} per {curItem.unit}
                    </p>
                    {Number(curQty) > 0 && (
                      <p className="mt-1 text-sm text-sky-600 dark:text-sky-400">
                        {curQty} {curItem.unit} × ₹{Number(curPrice).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 })}{" "}
                        = <span className="font-bold">₹{liveBasic.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                      </p>
                    )}
                  </div>
                )}

                {canManageBarcode && curItem && !existingBarcode && (
                  <BarcodeGenerateBox
                    mode={barcodeMode}
                    value={barcodeValue}
                    saved={barcodeSaved}
                    isGenerating={isGeneratingBarcode}
                    isSaving={isSavingBarcode}
                    onModeChange={(m) => { setBarcodeMode(m); setBarcodeValue(""); setBarcodeSaved(false); }}
                    onValueChange={setBarcodeValue}
                    onGenerate={handleGenerateBarcode}
                    onSave={handleSaveBarcode}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Items Added table */}
          <div className="px-(--margin-x)">
            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-dark-500 dark:bg-dark-750">
              <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3 dark:border-dark-600">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-gray-700 dark:text-dark-200">Items Added</h4>
                  {addedItems.length > 0 && (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary-600 dark:bg-primary/20 dark:text-primary-400">
                      {addedItems.length}
                    </span>
                  )}
                </div>
                {addedItems.length > 0 && (
                  <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    Net Total: ₹{totals.totalNet.toFixed(2)}
                  </span>
                )}
              </div>
              <div className="overflow-x-auto" style={{ maxHeight: "320px" }}>
                <table className="w-full text-sm">
                  <thead className="sticky top-0 z-10 bg-primary">
                    <tr>
                      {["#", "Item Name", "HSN", "Barcode", "Qty", "Alt Qty", "Price", "Unit", "Tax%", "Disc%", "Basic", "Tax Amt", "Net Amt", ""].map((h) => (
                        <th key={h} className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-semibold uppercase text-white">{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {addedItems.length === 0 ? (
                      <tr><td colSpan={14} className="py-14 text-center">
                        <CubeIcon className="mx-auto mb-3 size-10 text-gray-200 dark:text-dark-600" />
                        <p className="text-sm text-gray-400">No items added yet</p>
                        <p className="mt-1 text-xs text-gray-300">Select an item above and click Add</p>
                      </td></tr>
                    ) : addedItems.map((item, idx) => (
                      <tr key={item.uid} className="border-t border-gray-100 transition hover:bg-primary/5 dark:border-dark-600 dark:hover:bg-primary/10">
                        <td className="px-4 py-2.5 text-gray-400">{idx + 1}</td>
                        <td className="px-4 py-2.5">
                          <p className="font-medium text-gray-800 dark:text-dark-100">{item.itemName}</p>
                          <p className="text-xs text-gray-400">{item.unit}</p>
                        </td>
                        <td className="px-4 py-2.5 text-xs text-gray-500">{item.hsnCode || "—"}</td>
                        <td className="px-4 py-2.5 text-xs text-gray-500">{item.barcode || "—"}</td>
                        <td className="px-4 py-2.5 font-semibold tabular-nums">{item.quantity}</td>
                        <td className="px-4 py-2.5 tabular-nums text-gray-500">
                          {item.altQuantity || "—"}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums text-gray-600 dark:text-dark-200">
                          ₹{item.price.toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 text-gray-500">{item.unit}</td>
                        <td className="px-4 py-2.5">
                          <Badge color="warning" variant="soft" className="text-xs">{item.taxSlab}%</Badge>
                        </td>
                        <td className="px-4 py-2.5 text-gray-500">{item.discountPercent}%</td>
                        <td className="px-4 py-2.5 tabular-nums font-medium text-primary-600 dark:text-primary-400">
                          ₹{item.basicAmount.toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 tabular-nums font-medium text-amber-600">
                          ₹{item.taxAmount.toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 font-bold tabular-nums text-primary-600 dark:text-primary-400">
                          ₹{item.netValue.toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5">
                          <Button type="button" isIcon variant="flat"
                            className="size-7 rounded-full hover:bg-error-50 dark:hover:bg-error-900/20"
                            onClick={() => setAddedItems((p) => p.filter((i) => i.uid !== item.uid))}>
                            <TrashIcon className="size-3.5 text-error-600" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  {addedItems.length > 0 && (
                    <tfoot className="sticky bottom-0 bg-gray-50 dark:bg-dark-800">
                      <tr className="border-t-2 border-gray-200 dark:border-dark-500">
                        <td colSpan={10} className="px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500">
                          Totals
                        </td>
                        <td className="px-4 py-2.5 font-bold tabular-nums text-primary-600 dark:text-primary-400">
                          ₹{totals.totalBasic.toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 font-bold tabular-nums text-amber-600">
                          ₹{totals.totalTax.toFixed(2)}
                        </td>
                        <td className="px-4 py-2.5 font-bold tabular-nums text-primary-600 dark:text-primary-400">
                          ₹{totals.totalNet.toFixed(2)}
                        </td>
                        <td />
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>
          </div>

          {/* Charges + Summary */}
          <div className="px-(--margin-x) grid gap-5 lg:grid-cols-5">
            <div className="lg:col-span-3 rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-dark-500 dark:bg-dark-750">
              <div className="flex items-center gap-2 border-b border-gray-100 px-5 py-3 dark:border-dark-600">
                <TruckIcon className="size-4 text-primary-500" />
                <h4 className="text-sm font-semibold text-primary-600 dark:text-primary-400">Additional Charges</h4>
              </div>
              <div className="grid gap-4 p-5 sm:grid-cols-3">
                <Input {...register("freightCharge")} label="Freight Charge"
                  type="number" step="0.01" min="0" placeholder="0.00"
                  prefix={<TruckIcon className="size-4" />}
                  classNames={{ input: "h-9 text-sm" }} />
                <Input {...register("otherExpense")} label="Other Expense"
                  type="number" step="0.01" min="0" placeholder="0.00"
                  classNames={{ input: "h-9 text-sm" }} />
                <Input {...register("roundAmount")} label="Round Off"
                  type="number" step="0.01" placeholder="0.00"
                  classNames={{ input: "h-9 text-sm" }} />
              </div>
            </div>

            <div className="lg:col-span-2 rounded-2xl border border-primary/20 bg-gradient-to-br from-primary-50 via-white to-sky-50 p-5 shadow-sm dark:border-primary/20 dark:from-primary/10 dark:via-dark-750 dark:to-sky-900/10">
              <div className="mb-4 flex items-center justify-between">
                <h4 className="text-sm font-semibold text-gray-800 dark:text-dark-100">Payment Summary</h4>
                {termsLabel && (
                  <Badge
                    color={termsLabel === "Credit" ? "warning" : termsLabel === "Cash" ? "success" : "info"}
                    variant="soft" className="text-xs">
                    {termsLabel}
                  </Badge>
                )}
              </div>
              <div className="space-y-2 text-sm">
                {summaryRows.map(({ label, value, bold, sub }: any) => (
                  <div key={label} className={clsx(
                    "flex items-center justify-between py-1.5",
                    bold ? "border-y border-primary/20 font-semibold" : "border-b border-gray-100 dark:border-dark-600",
                  )}>
                    <span className={bold ? "text-gray-700 dark:text-dark-100" : "text-gray-500 dark:text-dark-300"}>
                      {label}
                      {sub && <span className="block text-[10px] text-primary-600 dark:text-primary-400">{sub}</span>}
                    </span>
                    <span className={bold ? "text-primary-700 dark:text-primary-300" : "text-gray-600 dark:text-dark-200"}>
                      ₹{value}
                    </span>
                  </div>
                ))}
                <div className="flex items-center justify-between rounded-xl bg-primary px-4 py-3 mt-2">
                  <span className="font-semibold text-white/90 text-sm">Grand Total</span>
                  <span className="text-xl font-bold text-white tabular-nums">
                    ₹{grandTotal.toFixed(2)}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky footer */}
        <div className="fixed bottom-0 inset-x-0 z-50 flex items-center justify-center gap-3 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur-md dark:border-dark-500 dark:bg-dark-700/95">
          <Button type="button" variant="outlined"
            className="h-9 gap-2 rounded-lg px-5 text-sm text-error-600 border-error-300 hover:bg-error-50 dark:border-error-700 dark:hover:bg-error-900/20"
            onClick={() => { setAddedItems([]); resetCurrentRow(); }}>
            <TrashIcon className="size-4" /> Clear All
          </Button>
          <Button type="button" variant="outlined" className="h-9 gap-2 rounded-lg px-4 text-sm"
            onClick={() => navigate("/Addpurchaseitem")}>
            <ArrowLeftIcon className="size-4" /> Cancel
          </Button>
          <Button type="submit" color="primary" className="h-9 gap-2 rounded-lg px-8 text-sm font-semibold"
            disabled={saving || addedItems.length === 0 || locationLoading}>
            {saving
              ? <><span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />Saving…</>
              : <><CheckCircleIcon className="size-4" />Save Purchase</>}
          </Button>
        </div>
      </form>

      <ItemPickModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onPick={handlePickItem}
        variantFields={variantFields}
        refreshKey={modalRefreshKey}
      />
    </Page>
  );
}