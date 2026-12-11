// src/app/pages/sales-master/sales-entry/sales-entry-form2.tsx
// Fast POS Sales Entry (theme) — purane (without theme) POS ke saare features ke saath:
//  • Cart ka GST/discount browser me calculate (har keystroke par API nahi), server save par dobara calculate karta hai
//  • Split payment: multiple Cash / Bank accounts + balance auto Credit (due date)
//  • HOLD LIST: bill hold karo, dusra kaam karo, baad me continue (localStorage me safe)
//  • Items: 150ms debounce, instant local filter, 30s cache, scroll par auto "load more"
//  • Searchable customer + naya customer (state ke saath, GST same-state/IGST ke liye)
//  • Referral agent verify (referral_agent_id save hota hai)
import {
  BellIcon,
  CalendarDaysIcon,
  CameraIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  DocumentCheckIcon,
  DocumentTextIcon,
  LinkIcon,
  ListBulletIcon,
  MagnifyingGlassIcon,
  MinusIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  PrinterIcon,
  QrCodeIcon,
  ShoppingCartIcon,
  Squares2X2Icon,
  TagIcon,
  TrashIcon,
  UserIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import {
  Dialog,
  DialogBackdrop,
  DialogPanel,
  Popover,
  PopoverButton,
  PopoverPanel,
} from "@headlessui/react";
import clsx from "clsx";
import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import { Page } from "@/components/shared/Page";
import { Listbox } from "@/components/shared/form/StyledListbox";
import { DatePicker } from "@/components/shared/form/DatePicker";
import { Badge, Button, Input } from "@/components/ui";
import { Get, Post, toastsuccessmsg, toasterrormsg } from "@/ApiHelper";
import { useBranchLocationCheck } from "@/hooks/useBranchLocationCheck";

import { SaleReceiptModal } from "./SaleReceiptModal";
import { ProductCard } from "./ProductCard";
import { SaleItem, VARIANT_BY_BRANCH, mapGridRow } from "./data";

// ─── Optional project modules (agar theme project me ho to auto-use, warna chup-chaap skip) ───
// Camera barcode (sirf native app) | tax account naam (tooltip) | alag Mobile POS page
const _camMods = import.meta.glob("../../../../utils/cameraBarcodeScanner.{ts,tsx}", { eager: true }) as Record<string, any>;
const _taxMods = import.meta.glob("../../../../hooks/useTaxAccounts.{ts,tsx}", { eager: true }) as Record<string, any>;
const _mobMods = import.meta.glob("./MobileSalesEntry.{ts,tsx}", { eager: true }) as Record<string, any>;
const _cam: any = Object.values(_camMods)[0];
const isNativeApp: () => boolean = _cam?.isNativeApp ?? (() => false);
const scanBarcodeWithCamera: (() => Promise<string | null | undefined>) | undefined = _cam?.scanBarcodeWithCamera;
const useTaxAccounts: () => any = (Object.values(_taxMods)[0] as any)?.useTaxAccounts ?? (() => ({}));
const MobileSalesEntry: any = (Object.values(_mobMods)[0] as any)?.default ?? null;

// ─── Constants ────────────────────────────────────────────────────────────────
const GRID_LIMIT = 50;
const SEARCH_DEBOUNCE_MS = 150;
const CACHE_TTL_MS = 30000;
const HOLD_KEY = "pos_sales_hold_list_v1";
const LIST_ROUTE = "/sales-entry";
const BANK_MODES = ["UPI", "NEFT", "IMPS", "RTGS"].map((m) => ({ id: m, label: m }));

const INDIA_STATES = [
  "Andaman and Nicobar Islands", "Andhra Pradesh", "Arunachal Pradesh", "Assam", "Bihar", "Chandigarh",
  "Chhattisgarh", "Dadra and Nagar Haveli and Daman and Diu", "Delhi", "Goa", "Gujarat", "Haryana",
  "Himachal Pradesh", "Jammu and Kashmir", "Jharkhand", "Karnataka", "Kerala", "Ladakh", "Lakshadweep",
  "Madhya Pradesh", "Maharashtra", "Manipur", "Meghalaya", "Mizoram", "Nagaland", "Odisha", "Puducherry",
  "Punjab", "Rajasthan", "Sikkim", "Tamil Nadu", "Telangana", "Tripura", "Uttar Pradesh", "Uttarakhand",
  "West Bengal",
].map((s) => ({ id: s, label: s }));

// ─── Number helpers ───────────────────────────────────────────────────────────
const round2 = (n: number) => Math.round(n * 100 + (n >= 0 ? 1e-7 : -1e-7)) / 100;
const toNum = (s: string | number) => {
  const n = parseFloat(String(s));
  return Number.isFinite(n) ? n : 0;
};
const fmt = (n: number) => n.toFixed(2);
const norm = (s: any) => String(s || "").trim().toLowerCase();

// local date (toISOString UTC deta hai -> India me subah galat date)
const localToday = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split("T")[0];
};

/** Typing ke time sirf valid number text rakho. Empty allowed. */
const cleanNum = (v: string, decimals: boolean, allowNeg = false) => {
  let s = v.replace(allowNeg ? /[^0-9.\-]/g : /[^0-9.]/g, "");
  if (allowNeg) s = (s.startsWith("-") ? "-" : "") + s.replace(/-/g, "");
  if (!decimals) s = s.replace(/\./g, "");
  const parts = s.split(".");
  if (parts.length > 2) s = parts[0] + "." + parts.slice(1).join("");
  const p2 = s.split(".");
  if (p2.length === 2) s = p2[0] + "." + p2[1].slice(0, 2);
  s = s.replace(/^(-?)0+(?=\d)/, "$1"); // 05 -> 5
  return s;
};

// API response array / {results} / {data} kuch bhi ho
const extractRows = (body: any): any[] =>
  Array.isArray(body) ? body : Array.isArray(body?.results) ? body.results : Array.isArray(body?.data) ? body.data : [];

// ─── Types ────────────────────────────────────────────────────────────────────
interface CartItem {
  uid: number;
  itemId: number;
  variantId: number | null;
  itemName: string;
  hsnCode: string;
  unit: string;
  taxSlab: string;
  taxRate: number;
  stock: number;
  frac: boolean; // fractional qty allowed
  qty: string; // raw text
  price: string;
  disc: string;
}

interface Line {
  basic: number; discount: number; tax: number; net: number;
  cgst: number; sgst: number; igst: number;
}

interface PayRow {
  id: number;
  kind: "cash" | "bank";
  account: string;
  amount: string;
  auto: boolean; // true = baaki poori amount isi row ko
  bankMode: string;
}

interface HoldForm { dueDate: string; narration: string; freight: string; other: string; round: string; referralCode: string; }

interface HoldSale {
  id: string;
  heldAt: number;
  customerId: string;
  customerName: string;
  cart: CartItem[];
  payRows: PayRow[];
  form: HoldForm;
  referral: any;
  grand: number;
  count: number;
}

// Har row ki amount, total received, credit (balance) aur extra (zyada) nikalta hai
const resolvePay = (rows: PayRow[], grand: number) => {
  const manual = rows.filter((r) => !r.auto).reduce((s, r) => s + toNum(r.amount), 0);
  const autoAmt = Math.max(0, round2(grand - manual));
  const amounts = rows.map((r) => (r.auto ? autoAmt : round2(toNum(r.amount))));
  const paid = round2(amounts.reduce((s, a) => s + a, 0));
  const diff = round2(grand - paid);
  return { amounts, paid, credit: diff > 0 ? diff : 0, over: diff < 0 ? -diff : 0 };
};

// Backend SalesItem.save() wala formula
const calcLine = (c: CartItem, gstOn: boolean, sameState: boolean): Line => {
  const qty = toNum(c.qty);
  const price = toNum(c.price);
  const disc = Math.min(100, Math.max(0, toNum(c.disc)));
  const total = round2(price * qty);
  const discount = round2((total * disc) / 100);
  const after = round2(total - discount);

  let tax = 0, basic = after, net = after;
  if (c.taxRate > 0) {
    tax = round2((after * c.taxRate) / 100);
    if (gstOn) { basic = after; net = round2(after + tax); }
    else { basic = round2(after - tax); net = after; }
  }
  let cgst = 0, sgst = 0, igst = 0;
  if (tax > 0) {
    if (sameState) {
      cgst = round2(tax / 2); sgst = cgst;
      const diff = round2(tax - (cgst + sgst));
      if (diff !== 0) cgst = round2(cgst + diff);
    } else igst = tax;
  }
  return { basic, discount, tax, net, cgst, sgst, igst };
};

// ─── Hold list storage ────────────────────────────────────────────────────────
const loadHolds = (): HoldSale[] => {
  try {
    const raw = JSON.parse(localStorage.getItem(HOLD_KEY) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch { return []; }
};

const fmtHeld = (ts: number) => {
  const d = new Date(ts);
  const isToday = d.toDateString() === new Date().toDateString();
  const t = d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  return isToday ? `Today, ${t}` : `${d.toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${t}`;
};

// ─── Small UI helpers ─────────────────────────────────────────────────────────
function FieldLabel({ children, required }: { children: ReactNode; required?: boolean }) {
  return (
    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-dark-300">
      {children} {required && <span className="text-red-500">*</span>}
    </label>
  );
}

const cellInput =
  "h-8 rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-800 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 dark:border-dark-450 dark:bg-dark-900 dark:text-dark-100";

// ─── AddCustomerModal ─────────────────────────────────────────────────────────
const EMPTY_CUSTOMER = { account_name: "", state: "", mobile: "", email: "", address: "" };

const AddCustomerModal = memo(function AddCustomerModal({
  open, onClose, onAdded,
}: { open: boolean; onClose: () => void; onAdded: (c: any) => void }) {
  const [fd, setFd] = useState(EMPTY_CUSTOMER);
  const [loading, setLoading] = useState(false);
  const set = (k: string, v: string) => setFd((p) => ({ ...p, [k]: v }));

  const submit = async () => {
    if (loading) return;
    if (!fd.account_name.trim()) { toasterrormsg("Name required"); return; }
    if (!fd.state) { toasterrormsg("State required"); return; }
    setLoading(true);
    try {
      const r: any = await Post("pos/customer-create/", fd);
      const c = (r?.data ?? r)?.customer;
      toastsuccessmsg("Customer added");
      onAdded({ ...c, state: c?.state || fd.state }); // GST split ke liye state zaruri
      setFd(EMPTY_CUSTOMER);
      onClose();
    } catch (e: any) {
      toasterrormsg(e?.response?.data?.message || "Failed to add customer");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} className="relative z-[100]">
      <DialogBackdrop className="fixed inset-0 bg-black/50" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel className="w-full max-w-md rounded-2xl bg-white shadow-2xl dark:bg-dark-700">
          <div className="flex items-center justify-between rounded-t-2xl bg-primary-600 px-5 py-3.5 text-white">
            <h3 className="flex items-center gap-2 text-base font-semibold"><UserIcon className="size-4.5" /> Add New Customer</h3>
            <button type="button" onClick={onClose} className="rounded-lg p-1 hover:bg-white/20"><XMarkIcon className="size-5" /></button>
          </div>
          <div className="space-y-4 p-5">
            <Input label={<>Customer Name <span className="text-red-500">*</span></>} value={fd.account_name}
              onChange={(e) => set("account_name", e.target.value)} autoFocus />
            <Input label="Mobile" type="tel" inputMode="numeric" maxLength={10} value={fd.mobile}
              onChange={(e) => set("mobile", e.target.value.replace(/\D/g, ""))} />
            <Input label="Email" type="email" value={fd.email} onChange={(e) => set("email", e.target.value)} />
            <div>
              <FieldLabel required>State</FieldLabel>
              <Listbox
                data={INDIA_STATES}
                placeholder="Select State"
                value={INDIA_STATES.find((s) => s.id === fd.state) || null}
                onChange={(item: any) => set("state", item?.id || "")}
                displayField="label"
              />
            </div>
            <Input label="Address" value={fd.address} onChange={(e) => set("address", e.target.value)} />
          </div>
          <div className="flex justify-end gap-3 px-5 pb-5">
            <Button variant="outlined" onClick={onClose}>Cancel</Button>
            <Button color="primary" onClick={submit} disabled={loading}>{loading ? "Adding..." : "Add Customer"}</Button>
          </div>
        </DialogPanel>
      </div>
    </Dialog>
  );
});

// ─── PartySelect — searchable customer dropdown (keyboard: ↑ ↓ Enter Esc) ─────
const PartySelect = memo(function PartySelect({
  customers, value, onChange, onAddNew,
}: { customers: any[]; value: string; onChange: (id: string) => void; onAddNew: () => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const MAX_SHOW = 50;

  // lowercase search text ek hi baar (customers badalne par), har keystroke par nahi
  const index = useMemo(
    () => customers.map((c) => ({
      c,
      name: String(c.account_name || c.name || "").toLowerCase(),
      mobile: String(c.mobile || ""),
    })),
    [customers],
  );

  const selected = useMemo(() => customers.find((c) => String(c.id) === value) || null, [customers, value]);

  const { results, total } = useMemo(() => {
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return { results: customers.slice(0, MAX_SHOW), total: customers.length };
    const scored: { c: any; s: number }[] = [];
    for (const it of index) {
      let ok = true;
      for (const t of tokens) {
        if (!it.name.includes(t) && !it.mobile.includes(t)) { ok = false; break; }
      }
      if (!ok) continue;
      const t0 = tokens[0];
      let s = 3;
      if (it.name.startsWith(t0)) s = 0; // naam isi se shuru
      else if (it.mobile.startsWith(t0)) s = 0; // mobile isi se shuru
      else if (it.name.includes(" " + t0)) s = 1; // kisi word ki shuruaat
      else if (it.name.includes(t0)) s = 2;
      scored.push({ c: it.c, s });
    }
    scored.sort((a, b) => a.s - b.s || String(a.c.account_name).localeCompare(String(b.c.account_name)));
    return { results: scored.slice(0, MAX_SHOW).map((x) => x.c), total: scored.length };
  }, [query, index, customers]);

  useEffect(() => { setActive(0); }, [query, open]);

  useEffect(() => {
    if (!open) return;
    (listRef.current?.children[active] as HTMLElement | undefined)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) { setOpen(false); setQuery(""); }
    };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);

  const pick = (c: any) => {
    onChange(String(c.id));
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!open && (e.key === "ArrowDown" || e.key === "Enter")) { setOpen(true); e.preventDefault(); return; }
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((a) => Math.min(a + 1, results.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); if (results[active]) pick(results[active]); }
    else if (e.key === "Escape" || e.key === "Tab") { setOpen(false); setQuery(""); }
  };

  const nameOf = (c: any) => c?.account_name || c?.name || "";

  return (
    <div ref={wrapRef}>
      <FieldLabel required>Customer</FieldLabel>
      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1">
          <MagnifyingGlassIcon className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-primary-400" />
          <input
            ref={inputRef}
            type="text"
            autoComplete="off"
            value={open ? query : nameOf(selected)}
            placeholder={open ? (nameOf(selected) || "Type name or mobile...") : "Select customer"}
            onFocus={(e) => { setOpen(true); setQuery(""); e.target.select(); }}
            onClick={() => setOpen(true)}
            onChange={(e) => { setQuery(e.target.value); setOpen(true); }}
            onKeyDown={onKeyDown}
            className={clsx(
              "h-10 w-full truncate rounded-lg border bg-white pl-9 pr-8 text-sm font-medium text-gray-800 outline-none transition dark:bg-dark-900 dark:text-dark-100",
              open ? "border-primary-500 ring-1 ring-primary-500" : "border-gray-300 hover:border-gray-400 dark:border-dark-450",
            )}
          />
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-gray-400">{open ? "▲" : "▼"}</span>

          {open && (
            <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-xl border border-gray-200 bg-white shadow-2xl dark:border-dark-500 dark:bg-dark-750">
              <div ref={listRef} className="max-h-[260px] overflow-y-auto">
                {results.map((c, i) => {
                  const isSel = String(c.id) === value;
                  return (
                    <div
                      key={c.id}
                      onMouseDown={(e) => e.preventDefault()} // input ka focus na jaye
                      onClick={() => pick(c)}
                      onMouseEnter={() => setActive(i)}
                      className={clsx(
                        "flex cursor-pointer items-center justify-between gap-3 border-b border-gray-50 px-3 py-2 last:border-0 dark:border-dark-600",
                        i === active ? "bg-primary-50 dark:bg-dark-600" : "bg-white dark:bg-dark-750",
                      )}
                    >
                      <div className="min-w-0">
                        <p className={clsx("truncate text-sm", isSel ? "font-bold text-primary-600" : "font-medium text-gray-800 dark:text-dark-100")}>
                          {nameOf(c)}
                        </p>
                        {(c.mobile || c.state) && (
                          <p className="truncate text-[11px] text-gray-400">
                            {c.mobile || ""}{c.mobile && c.state ? "  ·  " : ""}{c.state || ""}
                          </p>
                        )}
                      </div>
                      {isSel && <CheckCircleIcon className="size-4 shrink-0 text-primary-500" />}
                    </div>
                  );
                })}

                {results.length === 0 && (
                  <div className="px-4 py-5 text-center">
                    <p className="text-sm text-gray-500">No customer found{query ? ` for "${query}"` : ""}</p>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => { setOpen(false); setQuery(""); onAddNew(); }}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-success-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-success-600"
                    >
                      <PlusIcon className="size-3" /> Add New Customer
                    </button>
                  </div>
                )}
              </div>
              {total > MAX_SHOW && (
                <p className="border-t border-gray-100 bg-gray-50 px-3 py-1.5 text-[11px] text-gray-400 dark:border-dark-600 dark:bg-dark-800">
                  Showing {MAX_SHOW} of {total} — type more to narrow down
                </p>
              )}
            </div>
          )}
        </div>
        <Button color="success" className="h-10 px-3.5" onClick={onAddNew} title="Add new customer">
          <PlusIcon className="size-4" />
        </Button>
      </div>
    </div>
  );
});

// ─── ReferralInput ────────────────────────────────────────────────────────────
interface ReferralInfo { found: boolean; agent_id?: number; full_name?: string; contact_number?: string; agent_type?: string; message?: string; }

const ReferralInput = memo(function ReferralInput({
  value, onChange, onVerified,
}: { value: string; onChange: (v: string) => void; onVerified: (d: any) => void }) {
  const [loading, setLoading] = useState(false);
  const [info, setInfo] = useState<ReferralInfo | null>(null);
  const lastCode = useRef("");

  const lookup = async (code: string) => {
    const t = code.trim();
    if (!t) { setInfo(null); onVerified(null); lastCode.current = ""; return; }
    if (t === lastCode.current) return;
    lastCode.current = t;
    setLoading(true);
    try {
      const r: any = await Get("pos/referral-lookup/", { referral_code: t });
      const d = r?.data ?? r;
      if (d.found) {
        setInfo({ found: true, agent_id: d.agent_id, full_name: d.full_name, contact_number: d.contact_number, agent_type: d.agent_type });
        onVerified({ agent_id: d.agent_id, full_name: d.full_name, agent_type: d.agent_type });
        toast.success(`Agent found: ${d.full_name}`, { duration: 1200 });
      } else {
        setInfo({ found: false, message: d.message || "Invalid referral code or mobile number" });
        onVerified(null);
      }
    } catch {
      lastCode.current = "";
      setInfo({ found: false, message: "Error validating code" });
      onVerified(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-1">
      <div className="flex gap-2">
        <div className="flex-1">
          <Input
            placeholder="Agent referral code or mobile"
            value={value}
            onChange={(e) => { onChange(e.target.value); lastCode.current = ""; setInfo(null); onVerified(null); }}
            onBlur={() => value && lookup(value)}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); lookup(value); } }}
            classNames={{ input: clsx("h-10 text-sm", info?.found && "border-success-500", info?.found === false && "border-error-500") }}
          />
        </div>
        <Button color="primary" disabled={!value.trim() || loading} onClick={() => lookup(value)} className="h-10">
          {loading ? "..." : "Verify"}
        </Button>
      </div>
      {info?.found && (
        <p className="flex items-center gap-1 text-xs font-semibold text-success-600">
          <CheckCircleIcon className="size-3.5" /> {info.full_name} · {info.contact_number} ·{" "}
          {info.agent_type === "pos" ? "POS Agent" : info.agent_type === "society" ? "Society Agent" : "Agent"}
        </p>
      )}
      {info?.found === false && value && (
        <p className="flex items-center gap-1 text-xs text-error-500"><XMarkIcon className="size-3.5" /> {info.message}</p>
      )}
    </div>
  );
});

// ─── PaymentPanel — Cash / Bank (multiple) + Credit (balance auto) ────────────
const PaymentPanel = memo(function PaymentPanel({
  rows, amounts, paid, credit, over, grand, cashAccts, bankAccts,
  dueDate, onDue, onPreset, onAdd, onChange, onRemove,
}: {
  rows: PayRow[]; amounts: number[]; paid: number; credit: number; over: number; grand: number;
  cashAccts: { id: string; label: string }[]; bankAccts: { id: string; label: string }[];
  dueDate: string; onDue: (v: string) => void;
  onPreset: (k: "cash" | "bank" | "credit") => void;
  onAdd: (k: "cash" | "bank") => void;
  onChange: (id: number, patch: Partial<PayRow>) => void;
  onRemove: (id: number) => void;
}) {
  const canAdd = (k: "cash" | "bank") =>
    rows.filter((r) => r.kind === k).length < (k === "cash" ? cashAccts : bankAccts).length;

  return (
    <div className="space-y-2.5 border-t border-gray-200 px-4 py-3 dark:border-dark-600">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold uppercase tracking-wide text-primary-600">Payment</p>
        <div className="flex gap-1.5">
          {([["cash", "All Cash"], ["bank", "All Bank"], ["credit", "All Credit"]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => onPreset(k)}
              className="rounded-full border border-gray-300 bg-white px-3 py-1 text-xs font-semibold text-primary-600 hover:bg-primary-50 dark:border-dark-450 dark:bg-dark-800 dark:hover:bg-dark-700">
              {l}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[150px] space-y-2 overflow-y-auto">
        {rows.length === 0 && (
          <p className="py-1.5 text-center text-xs text-gray-400">
            No payment received — poora bill Credit (Balance) me jayega.
          </p>
        )}
        {rows.map((r, i) => {
          const isCash = r.kind === "cash";
          const list = isCash ? cashAccts : bankAccts;
          const used = new Set(rows.filter((x) => x.id !== r.id && x.kind === r.kind).map((x) => x.account));
          const options = list.filter((a) => !used.has(a.id) || a.id === r.account);
          return (
            <div key={r.id}
              className={clsx("flex flex-wrap items-center gap-2 rounded-lg border p-2",
                isCash ? "border-success-200 bg-success-50/60 dark:border-success-500/30 dark:bg-success-500/10"
                  : "border-info-200 bg-info-50/60 dark:border-info-500/30 dark:bg-info-500/10")}>
              <Badge color={isCash ? "success" : "info"} variant="soft" className="shrink-0 text-xs font-bold">
                {isCash ? "Cash" : "Bank"}
              </Badge>
              <div className="min-w-[140px] flex-1">
                <Listbox
                  data={options}
                  placeholder="Select account"
                  value={list.find((a) => a.id === r.account) || null}
                  onChange={(item: any) => onChange(r.id, { account: item?.id || "" })}
                  displayField="label"
                />
              </div>
              {!isCash && (
                <div className="w-[88px] shrink-0">
                  <Listbox
                    data={BANK_MODES}
                    placeholder="Mode"
                    value={BANK_MODES.find((m) => m.id === r.bankMode) || null}
                    onChange={(item: any) => onChange(r.id, { bankMode: item?.id || "UPI" })}
                    displayField="label"
                  />
                </div>
              )}
              <div className="w-[112px] shrink-0">
                <Input
                  inputMode="decimal"
                  placeholder="0"
                  value={r.auto ? String(amounts[i]) : r.amount}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => onChange(r.id, { amount: cleanNum(e.target.value, true), auto: false })}
                  classNames={{ input: clsx("h-10 text-right text-sm font-bold", !r.account && amounts[i] > 0 && "border-error-500") }}
                />
              </div>
              <button type="button" onClick={() => onRemove(r.id)} className="shrink-0 p-1 text-red-400 hover:text-red-600">
                <XMarkIcon className="size-4" />
              </button>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => onAdd("cash")} disabled={!canAdd("cash")}
          title={cashAccts.length === 0 ? "No cash account found" : ""}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-success-400 py-1.5 text-xs font-bold text-success-600 hover:bg-success-50 disabled:cursor-not-allowed disabled:opacity-40">
          <PlusIcon className="size-3.5" /> Cash Account
        </button>
        <button type="button" onClick={() => onAdd("bank")} disabled={!canAdd("bank")}
          title={bankAccts.length === 0 ? "No bank account found" : ""}
          className="flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-info-400 py-1.5 text-xs font-bold text-info-600 hover:bg-info-50 disabled:cursor-not-allowed disabled:opacity-40">
          <PlusIcon className="size-3.5" /> Bank Account
        </button>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-gray-50 py-1 dark:bg-dark-800">
          <p className="text-[11px] text-gray-500">Bill</p>
          <p className="text-sm font-bold text-gray-700 dark:text-dark-100">₹{fmt(grand)}</p>
        </div>
        <div className="rounded-lg bg-success-50 py-1 dark:bg-success-500/10">
          <p className="text-[11px] text-success-600">Received</p>
          <p className="text-sm font-bold text-success-700 dark:text-success-400">₹{fmt(paid)}</p>
        </div>
        <div className={clsx("rounded-lg py-1", over > 0 ? "bg-error-50 dark:bg-error-500/10" : credit > 0 ? "bg-warning-50 dark:bg-warning-500/10" : "bg-gray-50 dark:bg-dark-800")}>
          <p className={clsx("text-[11px]", over > 0 ? "text-error-500" : credit > 0 ? "text-warning-600" : "text-gray-500")}>
            {over > 0 ? "Extra (wrong)" : "Credit (Balance)"}
          </p>
          <p className={clsx("text-sm font-bold", over > 0 ? "text-error-600" : credit > 0 ? "text-warning-700" : "text-gray-500")}>
            ₹{fmt(over > 0 ? over : credit)}
          </p>
        </div>
      </div>

      {credit > 0 && (
        <div className="flex items-center gap-3 rounded-lg border border-warning-200 bg-warning-50 px-3 py-2 dark:border-warning-500/30 dark:bg-warning-500/10">
          <label className="flex items-center gap-1.5 whitespace-nowrap text-xs font-bold text-warning-700">
            <CalendarDaysIcon className="size-3.5" /> Due Date
          </label>
          <div className="flex-1">
            <DatePicker value={dueDate} onChange={onDue} placeholder="Select due date" />
          </div>
        </div>
      )}
    </div>
  );
});

// ─── HoldPopover — bell icon + list ───────────────────────────────────────────
const HoldPopover = memo(function HoldPopover({
  holds, onResume, onDelete, onClearAll,
}: {
  holds: HoldSale[];
  onResume: (h: HoldSale) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}) {
  return (
    <Popover className="relative">
      <PopoverButton
        className={clsx(
          "flex h-9 items-center gap-2 rounded-lg px-3 text-sm font-semibold outline-none transition",
          holds.length > 0
            ? "border border-warning-300 bg-warning-50 text-warning-700 hover:bg-warning-100"
            : "bg-gray-100 text-gray-500 hover:bg-gray-200 dark:bg-dark-700 dark:text-dark-300",
        )}
      >
        <BellIcon className={clsx("size-4.5", holds.length > 0 && "animate-pulse")} />
        <span className="hidden lg:inline">Hold List</span>
        {holds.length > 0 && (
          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white">
            {holds.length}
          </span>
        )}
      </PopoverButton>

      <PopoverPanel anchor={{ to: "bottom end", gap: 8 }}
        className="z-[90] w-[440px] max-w-[92vw] overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl outline-none dark:border-dark-500 dark:bg-dark-750">
        {({ close }) => (
          <>
            <div className="flex items-center justify-between bg-warning-500 px-4 py-3 text-white">
              <h3 className="flex items-center gap-2 text-sm font-bold"><PauseIcon className="size-4" /> Hold Sales ({holds.length})</h3>
              <div className="flex items-center gap-2">
                {holds.length > 1 && (
                  <button type="button" onClick={onClearAll} className="rounded-md bg-white/20 px-2.5 py-1 text-xs font-semibold hover:bg-white/30">Clear all</button>
                )}
                <button type="button" onClick={() => close()} className="rounded-md p-1 hover:bg-white/20"><XMarkIcon className="size-4.5" /></button>
              </div>
            </div>

            <div className="max-h-[65vh] overflow-y-auto">
              {holds.length === 0 ? (
                <div className="flex flex-col items-center py-12 text-gray-300">
                  <PauseIcon className="size-10" />
                  <p className="mt-3 text-sm font-medium text-gray-400">No held sales</p>
                  <p className="mt-1 text-xs text-gray-300">Items add karke "HOLD" dabao</p>
                </div>
              ) : holds.map((h) => (
                <div key={h.id} className="border-b border-gray-100 px-4 py-3 last:border-0 hover:bg-warning-50/40 dark:border-dark-600">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="flex items-center gap-1.5 truncate text-sm font-bold text-gray-800 dark:text-dark-50">
                        <UserIcon className="size-3.5 shrink-0 text-primary-500" /> {h.customerName || "No customer"}
                      </p>
                      <p className="mt-0.5 text-xs text-gray-400">{fmtHeld(h.heldAt)} · {h.count} item{h.count > 1 ? "s" : ""}</p>
                    </div>
                    <p className="shrink-0 text-base font-black text-primary-600">₹{fmt(h.grand)}</p>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {h.cart.slice(0, 4).map((c) => (
                      <span key={c.uid} className="max-w-[190px] truncate rounded-md bg-gray-100 px-2 py-0.5 text-xs text-gray-600 dark:bg-dark-600 dark:text-dark-200">
                        {c.itemName} × {c.qty}
                      </span>
                    ))}
                    {h.cart.length > 4 && <span className="py-0.5 text-xs text-gray-400">+{h.cart.length - 4} more</span>}
                  </div>
                  {h.form.narration && <p className="mt-1.5 truncate text-xs text-gray-400">📝 {h.form.narration}</p>}
                  <div className="mt-2.5 flex gap-2">
                    <Button color="success" className="h-9 flex-1 gap-1.5" onClick={() => { onResume(h); close(); }}>
                      <PlayIcon className="size-4" /> Continue
                    </Button>
                    <Button variant="outlined" color="error" className="h-9 px-3" onClick={() => onDelete(h.id)} title="Delete hold">
                      <TrashIcon className="size-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </PopoverPanel>
    </Popover>
  );
});

// ─── CartLine — memo + local calc ─────────────────────────────────────────────
const CartLine = memo(function CartLine({
  item, gstOn, sameState, onField, onFix, onStep, onDelete,
}: {
  item: CartItem; gstOn: boolean; sameState: boolean;
  onField: (uid: number, f: "qty" | "price" | "disc", v: string) => void;
  onFix: (uid: number) => void;
  onStep: (uid: number, d: number) => void;
  onDelete: (uid: number) => void;
}) {
  const L = useMemo(() => calcLine(item, gstOn, sameState), [item, gstOn, sameState]);
  const over = toNum(item.qty) > item.stock;
  const sel = (e: React.FocusEvent<HTMLInputElement>) => e.target.select();
  const mini = "mb-0.5 block text-[11px] font-semibold text-gray-500 dark:text-dark-300";

  return (
    <div className="my-2 rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-dark-500 dark:bg-dark-800">
      <div className="flex items-start justify-between gap-2">
        <p className="flex-1 text-sm font-bold leading-snug text-gray-800 dark:text-dark-50">{item.itemName}</p>
        <button type="button" onClick={() => onDelete(item.uid)} title="Remove item"
          className="shrink-0 rounded-md p-1.5 text-red-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10">
          <TrashIcon className="size-4" />
        </button>
      </div>

      <div className="mt-1 flex flex-wrap gap-1.5">
        {item.hsnCode && <span className="rounded bg-gray-100 px-1.5 py-0.5 font-mono text-[11px] text-gray-500 dark:bg-dark-600">HSN: {item.hsnCode}</span>}
        {item.taxRate > 0 && <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[11px] text-purple-600 dark:bg-purple-500/10">GST {item.taxSlab}%</span>}
        {toNum(item.disc) > 0 && <span className="rounded bg-success-50 px-1.5 py-0.5 text-[11px] text-success-600 dark:bg-success-500/10">{item.disc}% off</span>}
        <span className={clsx("rounded px-1.5 py-0.5 text-[11px]", over ? "bg-red-100 font-bold text-red-600" : "bg-gray-100 text-gray-500 dark:bg-dark-600")}>
          Stock: {item.stock}{over ? " — insufficient!" : ""}
        </span>
      </div>

      <div className="mt-2.5 grid grid-cols-[auto_1fr_auto] items-end gap-3">
        <div>
          <span className={mini}>Qty</span>
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => onStep(item.uid, -1)}
              className="flex size-7 items-center justify-center rounded-full bg-gray-200 text-gray-700 hover:bg-gray-300 dark:bg-dark-600 dark:text-dark-100">
              <MinusIcon className="size-3.5" />
            </button>
            <input type="text" inputMode="decimal" value={item.qty} onFocus={sel}
              onChange={(e) => onField(item.uid, "qty", e.target.value)} onBlur={() => onFix(item.uid)}
              className={clsx(cellInput, "w-14 text-center font-bold", over && "!border-red-400")} />
            <button type="button" onClick={() => onStep(item.uid, 1)}
              className="flex size-7 items-center justify-center rounded-full bg-primary-600 text-white hover:bg-primary-700">
              <PlusIcon className="size-3.5" />
            </button>
          </div>
        </div>
        <div>
          <span className={mini}>Price (₹)</span>
          <input type="text" inputMode="decimal" value={item.price} onFocus={sel} placeholder="Price"
            onChange={(e) => onField(item.uid, "price", e.target.value)} onBlur={() => onFix(item.uid)}
            className={clsx(cellInput, "w-full")} />
        </div>
        <div>
          <span className={mini}>Disc %</span>
          <input type="text" inputMode="decimal" value={item.disc} onFocus={sel} placeholder="0"
            onChange={(e) => onField(item.uid, "disc", e.target.value)} onBlur={() => onFix(item.uid)}
            className={clsx(cellInput, "w-[72px] text-center")} />
        </div>
      </div>

      <div className="mt-2.5 flex items-center justify-between rounded-lg bg-primary-50 px-3 py-1.5 dark:bg-primary-500/10">
        <div className="flex gap-5">
          <div><p className="text-[11px] text-gray-500">Basic</p><p className="text-xs font-semibold text-gray-700 dark:text-dark-100">₹{fmt(L.basic)}</p></div>
          <div><p className="text-[11px] text-gray-500">Disc</p><p className="text-xs font-semibold text-success-600">-₹{fmt(L.discount)}</p></div>
          <div><p className="text-[11px] text-gray-500">Tax</p><p className="text-xs font-semibold text-purple-600">₹{fmt(L.tax)}</p></div>
        </div>
        <div className="text-right"><p className="text-[11px] text-gray-500">Net</p><p className="text-base font-black text-primary-700 dark:text-primary-300">₹{fmt(L.net)}</p></div>
      </div>
    </div>
  );
});

// ─── ItemsPanel — apni state: yahan typing se billing side re-render nahi hoti ─
const ItemsPanel = memo(function ItemsPanel({
  onAdd, refreshKey,
}: { onAdd: (row: SaleItem) => void; refreshKey: number }) {
  const [branchType, setBranchType] = useState<string | null>(null);
  const [items, setItems] = useState<SaleItem[]>([]);
  const [baseItems, setBaseItems] = useState<SaleItem[]>([]); // bina search ka pehla page (instant filter + barcode)
  const [itemsLoading, setItemsLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [barcodeValue, setBarcodeValue] = useState("");
  const [scanning, setScanning] = useState(false);

  const barcodeRef = useRef<HTMLInputElement>(null);
  const reqId = useRef(0);
  const cache = useRef<Map<string, { t: number; rows: SaleItem[]; more: boolean }>>(new Map());
  const baseRef = useRef<SaleItem[]>([]);
  baseRef.current = baseItems;
  const nextOffset = useRef(0);

  const variantFields = VARIANT_BY_BRANCH[branchType || ""] || [];

  useEffect(() => {
    Get("pos/user-branch/")
      .then((r: any) => setBranchType((r?.data ?? r)?.branch_type ?? null))
      .catch(() => { /* ignore */ });
  }, []);

  /** offset = server offset, append = Load more */
  const loadItems = useCallback(async (term: string, offset: number, append: boolean) => {
    const id = ++reqId.current;

    const apply = (page: SaleItem[], more: boolean) => {
      nextOffset.current = offset + page.length;
      setHasMore(more);
      if (append) {
        setItems((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          return [...prev, ...page.filter((r) => !seen.has(r.id))];
        });
      } else {
        setItems(page);
        if (!term) setBaseItems(page);
      }
    };

    const key = `${term.toLowerCase()}|${offset}`;
    const hit = cache.current.get(key);
    if (hit && Date.now() - hit.t < CACHE_TTL_MS) {
      apply(hit.rows, hit.more);
      setItemsLoading(false);
      return;
    }

    setItemsLoading(true);
    try {
      const res: any = await Get("pos/sale-search-item/", {
        ...(term ? { query: term } : {}),
        limit: GRID_LIMIT + 1,
        offset,
      });
      if (id !== reqId.current) return;
      const mapped = extractRows(res?.data ?? res).map(mapGridRow);
      const page = mapped.slice(0, GRID_LIMIT);
      const more = mapped.length > GRID_LIMIT;
      if (cache.current.size > 100) cache.current.clear();
      cache.current.set(key, { t: Date.now(), rows: page, more });
      apply(page, more);
      if (!term && offset === 0 && page.length === 0) toast.info("No items in stock");
    } catch {
      if (id === reqId.current && !term) toasterrormsg("Failed to load items");
    } finally {
      if (id === reqId.current) setItemsLoading(false);
    }
  }, []);

  const loadMore = () => {
    if (!hasMore || itemsLoading) return;
    loadItems(debouncedSearch, nextOffset.current, true);
  };

  // debounce
  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(searchTerm.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [searchTerm]);

  // server ka jawab aane tak instant local filter
  useEffect(() => {
    const tokens = searchTerm.toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return;
    setItems(
      baseItems.filter((i: any) => {
        const text = `${i.itemName} ${i.hsn} ${i.barcode} ${i.size} ${i.color} ${i.srno}`.toLowerCase();
        return tokens.every((t) => text.includes(t));
      }),
    );
  }, [searchTerm, baseItems]);

  // sale save hone ke baad cache saaf -> fresh stock
  useEffect(() => { cache.current.clear(); }, [refreshKey]);

  // naya search / branch ready / refresh -> server se pehla page
  useEffect(() => {
    if (!branchType) return;
    loadItems(debouncedSearch, 0, false);
  }, [branchType, debouncedSearch, refreshKey, loadItems]);

  const handleBarcode = async (barcode: string) => {
    const b = barcode.trim();
    if (!b || scanning) return;
    setScanning(true);
    try {
      const local = baseRef.current.find((i) => i.barcode && i.barcode.toLowerCase() === b.toLowerCase());
      if (local) { onAdd(local); return; } // instant
      const r: any = await Get("pos/sale-search-item/", { barcode: b });
      const row = extractRows(r?.data ?? r)[0];
      if (row) onAdd(mapGridRow(row));
      else toasterrormsg(`No item with barcode "${b}"`);
    } catch {
      toasterrormsg("Barcode search failed");
    } finally {
      setBarcodeValue("");
      setScanning(false);
      setTimeout(() => barcodeRef.current?.focus(), 0);
    }
  };

  const handleCameraScan = async () => {
    try {
      const v = await scanBarcodeWithCamera?.();
      if (v) await handleBarcode(v);
    } catch (e: any) {
      if (!/cancel/i.test(String(e?.message || e))) toasterrormsg(e?.message || "Camera scan failed");
    }
  };

  const heads = [
    "Item", "HSN", "Barcode",
    ...variantFields.map((f) => f.charAt(0).toUpperCase() + f.slice(1)),
    "Unit", "Price", "Tax%", "Stock", "Add",
  ];

  return (
    <div className="flex max-h-[75vh] min-h-0 min-w-0 flex-col overflow-hidden border-gray-200 bg-white dark:border-dark-600 dark:bg-dark-750 lg:max-h-none lg:flex-1 lg:border-r">
      {/* search + toggle + barcode */}
      <div className="shrink-0 space-y-3 border-b border-gray-200 p-4 dark:border-dark-600">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1">
            <MagnifyingGlassIcon className="absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-gray-400" />
            <Input
              placeholder="Search by name, HSN, barcode, size, color..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              classNames={{ input: "h-10 pl-9 text-sm" }}
            />
          </div>
          <div className="flex items-center gap-2">
            <div className="flex gap-0.5 rounded-lg bg-gray-100 p-0.5 dark:bg-dark-700">
              {([["grid", Squares2X2Icon], ["list", ListBulletIcon]] as const).map(([m, Icon]) => (
                <button key={m} type="button" onClick={() => setViewMode(m)} title={`${m} view`}
                  className={clsx("rounded-md p-2 transition",
                    viewMode === m ? "bg-white text-primary-600 shadow dark:bg-dark-600" : "text-gray-400 dark:text-dark-400")}>
                  <Icon className="size-4" />
                </button>
              ))}
            </div>
            <Badge variant="soft" color="primary" className="whitespace-nowrap text-xs font-semibold">
              {items.length}{hasMore ? "+" : ""} items{itemsLoading && " ..."}
            </Badge>
          </div>
        </div>

        <div className="flex gap-2">
          <div className="relative flex-1">
            <QrCodeIcon className="absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-primary-500" />
            {scanning && <div className="absolute right-3 top-1/2 z-10 size-4 -translate-y-1/2 animate-spin rounded-full border-2 border-primary-500 border-t-transparent" />}
            <Input
              ref={barcodeRef}
              value={barcodeValue}
              onChange={(e) => setBarcodeValue(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); handleBarcode(barcodeValue); } }}
              placeholder="Scan barcode here (Enter to confirm)"
              autoComplete="off"
              classNames={{ input: "h-10 pl-9 font-mono text-sm" }}
              disabled={scanning}
            />
          </div>
          <Button color="primary" onClick={() => handleBarcode(barcodeValue)} disabled={scanning || !barcodeValue.trim()} className="gap-1.5">
            <QrCodeIcon className="size-4" /> Scan
          </Button>
          {isNativeApp() && scanBarcodeWithCamera && (
            <Button color="success" onClick={handleCameraScan} className="gap-1.5">
              <CameraIcon className="size-4" /> Camera
            </Button>
          )}
        </div>
      </div>

      {/* grid / list body — neeche scroll par agla page auto load */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4"
        onScroll={(e) => {
          const t = e.currentTarget;
          if (t.scrollHeight - t.scrollTop - t.clientHeight < 400) loadMore();
        }}>
        {viewMode === "grid" ? (
          <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(168px, 1fr))" }}>
            {items.map((item) => (
              <ProductCard key={item.id} item={item} onAdd={onAdd} branchType={branchType} />
            ))}
            {items.length === 0 && !itemsLoading && (
              <div className="col-span-full flex flex-col items-center py-20 text-gray-300 dark:text-dark-500">
                <TagIcon className="size-12" />
                <p className="mt-3 text-sm font-medium">No items found</p>
              </div>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-primary-600 text-white">
                <tr>
                  {heads.map((h) => (
                    <th key={h} className="whitespace-nowrap px-3 py-2.5 text-left text-xs font-semibold uppercase">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}
                    className={clsx("border-b border-gray-100 hover:bg-primary-50/40 dark:border-dark-700", item.stock <= 0 && "opacity-40")}>
                    <td className="px-3 py-2.5 font-semibold text-gray-800 dark:text-dark-100">{item.itemName}</td>
                    <td className="px-3 py-2.5 text-xs text-gray-500">{item.hsn}</td>
                    <td className="px-3 py-2.5 text-xs text-primary-600">{item.barcode || "-"}</td>
                    {variantFields.map((f) => (
                      <td key={f} className="px-3 py-2.5 text-xs text-gray-600 dark:text-dark-200">{(item as any)[f] ?? "-"}</td>
                    ))}
                    <td className="px-3 py-2.5 text-xs text-gray-500">{item.unit}</td>
                    <td className="px-3 py-2.5 text-right font-bold text-primary-600">₹{Number(item.salesPrice).toFixed(2)}</td>
                    <td className="px-3 py-2.5 text-center text-xs font-semibold text-info-600">{item.taxPercent}%</td>
                    <td className="px-3 py-2.5 text-center">
                      <Badge color={item.stock > 5 ? "success" : item.stock > 0 ? "warning" : "error"} variant="soft" className="text-xs font-bold">
                        {item.stock}
                      </Badge>
                    </td>
                    <td className="px-3 py-2.5 text-center">
                      <Button type="button" color="primary" onClick={() => onAdd(item)} disabled={item.stock <= 0} className="h-7 gap-1 rounded-md px-2 text-xs">
                        <PlusIcon className="size-3" /> Add
                      </Button>
                    </td>
                  </tr>
                ))}
                {items.length === 0 && !itemsLoading && (
                  <tr><td colSpan={heads.length} className="py-10 text-center text-gray-400">No items found</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {hasMore && (
          <div className="mt-4 text-center">
            <Button type="button" variant="outlined" className="h-9 rounded-lg px-6 text-sm" onClick={loadMore} disabled={itemsLoading}>
              {itemsLoading ? "Loading..." : "Load more"}
            </Button>
          </div>
        )}
        {!hasMore && items.length > 0 && !itemsLoading && (
          <p className="mt-4 text-center text-xs text-gray-400">All items loaded</p>
        )}
      </div>
    </div>
  );
});

// ─── Main page ────────────────────────────────────────────────────────────────
export default function SalesEntryForm2() {
  const navigate = useNavigate();
  const { checkLocation } = useBranchLocationCheck();

  // cart
  const [cart, setCart] = useState<CartItem[]>([]);
  const uidRef = useRef(1);

  // customers + config
  const [customers, setCustomers] = useState<any[]>([]);
  const [customerId, setCustomerId] = useState("");
  const customerIdRef = useRef("");
  customerIdRef.current = customerId;
  const defaultCustomerRef = useRef("");
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [gstOn, setGstOn] = useState(true);
  const [branchState, setBranchState] = useState("");

  // bill form (payment terms / account ab payRows me hain)
  const [billNo, setBillNo] = useState("");
  const [form, setForm] = useState(() => ({
    date: localToday(), dueDate: "",
    narration: "", freight: "", other: "", round: "", referralCode: "",
  }));
  const setF = useCallback((k: string, v: string) => setForm((p) => ({ ...p, [k]: v })), []);
  const [referral, setReferral] = useState<any>(null);
  const [showRef, setShowRef] = useState(false);
  const [refKey, setRefKey] = useState(0); // hold resume par referral input remount

  // split payment
  const [cashAccts, setCashAccts] = useState<{ id: string; label: string }[]>([]);
  const [bankAccts, setBankAccts] = useState<{ id: string; label: string }[]>([]);
  const payIdRef = useRef(1);
  const [payRows, setPayRows] = useState<PayRow[]>(() => [
    { id: 0, kind: "cash", account: "", amount: "", auto: true, bankMode: "UPI" },
  ]);

  const mkRow = useCallback((kind: "cash" | "bank", auto: boolean): PayRow => {
    const list = kind === "cash" ? cashAccts : bankAccts;
    return {
      id: payIdRef.current++, kind, auto, amount: "", bankMode: "UPI",
      account: list.length === 1 ? list[0].id : "", // ek hi account ho to auto-select
    };
  }, [cashAccts, bankAccts]);

  // accounts load hone ke baad, khaali row me (agar ek hi option ho) account select
  useEffect(() => {
    setPayRows((prev) => prev.map((r) => {
      if (r.account) return r;
      const list = r.kind === "cash" ? cashAccts : bankAccts;
      return list.length === 1 ? { ...r, account: list[0].id } : r;
    }));
  }, [cashAccts, bankAccts]);

  const onPreset = useCallback((k: "cash" | "bank" | "credit") => {
    setPayRows(k === "credit" ? [] : [mkRow(k, true)]);
    if (k !== "credit") setF("dueDate", "");
  }, [mkRow, setF]);
  const onPayAdd = useCallback((kind: "cash" | "bank") => {
    setPayRows((p) => [...p, mkRow(kind, p.length === 0)]);
  }, [mkRow]);
  const onPayChange = useCallback((id: number, patch: Partial<PayRow>) => {
    setPayRows((p) => p.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }, []);
  const onPayRemove = useCallback((id: number) => setPayRows((p) => p.filter((r) => r.id !== id)), []);

  // submit / receipt
  const [submitAction, setSubmitAction] = useState<null | "save" | "print">(null);
  const submittingRef = useRef(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [savedSaleId, setSavedSaleId] = useState<number | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const isSubmitting = submitAction !== null;
  const taxAccounts = useTaxAccounts();

  // layout: desktop par page screen ke andar fit (left scroll | right fixed + sirf cart scroll)
  const rootRef = useRef<HTMLDivElement>(null);
  const [rootH, setRootH] = useState<string>("100dvh");
  const [isDesktop, setIsDesktop] = useState(() => window.innerWidth >= 1024);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);
  useLayoutEffect(() => {
    const fit = () => {
      const top = rootRef.current?.getBoundingClientRect().top || 0;
      setRootH(`calc(100dvh - ${Math.max(0, Math.round(top))}px)`);
      setIsDesktop(window.innerWidth >= 1024);
      setIsMobile(window.innerWidth < 768);
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  useEffect(() => {
    if (!isDesktop) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [isDesktop]);

  // HOLD LIST (localStorage -> dusre module me jaakar wapas aao tab bhi safe)
  const [holds, setHolds] = useState<HoldSale[]>(loadHolds);
  useEffect(() => {
    try { localStorage.setItem(HOLD_KEY, JSON.stringify(holds)); } catch { /* storage full / blocked */ }
  }, [holds]);
  useEffect(() => {
    const h = (e: StorageEvent) => { if (e.key === HOLD_KEY) setHolds(loadHolds()); };
    window.addEventListener("storage", h);
    return () => window.removeEventListener("storage", h);
  }, []);

  // initial loads (parallel)
  useEffect(() => {
    Get("pos/sale-pos-config/")
      .then((r: any) => {
        const d = r?.data ?? r;
        setGstOn(!!d.sales_gst_toggle);
        setBranchState(d.branch_state || "");
      })
      .catch(() => toasterrormsg("POS config load failed"));

    Get("pos/voucher/generate/?type=SI")
      .then((r: any) => setBillNo((r?.data ?? r)?.voucher_no ?? ""))
      .catch(() => toasterrormsg("Voucher no failed"));

    const mapAcct = (a: any) => ({ id: String(a.id), label: a.account_name ?? a.name ?? "" });
    Get("pos/account-terms-type/?terms=Cash")
      .then((r: any) => setCashAccts(extractRows(r?.data ?? r).map(mapAcct)))
      .catch(() => toasterrormsg("Cash accounts load failed"));
    Get("pos/account-terms-type/?terms=Bank")
      .then((r: any) => setBankAccts(extractRows(r?.data ?? r).map(mapAcct)))
      .catch(() => toasterrormsg("Bank accounts load failed"));

    (async () => {
      try {
        const [d, list]: any[] = await Promise.all([Get("pos/default-customer/"), Get("pos/customers/")]);
        setCustomers(extractRows(list?.data ?? list));
        const body = d?.data ?? d;
        const def = body?.customer ?? body;
        if (def?.id) {
          defaultCustomerRef.current = String(def.id);
          setCustomerId(String(def.id));
        }
      } catch (e) {
        console.error(e);
      }
    })();
  }, []);

  const customerState = useMemo(
    () => customers.find((c) => String(c.id) === customerId)?.state || "",
    [customers, customerId],
  );
  const sameState = norm(branchState) === norm(customerState);

  // ── cart actions ──
  const addItemToCart = useCallback((row: SaleItem) => {
    if (!customerIdRef.current) { toasterrormsg("Select a customer first"); return; }
    if (row.stock <= 0) { toasterrormsg(`"${row.itemName}" out of stock`); return; }
    const price = row.unitSupportsFractional && row.perUnitPrice > 0 ? row.perUnitPrice : row.salesPrice;

    setCart((prev) => {
      const idx = prev.findIndex((i) => i.itemId === row.itemId && i.variantId === row.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty: String(round2(toNum(copy[idx].qty) + 1)) };
        return copy;
      }
      const taxRate = parseFloat(String(row.taxPercent).replace("%", "")) || 0;
      return [{
        uid: uidRef.current++, itemId: row.itemId, variantId: row.id,
        itemName: row.itemName, hsnCode: row.hsn, unit: row.unit,
        taxSlab: String(row.taxPercent), taxRate, stock: Number(row.stock) || 0,
        frac: !!row.unitSupportsFractional,
        qty: "1", price: String(price ?? 0), disc: "0",
      }, ...prev];
    });
    toast.success(`✓ ${row.itemName}`, { id: "add", duration: 600 });
  }, []);

  const onField = useCallback((uid: number, f: "qty" | "price" | "disc", raw: string) => {
    setCart((prev) => prev.map((c) => {
      if (c.uid !== uid) return c;
      let v = cleanNum(raw, f !== "qty" || c.frac);
      if (f === "disc" && toNum(v) > 100) v = "100";
      return { ...c, [f]: v };
    }));
  }, []);

  const onFix = useCallback((uid: number) => {
    setCart((prev) => prev.map((c) => {
      if (c.uid !== uid) return c;
      const tidy = (s: string, def: string) => (s === "" || s === "." || s === "-" ? def : String(toNum(s)));
      const qty = toNum(c.qty) > 0 ? String(toNum(c.qty)) : "1";
      return { ...c, qty, price: tidy(c.price, "0"), disc: tidy(c.disc, "0") };
    }));
  }, []);

  const onStep = useCallback((uid: number, d: number) => {
    setCart((prev) => prev.map((c) => (c.uid === uid ? { ...c, qty: String(Math.max(1, round2(toNum(c.qty) + d))) } : c)));
  }, []);

  const onDelete = useCallback((uid: number) => setCart((p) => p.filter((i) => i.uid !== uid)), []);
  const onCustomerAdded = useCallback((c: any) => {
    setCustomers((p) => [...p, c]);
    setCustomerId(String(c.id));
  }, []);
  const onVerified = useCallback((d: any) => setReferral(d), []);

  // ── totals ──
  const totals = useMemo(() => {
    const t = { basic: 0, discount: 0, tax: 0, net: 0, cgst: 0, sgst: 0, igst: 0 };
    for (const c of cart) {
      const L = calcLine(c, gstOn, sameState);
      t.basic += L.basic; t.discount += L.discount; t.tax += L.tax; t.net += L.net;
      t.cgst += L.cgst; t.sgst += L.sgst; t.igst += L.igst;
    }
    return t;
  }, [cart, gstOn, sameState]);

  const freight = toNum(form.freight), other = toNum(form.other), roundAmt = toNum(form.round);
  const grandTotal = round2(totals.net + freight + other + roundAmt);
  const pay = useMemo(() => resolvePay(payRows, grandTotal), [payRows, grandTotal]);

  // ── HOLD actions ──
  /** Bill ko fresh state me lao (cart, payment, charges, referral, customer) */
  const resetBill = useCallback(() => {
    setCart([]);
    setPayRows([mkRow("cash", true)]);
    setForm((p) => ({ ...p, dueDate: "", narration: "", freight: "", other: "", round: "", referralCode: "" }));
    setReferral(null);
    setShowRef(false);
    setRefKey((k) => k + 1);
    setCustomerId(defaultCustomerRef.current);
  }, [mkRow]);

  const snapshotCurrent = (): HoldSale => ({
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    heldAt: Date.now(),
    customerId,
    customerName: customers.find((c) => String(c.id) === customerId)?.account_name || "",
    cart,
    payRows,
    form: {
      dueDate: form.dueDate, narration: form.narration, freight: form.freight,
      other: form.other, round: form.round, referralCode: form.referralCode,
    },
    referral,
    grand: grandTotal,
    count: cart.length,
  });

  const holdSale = () => {
    if (cart.length === 0) { toasterrormsg("Add items first to hold a sale"); return; }
    setHolds((p) => [snapshotCurrent(), ...p]);
    resetBill();
    toastsuccessmsg("Sale put on hold — bell icon se continue kar sakte ho");
  };

  const resumeHold = (h: HoldSale) => {
    let next = holds.filter((x) => x.id !== h.id);
    if (cart.length > 0) { // current bill kho na jaye -> use bhi hold me daalo
      next = [snapshotCurrent(), ...next];
      toast.info("Current bill was also added to the hold list");
    }
    setHolds(next);

    uidRef.current = Math.max(uidRef.current, ...h.cart.map((c) => c.uid + 1), 1);
    payIdRef.current = Math.max(payIdRef.current, ...h.payRows.map((r) => r.id + 1), 1);

    setCart(h.cart);
    setPayRows(h.payRows);
    setCustomerId(h.customerId);
    setForm((p) => ({ ...p, ...h.form, date: localToday() }));
    setReferral(h.referral || null);
    setShowRef(!!h.form.referralCode);
    setRefKey((k) => k + 1);
    toastsuccessmsg(`${h.customerName || "Sale"} bill restored`);
  };

  const deleteHold = (id: string) => {
    if (!window.confirm("Delete this held sale?")) return;
    setHolds((p) => p.filter((h) => h.id !== id));
  };
  const clearHolds = () => {
    if (!window.confirm("Delete all held sales?")) return;
    setHolds([]);
  };

  // ── submit ──
  const validate = (): string | null => {
    if (!customerId) return "Select a customer";
    if (cart.length === 0) return "Add at least one item";
    if (cart.some((c) => toNum(c.qty) <= 0)) return "Quantity must be greater than 0";
    if (pay.over > 0) return `Received amount is ₹${fmt(pay.over)} more than the bill total`;
    for (let i = 0; i < payRows.length; i++) {
      if (pay.amounts[i] > 0 && !payRows[i].account)
        return `Select a ${payRows[i].kind === "cash" ? "Cash" : "Bank"} account`;
    }
    if (pay.credit > 0 && !form.dueDate) return "Select a Due Date for the balance (Credit) amount";
    if (form.referralCode.trim() && !referral) return "Verify the referral code or leave it empty";
    return null;
  };

  const buildPayload = () => {
    const lines = cart.map((c) => ({ c, L: calcLine(c, gstOn, sameState) }));
    const payments = payRows
      .map((r, i) => ({ r, amt: pay.amounts[i] }))
      .filter((x) => x.amt > 0)
      .map(({ r, amt }) => ({ mode: r.kind, account: Number(r.account), amount: amt, bank_mode: r.bankMode }));

    const hasCash = payments.some((p) => p.mode === "cash");
    const hasBank = payments.some((p) => p.mode === "bank");
    const terms = pay.credit > 0 ? "Credit" : hasCash && hasBank ? "Split" : hasBank ? "Bank" : "Cash";

    return {
      date: form.date, customer: Number(customerId),
      payment_terms: terms, // final decision server ka
      payments, // cash/bank rows (balance = credit)
      narration: form.narration || "",
      dueDate: pay.credit > 0 ? form.dueDate || null : null,
      total_basic: totals.basic, total_discount: totals.discount, total_tax: totals.tax, grand_total: grandTotal,
      frightcharge: freight, otherexpnse: other, roundamount: roundAmt,
      referral_code: form.referralCode.trim() || null,
      referral_agent_id: referral?.agent_id || null,
      items: lines.map(({ c, L }) => ({
        item_id: c.itemId, variant_id: c.variantId, hsn_code: c.hsnCode,
        qty: toNum(c.qty), price: toNum(c.price), unit: c.unit,
        discount_percent: Math.min(100, toNum(c.disc)), tax_percent: c.taxRate,
        basic_amount: L.basic, discount_amount: L.discount, tax_amount: L.tax, net_amount: L.net,
        cgst: fmt(L.cgst), sgst: fmt(L.sgst), igst: fmt(L.igst),
      })),
    };
  };

  const submitSale = async (mode: "save" | "print") => {
    if (submittingRef.current) return;
    const err = validate();
    if (err) { toasterrormsg(err); return; }

    submittingRef.current = true;
    setSubmitAction(mode);
    try {
      const ok = await checkLocation();
      if (!ok) return;

      const tid = toast.loading("Saving sale... please wait, don't click again.");
      try {
        const r: any = await Post("pos/salesentry-create/", buildPayload());
        const d = r?.data ?? r;
        toast.success("Sale saved successfully!", { id: tid });
        if (Array.isArray(d?.stock_alerts)) d.stock_alerts.forEach((m: any) => toasterrormsg(m));

        setCart([]);
        setPayRows([mkRow("cash", true)]); // payment reset
        setF("dueDate", "");
        setRefreshKey((k) => k + 1); // fresh stock
        if (mode === "print") {
          setSavedSaleId(Number(d?.id ?? 0));
          setShowReceiptModal(true);
        } else {
          navigate(LIST_ROUTE);
        }
      } catch (e: any) {
        toast.error(e?.response?.data?.error || "Error saving sale", { id: tid });
      }
    } finally {
      submittingRef.current = false;
      setSubmitAction(null);
    }
  };

  if (isMobile && MobileSalesEntry) return <MobileSalesEntry />;

  const taxLabel = totals.igst > 0 ? "IGST" : totals.cgst > 0 || totals.sgst > 0 ? "CGST+SGST" : "Tax";
  const taxHint = totals.igst > 0
    ? `${taxAccounts?.SALES_IGST?.account_name || "Sales IGST"} (Cr)`
    : `${taxAccounts?.SALES_CGST?.account_name || "Sales CGST"} + ${taxAccounts?.SALES_SGST?.account_name || "Sales SGST"} (Cr)`;

  // ── render ──
  return (
    <Page title="Sales Entry (POS)">
      <div
        ref={rootRef}
        style={isDesktop ? { height: rootH } : undefined}
        className="flex flex-col overflow-hidden bg-gray-50 dark:bg-dark-900"
      >
        {/* Header */}
        <div className="relative z-30 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-white px-4 py-2.5 shadow-sm dark:border-dark-600 dark:bg-dark-800">
          <div className="flex items-center gap-3">
            <Button variant="outlined" className="h-9 gap-1.5 px-3 text-sm" onClick={() => navigate(LIST_ROUTE)}>
              <ChevronLeftIcon className="size-4" /> Back
            </Button>
            <div className="flex items-center gap-2.5">
              <div className="flex size-9 items-center justify-center rounded-xl bg-primary-600 shadow-md">
                <ShoppingCartIcon className="size-4.5 text-white" />
              </div>
              <div>
                <h1 className="text-base font-black leading-none text-gray-800 dark:text-dark-50">Sales Entry</h1>
                <p className="mt-1 text-xs text-gray-400">Point of Sale</p>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <span className="hidden text-sm text-gray-500 md:block dark:text-dark-300">
              {new Date().toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" })}
            </span>
            <HoldPopover holds={holds} onResume={resumeHold} onDelete={deleteHold} onClearAll={clearHolds} />
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
          {/* LEFT — items (sirf ye hissa scroll hota hai) */}
          <ItemsPanel onAdd={addItemToCart} refreshKey={refreshKey} />

          {/* RIGHT — A: top fixed | B: cart header | C: sirf cart scroll | D: bottom fixed */}
          <div className="flex shrink-0 flex-col overflow-hidden border-t border-gray-200 bg-primary-50/40 dark:border-dark-600 dark:bg-dark-750 lg:min-h-0 lg:w-[520px] lg:border-t-0 xl:w-[580px] 2xl:w-[640px]">
            {/* A. TOP (fixed) */}
            <div className="shrink-0 space-y-2.5 border-b border-gray-200 bg-white/70 px-4 py-3 dark:border-dark-600 dark:bg-dark-800/70">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <FieldLabel><span className="flex items-center gap-1"><CalendarDaysIcon className="size-3" /> Date</span></FieldLabel>
                  <DatePicker value={form.date} onChange={(v: string) => setF("date", v)} placeholder="Select date" />
                </div>
                <div>
                  <FieldLabel><span className="flex items-center gap-1"><DocumentTextIcon className="size-3" /> Invoice No</span></FieldLabel>
                  <div className="flex h-10 items-center truncate rounded-lg border border-gray-200 bg-primary-50 px-3 font-mono text-sm text-primary-700 dark:border-dark-500 dark:bg-dark-800 dark:text-primary-300">
                    {billNo || "Auto Generated"}
                  </div>
                </div>
              </div>

              <PartySelect customers={customers} value={customerId} onChange={setCustomerId} onAddNew={() => setShowAddCustomer(true)} />
              {customerState && (
                <p className="-mt-1 text-[11px] text-gray-400">
                  State: {customerState} · {sameState ? "Same state (CGST + SGST)" : "Other state (IGST)"}
                </p>
              )}

              <div>
                <button type="button" onClick={() => setShowRef((s) => !s)}
                  className="flex items-center gap-1.5 py-0.5 text-xs font-bold text-primary-600">
                  <LinkIcon className="size-3.5" /> Referral code
                  {referral && <span className="text-success-600">✓ {referral.full_name}</span>}
                  <span className="text-gray-400">{showRef ? "▲" : "▼"}</span>
                </button>
                <div className={showRef ? "mt-1.5" : "hidden"}>
                  <ReferralInput key={refKey} value={form.referralCode} onChange={(v) => setF("referralCode", v)} onVerified={onVerified} />
                </div>
              </div>
            </div>

            {/* B. Cart header (fixed) */}
            <div className="flex shrink-0 items-center justify-between border-b border-gray-200 bg-primary-100/60 px-4 py-2 dark:border-dark-600 dark:bg-dark-700">
              <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-primary-700 dark:text-primary-300">
                <ShoppingCartIcon className="size-3.5" /> Items ({cart.length})
              </span>
              <button type="button" onClick={() => setCart([])} disabled={cart.length === 0}
                className="flex items-center gap-1 text-xs font-bold text-red-500 hover:text-red-700 disabled:opacity-40">
                <XMarkIcon className="size-3" /> RESET
              </button>
            </div>

            {/* C. ONLY THIS SCROLLS: cart items */}
            <div className="max-h-[50vh] min-h-[180px] overflow-y-auto px-4 lg:max-h-none lg:min-h-0 lg:flex-1">
              {cart.map((item) => (
                <CartLine key={item.uid} item={item} gstOn={gstOn} sameState={sameState}
                  onField={onField} onFix={onFix} onStep={onStep} onDelete={onDelete} />
              ))}
              {cart.length === 0 && (
                <div className="flex flex-col items-center justify-center py-10 text-primary-200 dark:text-primary-500/30">
                  <ShoppingCartIcon className="size-10" />
                  <p className="mt-3 text-sm font-medium text-primary-300">Cart is empty</p>
                  <p className="mt-1 text-xs text-primary-300">Click items on the left to add them</p>
                  {holds.length > 0 && (
                    <p className="mt-4 flex items-center gap-1.5 rounded-lg border border-warning-200 bg-warning-50 px-3 py-1.5 text-xs font-bold text-warning-700">
                      <BellIcon className="size-3.5" /> {holds.length} hold sale{holds.length > 1 ? "s" : ""} pending — Hold List me dekho
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* D. BOTTOM (fixed): charges, summary, payment, narration, total + buttons */}
            <div className="shrink-0 border-t border-gray-200 bg-white shadow-[0_-4px_12px_rgba(0,0,0,0.08)] dark:border-dark-600 dark:bg-dark-800">
              <div className="grid grid-cols-3 gap-2 px-4 pt-2.5">
                {[
                  { k: "freight", label: "Freight", neg: false },
                  { k: "other", label: "Other", neg: false },
                  { k: "round", label: "Round", neg: true },
                ].map(({ k, label, neg }) => (
                  <div key={k} className="relative">
                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">{label}</span>
                    <input type="text" inputMode="decimal" value={(form as any)[k]} placeholder="0"
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => setF(k, cleanNum(e.target.value, true, neg))}
                      className={clsx(cellInput, "h-9 w-full pl-[3.6rem] pr-2.5 text-right")} />
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2 px-4 pt-2">
                <div className="rounded-lg bg-gray-50 py-1 text-center dark:bg-dark-700">
                  <p className="text-[11px] text-gray-500">Taxable</p>
                  <p className="text-sm font-semibold text-gray-700 dark:text-dark-100">₹{fmt(totals.basic)}</p>
                </div>
                <div className="rounded-lg bg-gray-50 py-1 text-center dark:bg-dark-700">
                  <p className="text-[11px] text-gray-500">Discount</p>
                  <p className="text-sm font-semibold text-success-600">-₹{fmt(totals.discount)}</p>
                </div>
                <div className="rounded-lg bg-gray-50 py-1 text-center dark:bg-dark-700" title={totals.tax > 0 ? `→ ${taxHint}` : ""}>
                  <p className="text-[11px] text-gray-500">{taxLabel}</p>
                  <p className="text-sm font-semibold text-purple-600">₹{fmt(totals.tax)}</p>
                </div>
              </div>

              <PaymentPanel
                rows={payRows} amounts={pay.amounts} paid={pay.paid} credit={pay.credit} over={pay.over}
                grand={grandTotal} cashAccts={cashAccts} bankAccts={bankAccts}
                dueDate={form.dueDate} onDue={(v) => setF("dueDate", v)}
                onPreset={onPreset} onAdd={onPayAdd} onChange={onPayChange} onRemove={onPayRemove}
              />

              <div className="px-4 pb-2">
                <Input value={form.narration} onChange={(e) => setF("narration", e.target.value)} placeholder="Narration (optional)"
                  classNames={{ input: "h-9 text-sm" }} />
              </div>

              <div className="flex items-stretch gap-2 px-4 pb-3">
                <div className="flex min-w-0 flex-1 flex-col justify-center rounded-xl bg-primary-600 px-4 py-2 shadow-md">
                  <span className="text-xs font-bold leading-none text-white/80">Grand Total</span>
                  <span className="truncate text-xl font-black leading-tight text-white">₹{fmt(grandTotal)}</span>
                </div>
                <Button color="warning" onClick={holdSale} disabled={isSubmitting || cart.length === 0} className="h-auto gap-1.5 px-3.5" title="Bill hold karo">
                  <PauseIcon className="size-4" /> HOLD
                </Button>
                <Button onClick={() => submitSale("save")} disabled={isSubmitting} className="h-auto gap-1.5 px-4">
                  {submitAction === "save"
                    ? <><span className="size-4 animate-spin rounded-full border-2 border-white/60 border-t-transparent" /> SAVING</>
                    : <><DocumentCheckIcon className="size-4" /> SAVE</>}
                </Button>
                <Button color="primary" onClick={() => submitSale("print")} disabled={isSubmitting} className="h-auto gap-1.5 whitespace-nowrap px-4">
                  {submitAction === "print"
                    ? <><span className="size-4 animate-spin rounded-full border-2 border-white/60 border-t-transparent" /> SAVING</>
                    : <><PrinterIcon className="size-4" /> FINISH & PRINT</>}
                </Button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <AddCustomerModal open={showAddCustomer} onClose={() => setShowAddCustomer(false)} onAdded={onCustomerAdded} />

      {showReceiptModal && savedSaleId && (
        <SaleReceiptModal
          saleId={savedSaleId}
          open={showReceiptModal}
          onClose={() => {
            setShowReceiptModal(false);
            navigate(LIST_ROUTE);
          }}
        />
      )}
    </Page>
  );
}