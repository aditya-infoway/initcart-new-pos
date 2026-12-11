// src/app/pages/sales-master/sales-return/new.tsx(theme)
import {
  Dialog, DialogPanel, Transition, TransitionChild,
} from "@headlessui/react";
import {
  ArrowLeftIcon, BanknotesIcon, BuildingLibraryIcon,
  CheckCircleIcon, ChevronDownIcon, ChevronUpIcon, ClockIcon,
  DocumentTextIcon, MagnifyingGlassIcon, MapPinIcon,
  PhoneIcon, TrashIcon, UserIcon, XMarkIcon,
} from "@heroicons/react/24/outline";
import clsx from "clsx";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { useNavigate } from "react-router";

import { Page } from "@/components/shared/Page";
import { Badge, Button, Checkbox, Input } from "@/components/ui";
import { Combobox } from "@/components/shared/form/StyledCombobox";
import { Listbox } from "@/components/shared/form/StyledListbox";
import { DatePicker } from "@/components/shared/form/DatePicker";
import {
  Get,
  Post,
  formatDateDDMMYYYY,
  toasterrormsg,
  toastsuccessmsg,
} from "@/ApiHelper";
import {
  BillReturnItem,
  BillSummary,
  calcReturnTotals,
  mapBillReturnItem,
} from "./data";

interface AccountOption { id: number; label: string; }

interface FormValues {
  returnDate: string;
  originalBillNo: string;
  customerId: number | null;
  reason: string;
  approvedBy: string;
  returnType: string;
  paymentTerms: AccountOption | null;
  cashAccount: AccountOption | null;
  bankAccount: AccountOption | null;
  narration: string;
  dueDate: string;
}

const TERMS_OPTIONS: AccountOption[] = [
  { id: 1, label: "Credit" },
  { id: 2, label: "Cash" },
  { id: 3, label: "Bank" },
];

const REASON_OPTIONS = [
  { id: "Damaged", label: "Damaged" },
  { id: "Expired", label: "Expired" },
  { id: "Wrong Item", label: "Wrong Item" },
  { id: "Defective", label: "Defective" },
  { id: "Quality Issue", label: "Quality Issue" },
  { id: "Other", label: "Other" },
];

const today = new Date().toISOString().split("T")[0];

const inr = (v: number | string) =>
  `₹${Number(v || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

// ── Bill Search Modal (with Load More) ─────────────────────────────────────
function BillSearchModal({
  isOpen,
  onClose,
  onSelect,
}: {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (bill: any) => void;
}) {
  const PAGE = 20;
  const [query, setQuery] = useState("");
  const [bills, setBills] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const reqIdRef = useRef(0);

  const loadBills = useCallback(
    async (q: string, offset = 0) => {
      const id = ++reqIdRef.current;
      setLoading(true);
      try {
        const res: any = await Get("pos/sales-bill-search/", {
          type: "sales",
          query: q,
          limit: PAGE,
          offset,
        });
        if (id !== reqIdRef.current) return;
        const body = res?.data ?? res;
        const rows = body?.bills ?? body?.results ?? (Array.isArray(body) ? body : []);
        setBills((prev) => (offset ? [...prev, ...rows] : rows));
        setHasMore(!!body?.has_more);
      } catch {
        if (id === reqIdRef.current) toasterrormsg("Failed to load bills");
      } finally {
        if (id === reqIdRef.current) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setBills([]);
      setHasMore(false);
      return;
    }
    const t = setTimeout(() => loadBills("", 0), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const t = setTimeout(() => loadBills(query.trim(), 0), query ? 300 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-[210]" onClose={onClose}>
        <TransitionChild
          as="div"
          enter="ease-out duration-200"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-150"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
          className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm dark:bg-black/50"
        />
        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <TransitionChild
              as={DialogPanel}
              enter="ease-out duration-200"
              enterFrom="opacity-0 scale-95"
              enterTo="opacity-100 scale-100"
              leave="ease-in duration-150"
              leaveFrom="opacity-100 scale-100"
              leaveTo="opacity-0 scale-95"
              className="w-full max-w-4xl overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-dark-700"
            >
              <div className="flex items-center justify-between bg-primary px-5 py-4">
                <h3 className="text-base font-bold text-white">Search Sales Bill</h3>
                <Button
                  onClick={onClose}
                  variant="flat"
                  isIcon
                  className="size-8 rounded-full text-white hover:bg-white/10"
                >
                  <XMarkIcon className="size-5" />
                </Button>
              </div>
              <div className="border-b border-gray-200 px-5 py-3 dark:border-dark-500">
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  prefix={<MagnifyingGlassIcon className="size-4" />}
                  placeholder="Search by Bill No or Customer Name…"
                  classNames={{ input: "h-9 text-sm" }}
                  autoFocus
                />
              </div>
              <div className="max-h-[55vh] overflow-y-auto overflow-x-auto">
                {loading && bills.length === 0 ? (
                  <div className="flex items-center justify-center py-16">
                    <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  </div>
                ) : bills.length === 0 ? (
                  <div className="py-16 text-center text-sm text-gray-400">No bills found.</div>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-gray-100 dark:bg-dark-800">
                      <tr>
                        {["Bill No", "Customer", "Date", "Amount", ""].map((h) => (
                          <th
                            key={h}
                            className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-semibold uppercase text-gray-600 dark:text-dark-200"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {bills.map((b, i) => (
                        <tr
                          key={i}
                          className="border-t border-gray-100 hover:bg-gray-50 dark:border-dark-600 dark:hover:bg-dark-600"
                        >
                          <td className="px-4 py-2.5 font-medium text-primary-600 dark:text-primary-400">
                            {b.billNo ?? b.bill_no}
                          </td>
                          <td className="px-4 py-2.5 text-gray-700 dark:text-dark-200">
                            {b.partyName__account_name ?? b.customer_name ?? b.party_name}
                          </td>
                          <td className="px-4 py-2.5 whitespace-nowrap text-gray-600 dark:text-dark-200">
                            {formatDateDDMMYYYY(b.date)}
                          </td>
                          <td className="px-4 py-2.5 font-medium tabular-nums text-gray-700 dark:text-dark-200">
                            ₹{Number(b.grand_total).toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5">
                            <Button
                              color="primary"
                              className="h-7 rounded-md px-3 text-xs"
                              onClick={() => {
                                onSelect(b);
                                onClose();
                              }}
                            >
                              Select
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {hasMore && (
                  <div className="py-3 text-center">
                    <Button
                      variant="outlined"
                      className="h-8 px-5 text-xs"
                      onClick={() => loadBills(query.trim(), bills.length)}
                      disabled={loading}
                    >
                      {loading ? "Loading..." : `Load more (${PAGE} at a time)`}
                    </Button>
                  </div>
                )}
              </div>
              <div className="flex justify-end border-t border-gray-200 px-5 py-3 dark:border-dark-500">
                <Button variant="outlined" className="px-6" onClick={onClose}>
                  Close
                </Button>
              </div>
            </TransitionChild>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}

// ── Bill Summary Panel ─────────────────────────────────────────────────────
function BillSummaryPanel({ summary }: { summary: BillSummary }) {
  const [showHistory, setShowHistory] = useState(false);
  const settled = summary.total_paid + summary.total_returned;
  const pct =
    summary.grand_total > 0
      ? Math.min(100, (settled / summary.grand_total) * 100)
      : 0;

  return (
    <div className="overflow-hidden rounded-2xl border border-emerald-200 bg-emerald-50 dark:border-emerald-500/20 dark:bg-emerald-500/10">
      <div className="grid grid-cols-2 divide-x divide-emerald-200 sm:grid-cols-4 dark:divide-emerald-500/20">
        {[
          { label: "Bill Total", value: inr(summary.grand_total), color: "text-emerald-700 dark:text-emerald-300" },
          { label: "Received", value: inr(summary.total_paid), color: "text-blue-600 dark:text-blue-400" },
          { label: "Returned", value: inr(summary.total_returned), color: "text-amber-600 dark:text-amber-400" },
          {
            label: "Pending",
            value: summary.pending_amount <= 0 ? "✓ Fully Settled" : inr(summary.pending_amount),
            color: summary.pending_amount <= 0 ? "text-emerald-600" : "text-error-600 dark:text-error-400",
          },
        ].map(({ label, value, color }) => (
          <div key={label} className="px-4 py-3 text-center">
            <p className="text-xs uppercase tracking-wide text-gray-400 dark:text-dark-400">{label}</p>
            <p className={clsx("mt-0.5 text-base font-bold", color)}>{value}</p>
          </div>
        ))}
      </div>
      <div className="px-4 pb-2">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-dark-500">
          <div
            className="h-full rounded-full bg-gradient-to-r from-blue-400 to-emerald-500 transition-all"
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className="mt-0.5 text-right text-xs text-gray-400">{pct.toFixed(0)}% settled</p>
      </div>
      {summary.payment_history.length > 0 && (
        <>
          <button
            type="button"
            onClick={() => setShowHistory((v) => !v)}
            className="flex w-full items-center justify-between border-t border-emerald-200 px-4 py-2 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/20 dark:text-emerald-300 dark:hover:bg-emerald-500/10"
          >
            <span className="flex items-center gap-2">
              <ClockIcon className="size-3.5" />
              Receipt & Return History ({summary.payment_history.length} entries)
            </span>
            {showHistory ? <ChevronUpIcon className="size-3.5" /> : <ChevronDownIcon className="size-3.5" />}
          </button>
          {showHistory && (
            <div className="overflow-x-auto border-t border-emerald-200 dark:border-emerald-500/20">
              <table className="w-full text-xs">
                <thead className="bg-emerald-100 dark:bg-emerald-500/10">
                  <tr>
                    {["Date", "Voucher", "Type", "Mode", "Amount", "Narration"].map((h) => (
                      <th
                        key={h}
                        className="whitespace-nowrap px-3 py-2 text-left font-semibold text-emerald-800 dark:text-emerald-300"
                      >
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {summary.payment_history.map((e, i) => (
                    <tr
                      key={i}
                      className={clsx(
                        "border-t border-emerald-100 dark:border-emerald-500/10",
                        e.entry_type === "Sale"
                          ? "bg-emerald-50 dark:bg-emerald-500/5"
                          : e.entry_type === "Return"
                            ? "bg-amber-50 dark:bg-amber-900/10"
                            : "",
                      )}
                    >
                      <td className="px-3 py-2 text-gray-600 dark:text-dark-200">
                        {formatDateDDMMYYYY(e.date)}
                      </td>
                      <td className="px-3 py-2 text-emerald-700 dark:text-emerald-400">
                        {e.voucher_no}
                      </td>
                      <td className="px-3 py-2">
                        <Badge
                          color={
                            e.entry_type === "Sale"
                              ? "success"
                              : e.entry_type === "Return"
                                ? "warning"
                                : e.type === "SCR"
                                  ? "secondary"
                                  : e.type === "SBR"
                                    ? "info"
                                    : "success"
                          }
                          variant="soft"
                          className="text-[10px]"
                        >
                          {e.type}
                        </Badge>
                      </td>
                      <td className="px-3 py-2 text-gray-500 dark:text-dark-300">{e.mode}</td>
                      <td
                        className={clsx(
                          "px-3 py-2 font-semibold tabular-nums",
                          e.entry_type === "Sale"
                            ? "text-emerald-600"
                            : e.entry_type === "Return"
                              ? "text-amber-600"
                              : "text-blue-600",
                        )}
                      >
                        {e.entry_type === "Sale" ? "+" : "−"}
                        {inr(e.amount)}
                      </td>
                      <td className="max-w-[150px] truncate px-3 py-2 text-gray-500 dark:text-dark-300">
                        {e.narration || "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="border-t border-emerald-300 bg-emerald-100 font-semibold dark:border-emerald-500/20 dark:bg-emerald-500/10">
                  {[
                    { label: "Bill Total", value: summary.grand_total, color: "text-emerald-700 dark:text-emerald-300" },
                    { label: "Total Settled (Received + Returned)", value: settled, color: "text-blue-700 dark:text-blue-300" },
                    {
                      label: "Pending Amount",
                      value: summary.pending_amount,
                      color: summary.pending_amount <= 0 ? "text-emerald-700" : "text-error-600",
                    },
                  ].map((r) => (
                    <tr key={r.label}>
                      <td colSpan={4} className="px-3 py-2 text-right text-gray-700 dark:text-dark-200">{r.label}</td>
                      <td className={clsx("px-3 py-2 tabular-nums", r.color)}>{inr(r.value)}</td>
                      <td />
                    </tr>
                  ))}
                </tfoot>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Main form ─────────────────────────────────────────────────────────────
export default function NewSalesReturnPage() {
  const navigate = useNavigate();

  const [returnNo, setReturnNo] = useState("Loading…");
  const [billItems, setBillItems] = useState<BillReturnItem[]>([]);
  const [selectedBill, setSelectedBill] = useState<any>(null);
  const [billSummary, setBillSummary] = useState<BillSummary | null>(null);
  const [customerDetails, setCustomerDetails] = useState<any>(null);
  const [loadingBill, setLoadingBill] = useState(false);
  const [billModal, setBillModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cashAccounts, setCashAccounts] = useState<AccountOption[]>([]);
  const [bankAccounts, setBankAccounts] = useState<AccountOption[]>([]);
  const [reasonObj, setReasonObj] = useState<any>(null);

  const {
    control,
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<FormValues>({
    defaultValues: {
      returnDate: today,
      originalBillNo: "",
      customerId: null,
      reason: "",
      approvedBy: "",
      returnType: "Partial",
      paymentTerms: TERMS_OPTIONS[0],
      cashAccount: null,
      bankAccount: null,
      narration: "",
      dueDate: "",
    },
    mode: "onTouched",
  });

  useEffect(() => {
    register("reason", { required: "Required" });
  }, [register]);

  const termsVal = watch("paymentTerms");
  const returnType = watch("returnType");
  const termsLabel = termsVal?.label ?? "Credit";

  useEffect(() => {
    Get("pos/sales-return-voucher/")
      .then((res: any) => {
        const b = res?.data ?? res;
        setReturnNo(b?.voucher_no ?? "Auto");
      })
      .catch(() => toasterrormsg("Failed to generate return number."));
  }, []);

  useEffect(() => {
    if (termsLabel !== "Cash" && termsLabel !== "Bank") return;
    const setList = termsLabel === "Cash" ? setCashAccounts : setBankAccounts;
    Get("pos/account-terms-type/", { terms: termsLabel.toLowerCase() })
      .then((res: any) => {
        const b = res?.data ?? res;
        setList(
          (Array.isArray(b) ? b : b?.results ?? []).map((a: any) => ({
            id: a.id,
            label: a.account_name,
          })),
        );
      })
      .catch(() => {});
  }, [termsLabel]);

  const fetchBillDetails = useCallback(
    async (billNo: string, type = "Partial") => {
      setLoadingBill(true);
      setBillSummary(null);
      try {
        const res: any = await Get(
          `pos/sales-bill-details/${encodeURIComponent(billNo)}/`,
          { return_type: type },
        );
        const data = res?.data ?? res;
        const items = (data.items ?? []).map((i: any) => mapBillReturnItem(i, type));
        setBillItems(items);
        setSelectedBill(data);
        setCustomerDetails({
          name: data.customer_name,
          mobile: data.customer_mobile,
          state: data.customer_state,
          terms: data.payment_terms,
        });
        setBillSummary({
          grand_total: Number(data.grand_total ?? 0),
          total_paid: Number(data.total_paid ?? 0),
          total_returned: Number(data.total_returned ?? 0),
          pending_amount: Number(data.pending_amount ?? 0),
          payment_history: data.payment_history ?? [],
        });
        setValue("originalBillNo", data.bill_no ?? billNo);
        setValue("customerId", Number(data.customer_id ?? 0));
        if (data.payment_terms) {
          const term = TERMS_OPTIONS.find(
            (t) =>
              t.label.toLowerCase() ===
              String(data.payment_terms).toLowerCase(),
          );
          if (term) setValue("paymentTerms", term);
        }
        return data;
      } catch (e: any) {
        toasterrormsg(
          e?.response?.data?.error ?? "Failed to load bill details.",
        );
        return null;
      } finally {
        setLoadingBill(false);
      }
    },
    [setValue],
  );

  const handleReturnTypeChange = useCallback(
    async (type: string) => {
      setValue("returnType", type);
      if (!selectedBill?.bill_no) return;
      if (type === "Full") {
        setBillItems((prev) =>
          prev.map((i) => ({ ...i, return_quantity: i.max_quantity })),
        );
        toastsuccessmsg("Full Return — all available items selected.");
      } else {
        await fetchBillDetails(selectedBill.bill_no, "Partial");
      }
    },
    [selectedBill, fetchBillDetails, setValue],
  );

  const applyItems = (items: BillReturnItem[]) => {
    setBillItems(items);
    const allFull =
      items.length > 0 && items.every((i) => i.return_quantity === i.max_quantity);
    setValue("returnType", allFull ? "Full" : "Partial");
  };

  const updateQty = (id: number, qty: number) => {
    const item = billItems.find((i) => i.id === id);
    if (!item) return;
    if (qty < 0) {
      toasterrormsg("Quantity cannot be negative");
      return;
    }
    if (qty > item.max_quantity) {
      toasterrormsg(`Maximum return quantity is ${item.max_quantity}`);
      return;
    }
    applyItems(billItems.map((i) => (i.id === id ? { ...i, return_quantity: qty } : i)));
  };

  const selectAll = (checked: boolean) =>
    applyItems(
      billItems.map((i) => ({ ...i, return_quantity: checked ? i.max_quantity : 0 })),
    );

  const totals = useMemo(() => calcReturnTotals(billItems), [billItems]);
  const allSelected =
    billItems.length > 0 &&
    billItems.every((i) => i.return_quantity === i.max_quantity);

  const clearForm = () => {
    setBillItems([]);
    setSelectedBill(null);
    setBillSummary(null);
    setCustomerDetails(null);
    setValue("originalBillNo", "");
    setValue("customerId", null);
  };

  const onSubmit = async (values: FormValues) => {
    const selItems = billItems.filter((i) => i.return_quantity > 0);
    if (!selectedBill) {
      toasterrormsg("Select a sales bill first.");
      return;
    }
    if (selItems.length === 0) {
      toasterrormsg("Select at least one item to return.");
      return;
    }
    if (!values.customerId) {
      toasterrormsg("Customer is required.");
      return;
    }
    if (termsLabel === "Cash" && !values.cashAccount) {
      toasterrormsg("Please select a cash account.");
      return;
    }
    if (termsLabel === "Bank" && !values.bankAccount) {
      toasterrormsg("Please select a bank account.");
      return;
    }

    setSaving(true);
    try {
      const ratio = (i: BillReturnItem) =>
        i.max_quantity > 0 ? i.return_quantity / i.max_quantity : 0;
      const res: any = await Post("pos/sales-return-create/", {
        date: values.returnDate,
        due_date: values.dueDate || null,
        original_bill_no: values.originalBillNo,
        customer: values.customerId,
        reason_for_return: values.reason,
        approved_by: values.approvedBy,
        return_type: values.returnType,
        narration: values.narration || "",
        payment_terms: termsLabel,
        cash_account:
          termsLabel === "Cash" ? values.cashAccount?.id : null,
        bank_account:
          termsLabel === "Bank" ? values.bankAccount?.id : null,
        total_basic: totals.basic.toFixed(2),
        total_tax: totals.tax.toFixed(2),
        grand_total: totals.net.toFixed(2),
        items: selItems.map((i) => ({
          sales_item_id: i.sales_item_id,
          item_id: i.item_id,
          variant_id: i.variant_id,
          hsn_code: i.hsn_code,
          batch_no: "",
          return_quantity: i.return_quantity,
          price: i.price,
          discount_percent: 0,
          tax_percent: i.tax_percent,
          basic_amount: (i.basic_amount * ratio(i)).toFixed(2),
          discount_amount: "0.00",
          tax_amount: (i.tax_amount * ratio(i)).toFixed(2),
          net_amount: (i.net_amount * ratio(i)).toFixed(2),
          cgst: 0,
          sgst: 0,
          igst: 0,
        })),
      });
      const body = res?.data ?? res;
      if (body?.stock_alerts?.length)
        body.stock_alerts.forEach((msg: string) => toasterrormsg(msg));
      toastsuccessmsg(
        `Sales Return ${body?.return_no ?? ""} created successfully.`,
      );
      clearForm();
      setTimeout(() => navigate("/sales-return"), 1200);
    } catch (e: any) {
      const d = e?.response?.data;
      const msg =
        d?.error ??
        d?.message ??
        d?.detail ??
        "Failed to save sales return.";
      toasterrormsg(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Page title="New Sales Return">
      <form onSubmit={handleSubmit(onSubmit)}>
        <div className="transition-content w-full space-y-5 pb-32">
          {/* Toolbar */}
          <div className="px-(--margin-x) flex flex-wrap items-center justify-between gap-4 pt-4 pb-1">
            <div className="flex items-center gap-3">
              <Button
                type="button"
                variant="outlined"
                className="h-8 gap-2 rounded-md px-3 text-sm"
                onClick={() => navigate("/sales-return")}
              >
                <ArrowLeftIcon className="size-4" /> Back
              </Button>
              <div>
                <h2 className="text-xl font-medium tracking-wide text-gray-800 dark:text-dark-50">
                  Sales Return Form
                </h2>
                <p className="mt-0.5 text-sm text-gray-500 dark:text-dark-300">
                  Create a return against a sales bill
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-primary/20 bg-primary/5 px-4 py-2 dark:bg-primary/10">
              <DocumentTextIcon className="size-4 text-primary-600 dark:text-primary-400" />
              <span className="text-xs text-gray-500 dark:text-dark-300">
                Return No:
              </span>
              <span className="text-sm font-semibold text-primary-600 dark:text-primary-400">
                {returnNo}
              </span>
            </div>
          </div>

          {/* Return information */}
          <div className="px-(--margin-x)">
            <div className="rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-dark-500 dark:bg-dark-750">
              <div className="border-b border-gray-100 px-5 py-3 dark:border-dark-600">
                <h4 className="text-sm font-semibold text-primary-600 dark:text-primary-400">
                  Return Information
                </h4>
              </div>
              <div className="space-y-4 p-5">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <Controller
                    control={control}
                    name="returnDate"
                    rules={{ required: "Required" }}
                    render={({ field }) => (
                      <DatePicker
                        label={
                          <>
                            Return Date <span className="text-red-500">*</span>
                          </>
                        }
                        value={field.value}
                        onChange={field.onChange}
                        error={errors.returnDate?.message}
                      />
                    )}
                  />
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-gray-700 dark:text-dark-200">
                      Original Bill No <span className="text-red-500">*</span>
                    </label>
                    <div className="flex gap-2">
                      <input
                        {...register("originalBillNo", { required: "Required" })}
                        readOnly
                        placeholder="Search bill…"
                        className="w-full rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-sm dark:border-dark-500 dark:bg-dark-800 dark:text-dark-200"
                      />
                      <Button
                        type="button"
                        color="primary"
                        variant="soft"
                        className="h-9 shrink-0 rounded-lg px-3"
                        onClick={() => setBillModal(true)}
                      >
                        <MagnifyingGlassIcon className="size-4" />
                      </Button>
                    </div>
                    {errors.originalBillNo && (
                      <p className="mt-1 text-xs text-error-600">
                        {errors.originalBillNo.message}
                      </p>
                    )}
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-gray-700 dark:text-dark-200">
                      Return Type
                    </label>
                    <div className="flex gap-2">
                      {["Partial", "Full"].map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => handleReturnTypeChange(t)}
                          className={clsx(
                            "flex-1 rounded-lg border py-2 text-xs font-semibold transition-colors",
                            returnType === t
                              ? "border-primary bg-primary text-white"
                              : "border-gray-300 bg-white text-gray-600 hover:border-primary hover:text-primary dark:border-dark-500 dark:bg-dark-700 dark:text-dark-200",
                          )}
                        >
                          {t}
                        </button>
                      ))}
                    </div>
                  </div>
                  <Controller
                    control={control}
                    name="paymentTerms"
                    render={({ field: { value, onChange } }) => (
                      <Listbox
                        data={TERMS_OPTIONS}
                        displayField="label"
                        placeholder="Payment Terms"
                        label="Payment Terms"
                        value={value ?? null}
                        onChange={(item: any) => {
                          onChange(item);
                          setValue("cashAccount", null);
                          setValue("bankAccount", null);
                        }}
                      />
                    )}
                  />
                  {termsLabel === "Cash" && (
                    <Controller
                      control={control}
                      name="cashAccount"
                      rules={{ required: "Required" }}
                      render={({ field: { value, onChange } }) => (
                        <Listbox
                          data={cashAccounts}
                          displayField="label"
                          placeholder="Select Cash Account *"
                          label={
                            <>
                              <BanknotesIcon className="mr-1 inline size-3.5 text-emerald-500" />
                              Cash Account <span className="text-red-500">*</span>
                            </>
                          }
                          value={value ?? null}
                          onChange={onChange}
                          error={(errors.cashAccount as any)?.message}
                        />
                      )}
                    />
                  )}
                  {termsLabel === "Bank" && (
                    <Controller
                      control={control}
                      name="bankAccount"
                      rules={{ required: "Required" }}
                      render={({ field: { value, onChange } }) => (
                        <Listbox
                          data={bankAccounts}
                          displayField="label"
                          placeholder="Select Bank Account *"
                          label={
                            <>
                              <BuildingLibraryIcon className="mr-1 inline size-3.5 text-sky-500" />
                              Bank Account <span className="text-red-500">*</span>
                            </>
                          }
                          value={value ?? null}
                          onChange={onChange}
                          error={(errors.bankAccount as any)?.message}
                        />
                      )}
                    />
                  )}
                  {termsLabel === "Credit" && (
                    <Controller
                      control={control}
                      name="dueDate"
                      render={({ field }) => (
                        <DatePicker
                          label="Due Date"
                          value={field.value}
                          onChange={field.onChange}
                        />
                      )}
                    />
                  )}
                  <Combobox
                    label={
                      <>
                        Reason for Return <span className="text-red-500">*</span>
                      </>
                    }
                    data={REASON_OPTIONS}
                    displayField="label"
                    searchFields={["label"]}
                    value={reasonObj}
                    onChange={(item: any) => {
                      setReasonObj(item);
                      setValue("reason", item?.id ?? "", { shouldValidate: true });
                    }}
                    placeholder="Select Reason *"
                    error={errors.reason?.message}
                  />
                  <Input
                    {...register("approvedBy", { required: "Required" })}
                    label={
                      <>
                        Approved By <span className="text-red-500">*</span>
                      </>
                    }
                    placeholder="Manager name"
                    classNames={{ input: "h-9 text-sm" }}
                    error={errors.approvedBy?.message}
                  />
                  <div className="sm:col-span-2">
                    <label className="mb-1.5 block text-sm font-semibold text-gray-700 dark:text-dark-200">
                      Narration
                    </label>
                    <textarea
                      {...register("narration")}
                      rows={2}
                      placeholder="Additional notes…"
                      className="w-full rounded-xl border border-gray-300 bg-white px-3.5 py-2.5 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 dark:border-dark-500 dark:bg-dark-800 dark:text-dark-100"
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Customer */}
          {customerDetails && (
            <div className="px-(--margin-x)">
              <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-gray-200 bg-white px-5 py-3 text-sm shadow-sm dark:border-dark-500 dark:bg-dark-750">
                <span className="flex items-center gap-2 font-semibold text-gray-800 dark:text-dark-100">
                  <UserIcon className="size-4 text-primary" />
                  {customerDetails.name}
                </span>
                {customerDetails.mobile && (
                  <span className="flex items-center gap-1 text-gray-500 dark:text-dark-300">
                    <PhoneIcon className="size-3.5" />
                    {customerDetails.mobile}
                  </span>
                )}
                {customerDetails.state && (
                  <span className="flex items-center gap-1 text-gray-500 dark:text-dark-300">
                    <MapPinIcon className="size-3.5" />
                    {customerDetails.state}
                  </span>
                )}
                {customerDetails.terms && (
                  <Badge
                    color={
                      customerDetails.terms.toLowerCase() === "credit"
                        ? "warning"
                        : customerDetails.terms.toLowerCase() === "cash"
                          ? "success"
                          : "info"
                    }
                    variant="soft"
                    className="text-xs"
                  >
                    {customerDetails.terms}
                  </Badge>
                )}
              </div>
            </div>
          )}

          {/* Bill Summary */}
          {billSummary && (
            <div className="px-(--margin-x)">
              <BillSummaryPanel summary={billSummary} />
            </div>
          )}

          {/* Bill Items */}
          <div className="px-(--margin-x)">
            <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm dark:border-dark-500 dark:bg-dark-750">
              <div className="flex items-center justify-between border-b border-gray-100 px-5 py-3 dark:border-dark-600">
                <div className="flex items-center gap-2">
                  <h4 className="text-sm font-semibold text-gray-700 dark:text-dark-200">
                    {selectedBill
                      ? `Bill Items — ${selectedBill.bill_no}`
                      : "Bill Items"}
                  </h4>
                  {billItems.length > 0 && (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-semibold text-primary-600 dark:bg-primary/20 dark:text-primary-400">
                      {billItems.length} items
                    </span>
                  )}
                  {selectedBill && (
                    <span className="text-xs text-gray-500 dark:text-dark-300">
                      Bill Date: {formatDateDDMMYYYY(selectedBill.date)} | Total: {inr(selectedBill.grand_total)}
                    </span>
                  )}
                </div>
                {billItems.length > 0 && (
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-gray-600 dark:text-dark-200">
                    <Checkbox
                      checked={allSelected}
                      onChange={(e: any) => selectAll(e.target.checked)}
                    />
                    Select All
                  </label>
                )}
              </div>
              {loadingBill ? (
                <div className="flex flex-col items-center gap-2 py-16">
                  <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                  <p className="text-sm text-gray-500">Loading bill details…</p>
                </div>
              ) : !selectedBill ? (
                <div className="py-14 text-center">
                  <MagnifyingGlassIcon className="mx-auto mb-3 size-10 text-gray-200 dark:text-dark-600" />
                  <p className="text-sm text-gray-400">No bill selected</p>
                  <p className="mt-1 text-xs text-gray-300">
                    Click the search icon next to Original Bill No
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto" style={{ maxHeight: "380px" }}>
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 z-10 bg-primary">
                      <tr>
                        {[
                          "",
                          "Item Name",
                          "HSN",
                          "Sold Qty",
                          "Returned",
                          "Available",
                          "Unit",
                          "Return Qty",
                          "Price",
                          "Tax%",
                          "Net Value",
                        ].map((h) => (
                          <th
                            key={h}
                            className="whitespace-nowrap px-4 py-2.5 text-left text-xs font-semibold uppercase text-white"
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {billItems.length === 0 && (
                        <tr>
                          <td colSpan={11} className="p-8 text-center text-gray-400">No items found</td>
                        </tr>
                      )}
                      {billItems.map((item) => (
                        <tr
                          key={item.id}
                          className="border-t border-gray-100 hover:bg-primary/5 dark:border-dark-600 dark:hover:bg-primary/10"
                        >
                          <td className="px-4 py-2.5">
                            <Checkbox
                              checked={item.return_quantity > 0}
                              onChange={(e: any) =>
                                updateQty(
                                  item.id,
                                  e.target.checked ? item.max_quantity : 0,
                                )
                              }
                            />
                          </td>
                          <td className="px-4 py-2.5 font-medium text-gray-800 dark:text-dark-100">
                            {item.item_name}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-gray-500">
                            {item.hsn_code || "—"}
                          </td>
                          <td className="px-4 py-2.5 text-center tabular-nums text-gray-600 dark:text-dark-200">
                            {item.original_quantity}
                          </td>
                          <td className="px-4 py-2.5 text-center tabular-nums text-amber-600 dark:text-amber-400">
                            {item.already_returned}
                          </td>
                          <td className="px-4 py-2.5 text-center">
                            <Badge color="success" variant="soft" className="text-xs">
                              {item.max_quantity}
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5 text-gray-500 dark:text-dark-300">
                            {item.unit}
                          </td>
                          <td className="px-4 py-2.5">
                            <input
                              type="number"
                              min={0}
                              max={item.max_quantity}
                              step={1}
                              value={item.return_quantity || ""}
                              onChange={(e) =>
                                updateQty(
                                  item.id,
                                  e.target.value === ""
                                    ? 0
                                    : Number(e.target.value),
                                )
                              }
                              className="w-20 rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-center text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30 dark:border-dark-500 dark:bg-dark-800 dark:text-dark-100"
                            />
                          </td>
                          <td className="px-4 py-2.5 tabular-nums text-gray-600 dark:text-dark-200">
                            ₹{item.price.toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5">
                            <Badge color="warning" variant="soft" className="text-xs">
                              {item.tax_percent}%
                            </Badge>
                          </td>
                          <td className="px-4 py-2.5 font-bold tabular-nums text-primary-600 dark:text-primary-400">
                            ₹
                            {(item.max_quantity > 0
                              ? item.net_amount *
                              (item.return_quantity / item.max_quantity)
                              : 0
                            ).toFixed(2)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    {billItems.length > 0 && (
                      <tfoot className="sticky bottom-0 bg-gray-50 dark:bg-dark-800">
                        <tr className="border-t-2 border-gray-200 dark:border-dark-500">
                          <td
                            colSpan={7}
                            className="px-4 py-2.5 text-xs font-bold uppercase tracking-wide text-gray-500 dark:text-dark-300"
                          >
                            Totals
                          </td>
                          <td className="px-4 py-2.5 font-bold tabular-nums text-gray-700 dark:text-dark-200">
                            {totals.qty}
                          </td>
                          <td />
                          <td />
                          <td className="px-4 py-2.5 font-bold tabular-nums text-primary-600 dark:text-primary-400">
                            ₹{totals.net.toFixed(2)}
                          </td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Totals */}
          {totals.net > 0 && (
            <div className="px-(--margin-x)">
              <div className="grid grid-cols-2 gap-3 rounded-2xl border border-primary/20 bg-gradient-to-br from-primary-50 to-sky-50 p-5 sm:grid-cols-4 dark:border-primary/20 dark:from-primary/10 dark:to-sky-900/10">
                {[
                  { label: "Return Qty", value: String(totals.qty) },
                  { label: "Total Basic", value: `₹${totals.basic.toFixed(2)}` },
                  { label: "Total Tax", value: `₹${totals.tax.toFixed(2)}` },
                  {
                    label: "Return Value",
                    value: `₹${totals.net.toFixed(2)}`,
                    big: true,
                  },
                ].map(({ label, value, big }) => (
                  <div key={label} className="text-center">
                    <p className="text-xs text-gray-400 dark:text-dark-400">
                      {label}
                    </p>
                    <p
                      className={clsx(
                        "mt-0.5 font-bold tabular-nums",
                        big
                          ? "text-2xl text-primary-700 dark:text-primary-300"
                          : "text-lg text-gray-700 dark:text-dark-100",
                      )}
                    >
                      {value}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="fixed inset-x-0 bottom-0 z-50 flex items-center justify-center gap-3 border-t border-gray-200 bg-white/95 px-4 py-3 backdrop-blur-md dark:border-dark-500 dark:bg-dark-700/95">
          <Button
            type="button"
            variant="outlined"
            className="h-9 gap-2 rounded-lg px-4 text-sm text-error-600 border-error-300 hover:bg-error-50 dark:border-error-700 dark:hover:bg-error-900/20"
            onClick={clearForm}
          >
            <TrashIcon className="size-4" /> Clear All
          </Button>
          <Button
            type="button"
            variant="outlined"
            className="h-9 gap-2 rounded-lg px-4 text-sm"
            onClick={() => navigate("/sales-return")}
          >
            <ArrowLeftIcon className="size-4" /> List
          </Button>
          <Button
            type="submit"
            color="primary"
            className="h-9 gap-2 rounded-lg px-8 text-sm font-semibold"
            disabled={saving || !selectedBill || totals.qty === 0}
          >
            {saving ? (
              <>
                <span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                Saving…
              </>
            ) : (
              <>
                <CheckCircleIcon className="size-4" /> Save Return
              </>
            )}
          </Button>
        </div>
      </form>

      <BillSearchModal
        isOpen={billModal}
        onClose={() => setBillModal(false)}
        onSelect={async (bill: any) => {
          const billNo = bill.billNo ?? bill.bill_no;
          setValue("originalBillNo", billNo);
          const data = await fetchBillDetails(
            billNo,
            returnType || "Partial",
          );
          if (data)
            toastsuccessmsg(
              `Loaded ${data.items?.length ?? 0} items from bill ${billNo}`,
            );
        }}
      />
    </Page>
  );
}