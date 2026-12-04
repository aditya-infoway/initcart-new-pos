// src/app/pages/sales-master/sales-entry/new-sale.tsx
import {
  Dialog, DialogPanel, Transition, TransitionChild,
} from "@headlessui/react";
import {
  ArrowDownOnSquareIcon,
  ArrowLeftIcon,
  CameraIcon,
  CheckCircleIcon,
  ClipboardDocumentListIcon,
  CurrencyRupeeIcon,
  DocumentTextIcon,
  MagnifyingGlassIcon,
  MinusIcon,
  PlusIcon,
  PrinterIcon,
  QrCodeIcon,
  ShoppingCartIcon,
  TrashIcon,
  TruckIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { Fragment, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { Page } from "@/components/shared/Page";
import { Listbox } from "@/components/shared/form/StyledListbox";
import { DatePicker } from "@/components/shared/form/DatePicker";
import {
  Button,
  Card,
  Input,
  Table,
  THead,
  TBody,
  Th,
  Tr,
  Td,
  Textarea,
} from "@/components/ui";
import { Get, Post, safeGet, toastsuccessmsg, toasterrormsg } from "@/ApiHelper";
import { useBranchLocationCheck } from "@/hooks/useBranchLocationCheck";
import { useTaxAccounts } from "@/hooks/useTaxAccounts";
import { isNativeApp, scanBarcodeWithCamera } from "@/utils/cameraBarcodeScanner";

import {
  CartLine,
  Customer,
  PaymentTerm,
  SaleItem,
  buildCartLine,
  calcSummary,
  mapApiCustomer,
  mapApiSaleItem,
  mapTaxResponse,
  toIsoDate,
  MODAL_PAGE_SIZE,
} from "./data";
import { ItemSelectorModal } from "./ItemSelectorModal";
import { CustomerModal } from "./CustomerModal";
import { SaleReceiptModal } from "./SaleReceiptModal";

function FieldLabel({
  children,
  required,
}: {
  children: React.ReactNode;
  required?: boolean;
}) {
  return (
    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-dark-300">
      {children} {required && <span className="text-red-500">*</span>}
    </label>
  );
}

function SectionHeader({
  icon: Icon,
  title,
  color = "text-primary",
}: {
  icon: React.ComponentType<any>;
  title: string;
  color?: string;
}) {
  return (
    <div
      className={`mb-4 flex items-center gap-2 border-b border-gray-200 pb-3 dark:border-dark-600 ${color}`}
    >
      <Icon className="size-4" />
      <span className="text-sm font-semibold">{title}</span>
    </div>
  );
}

export default function NewSalePage() {
  const navigate = useNavigate();
  const barcodeRef = useRef<HTMLInputElement>(null);
  const qtyRef = useRef<HTMLInputElement>(null);
  const savingRef = useRef(false); // blocks duplicate saves on double click

  const taxAccounts: any = useTaxAccounts();
  const { checkLocation } = useBranchLocationCheck();

  // bill
  const [date, setDate] = useState(toIsoDate(new Date()));
  const [billNo, setBillNo] = useState("");
  const [narration, setNarration] = useState("");
  const [terms, setTerms] = useState<PaymentTerm>({ id: "Cash", label: "Cash" });
  const [termOptions] = useState<PaymentTerm[]>([
    { id: "Cash", label: "Cash" },
    { id: "Bank", label: "Bank" },
    { id: "Credit", label: "Credit" },
  ]);
  const [selectedAccount, setSelectedAccount] = useState<{
    id: string;
    label: string;
  } | null>(null);
  const [accounts, setAccounts] = useState<{ id: string; label: string }[]>([]);
  const [accountLoading, setAccountLoading] = useState(false);
  const [dueDate, setDueDate] = useState("");
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);

  // ── inline item entry ───────────────────────────────────────────────
  const [selectedItem, setSelectedItem] = useState<SaleItem | null>(null);
  // kept as strings so the fields can be cleared / typed freely
  const [qtyInput, setQty] = useState("");
  const [priceInput, setPrice] = useState("");
  const [discInput, setDiscPercent] = useState("");
  const qty = Number(qtyInput) || 0;
  const price = Number(priceInput) || 0;
  const discPercent = Number(discInput) || 0;
  const [itemErrors, setItemErrors] = useState<Record<string, string>>({});
  const [currentNetValue, setCurrentNetValue] = useState("0.00");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [barcodeScanning, setBarcodeScanning] = useState(false);

  // ── cart ─────────────────────────────────────────────────────────────
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cartIdCounter, setCartIdCounter] = useState(1);

  // ── charges ──────────────────────────────────────────────────────────
  const [freightInput, setFreight] = useState("");
  const [otherInput, setOtherExpense] = useState("");
  const [roundInput, setRoundAmt] = useState("");
  const freight = Number(freightInput) || 0;
  const otherExpense = Number(otherInput) || 0;
  const roundAmt = Number(roundInput) || 0;

  // ── ui ───────────────────────────────────────────────────────────────
  const [itemModal, setItemModal] = useState(false);
  const [customerModal, setCustomerModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [accountError, setAccountError] = useState(false);
  const [savedSaleId, setSavedSaleId] = useState<number | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [allItems, setAllItems] = useState<SaleItem[]>([]);
  const [branchType, setBranchType] = useState<string | null>(null);

  // ── initial load ─────────────────────────────────────────────────────
  useEffect(() => {
    Get("pos/voucher/generate/?type=SI")
      .then((res: any) => setBillNo((res?.data ?? res)?.voucher_no ?? ""))
      .catch(() => toasterrormsg("Failed to fetch voucher number."));
    safeGet<{ branch_type?: string }>("pos/user-branch/")
      .then((data) => setBranchType(data?.branch_type ?? null))
      .catch(console.error);
    Get("pos/default-customer/")
      .then((res: any) => {
        const d = (res?.data ?? res)?.customer ?? (res?.data ?? res);
        if (d?.id) setCustomer(mapApiCustomer(d));
      })
      .catch(() => { });
    Get("pos/customers/")
      .then((res: any) => {
        const body = res?.data ?? res;
        const rows: any[] = Array.isArray(body?.results)
          ? body.results
          : Array.isArray(body)
            ? body
            : [];
        setCustomers(rows.map(mapApiCustomer));
      })
      .catch(() => { });
    Get("pos/sale-search-item/", { limit: MODAL_PAGE_SIZE })
      .then((res: any) => {
        const body = res?.data ?? res;
        const rows: any[] = Array.isArray(body?.results)
          ? body.results
          : Array.isArray(body)
            ? body
            : [];
        setAllItems(rows.map(mapApiSaleItem));
        if (rows.length === 0) {
          toasterrormsg("No items with stock available. Please purchase items first.");
        }
      })
      .catch(() => toasterrormsg("Failed to load items."));
    if (!isNativeApp()) setTimeout(() => barcodeRef.current?.focus(), 300);
  }, []);

  // ── accounts on terms change ────────────────────────────────────────
  useEffect(() => {
    if (!terms || terms.id === "Credit") {
      setAccounts([]);
      setSelectedAccount(null);
      return;
    }
    let cancelled = false;
    setAccounts([]);
    setSelectedAccount(null);
    setAccountLoading(true);
    Get(`pos/account-terms-type/?terms=${terms.id}`)
      .then((res: any) => {
        if (cancelled) return;
        const body = res?.data ?? res;
        const rows: any[] = Array.isArray(body) ? body : Array.isArray(body?.results) ? body.results : [];
        setAccounts(rows.map((r: any) => ({ id: String(r.id), label: r.account_name ?? r.name ?? "" })));
      })
      .catch(() => { if (!cancelled) toasterrormsg("Failed to load accounts."); })
      .finally(() => { if (!cancelled) setAccountLoading(false); });
    return () => { cancelled = true; };
  }, [terms]);

  // ── item handlers ────────────────────────────────────────────────────
  const resetItemEntry = () => {
    setSelectedItem(null);
    setQty("");
    setPrice("");
    setDiscPercent("");
    setItemErrors({});
    setCurrentNetValue("0.00");
  };

  const handleSelectItem = (item: SaleItem) => {
    setSelectedItem(item);
    setPrice(String(item.salesPrice));
    setQty("1");
    setDiscPercent("");
    setItemErrors({});
    setTimeout(() => qtyRef.current?.focus(), 200);
  };

  const fetchItemTax = async (
    itemId: number,
    customerId: number,
    quantity: number,
    itemPrice: number,
    discount: number,
  ) => {
    const res: any = await Post("pos/sale-item-tax/", {
      item_id: itemId,
      customer_id: customerId,
      qty: quantity,
      price: itemPrice,
      discount_percent: discount,
    });
    return mapTaxResponse(res?.data ?? res);
  };

  // live net value
  useEffect(() => {
    if (!selectedItem?.itemId || !customer?.id || qty <= 0 || price <= 0) {
      setCurrentNetValue("0.00");
      return;
    }
    let cancelled = false;
    fetchItemTax(selectedItem.itemId, customer.id, qty, price, discPercent)
      .then((tax) => {
        if (!cancelled) setCurrentNetValue(tax.net.toFixed(2));
      })
      .catch(() => {
        if (!cancelled) setCurrentNetValue("0.00");
      });
    return () => {
      cancelled = true;
    };
  }, [selectedItem?.itemId, customer?.id, qty, price, discPercent]);

  // barcode search
  const handleBarcodeSearch = async (barcode: string) => {
    const trimmed = barcode.trim();
    if (!trimmed) return;
    if (!customer?.id) {
      toasterrormsg("Please select a customer first.");
      setBarcodeInput("");
      return;
    }
    setBarcodeScanning(true);
    let found = false;
    try {
      let match = allItems.find(
        (i) => i.barcode && i.barcode.toLowerCase() === trimmed.toLowerCase(),
      );
      if (!match) {
        const res: any = await Get("pos/sale-search-item/", { barcode: trimmed });
        const body = res?.data ?? res;
        const rows: any[] = Array.isArray(body?.results)
          ? body.results
          : Array.isArray(body)
            ? body
            : [];
        if (rows[0]) match = mapApiSaleItem(rows[0]);
      }
      if (!match) {
        toasterrormsg(`No item found with barcode "${trimmed}".`);
        return;
      }
      if (match.stock <= 0) {
        toasterrormsg(`Item "${match.itemName}" is out of stock.`);
        return;
      }
      found = true;
      handleSelectItem(match);
      toastsuccessmsg(`Item selected: ${match.itemName}`);
    } catch {
      toasterrormsg("Barcode search failed. Please try again.");
    } finally {
      setBarcodeInput("");
      setBarcodeScanning(false);
      // found → focus goes to Qty, otherwise back to the barcode field
      if (!found && !isNativeApp()) {
        setTimeout(() => barcodeRef.current?.focus(), 100);
      }
    }
  };

  const handleCameraScan = async () => {
    try {
      const value = await scanBarcodeWithCamera();
      if (value) await handleBarcodeSearch(value);
    } catch (e: any) {
      if (!/cancel/i.test(String(e?.message || e))) {
        toasterrormsg(e?.message || "Camera scan failed.");
      }
    }
  };

  const handleAdd = async () => {
    if (!customer?.id) {
      toasterrormsg("Select customer first.");
      return;
    }
    const errors: Record<string, string> = {};
    if (!selectedItem) errors.item = "Select item";
    if (qty <= 0) errors.qty = "Enter valid quantity";
    if (price <= 0) errors.price = "Enter valid price";
    if (selectedItem && !selectedItem.unit) errors.unit = "Unit required";
    setItemErrors(errors);
    if (!selectedItem || Object.keys(errors).length > 0) {
      if (errors.item) toasterrormsg("Please select an item first.");
      if (errors.unit) toasterrormsg("Unit is missing for this item.");
      return;
    }
    try {
      const tax = await fetchItemTax(
        selectedItem.itemId,
        customer.id,
        qty,
        price,
        discPercent,
      );
      const line = buildCartLine(
        cartIdCounter,
        selectedItem,
        qty,
        price,
        discPercent,
        tax,
      );
      setCart((prev) => [...prev, line]);
      setCartIdCounter((p) => p + 1);
      resetItemEntry();
      toastsuccessmsg("Item added!");
    } catch {
      toasterrormsg("Failed to calculate item values. Please try again.");
    }
  };

  const removeCartLine = (id: number) =>
    setCart((prev) => prev.filter((l) => l.id !== id));

  const updateCartQty = async (line: CartLine, newQty: number) => {
    if (!customer?.id || newQty < 1) return;
    try {
      const tax = await fetchItemTax(
        line.itemId,
        customer.id,
        newQty,
        line.price,
        line.discPercent,
      );
      setCart((prev) =>
        prev.map((l) =>
          l.id === line.id
            ? buildCartLine(
              l.id,
              {
                id: l.variantId,
                itemId: l.itemId,
                itemName: l.itemName,
                hsn: l.hsn,
                barcode: l.barcode,
                size: l.size,
                color: l.color,
                salesPrice: l.price,
                perUnitPrice: l.price,
                stock: 999,
                unit: l.unit,
                unitSupportsFractional: false,
                taxPercent: l.taxPercent,
              },
              newQty,
              line.price,
              line.discPercent,
              tax,
            )
            : l,
        ),
      );
    } catch {
      toasterrormsg("Failed to update quantity.");
    }
  };

  const handleClearAll = () => {
    setCart([]);
    setCartIdCounter(1);
    resetItemEntry();
  };

  const summary = calcSummary(cart, freight, otherExpense, roundAmt);

  // ── save ─────────────────────────────────────────────────────────────
  const handleSave = async () => {
    if (savingRef.current) return;
    if (!date) {
      toasterrormsg("Date is required.");
      return;
    }
    if (!billNo || billNo.length > 20) {
      toasterrormsg(billNo ? "Bill No. max 20 characters." : "Bill No. is not generated yet.");
      return;
    }
    if (narration.length > 200) {
      toasterrormsg("Narration max 200 characters.");
      return;
    }
    if (cart.length === 0) {
      toasterrormsg("Add at least one item.");
      return;
    }
    if (!customer?.id) {
      toasterrormsg("Please select a customer.");
      return;
    }
    if (terms.id !== "Credit" && !selectedAccount) {
      setAccountError(true);
      toasterrormsg("Please select an account for Cash or Bank payment.");
      return;
    }
    if (terms.id === "Credit" && !dueDate) {
      toasterrormsg("Please choose a due date for credit sales.");
      return;
    }

    savingRef.current = true;
    setSaving(true);
    try {
      const locationOk = await checkLocation();
      if (!locationOk) return;

      const payload: any = {
        date,
        customer: Number(customer.id),
        payment_terms: terms.id,
        narration,
        cash_account: null,
        bank_account: null,
        dueDate: terms.id === "Credit" ? dueDate : "",
        total_basic: summary.totalBasic,
        total_discount: summary.totalDiscount,
        total_tax: summary.totalTax,
        grand_total: summary.grandTotal,
        frightcharge: freight,
        otherexpnse: otherExpense,
        roundamount: roundAmt,
        items: cart.map((l) => ({
          item_id: l.itemId,
          variant_id: l.variantId,
          hsn_code: l.hsn,
          qty: l.qty,
          price: l.price,
          unit: l.unit,
          discount_percent: l.discPercent,
          tax_percent: l.taxPercent || 0,
          basic_amount: l.basic,
          discount_amount: l.discAmt,
          tax_amount: l.taxAmt,
          net_amount: l.net,
          cgst: l.cgst,
          sgst: l.sgst,
          igst: l.igst,
        })),
      };
      if (terms.id === "Cash") payload.cash_account = Number(selectedAccount?.id);
      if (terms.id === "Bank") payload.bank_account = Number(selectedAccount?.id);

      const res: any = await Post("pos/salesentry-create/", payload);
      const body = res?.data ?? res;
      if (body?.stock_alerts?.length) {
        body.stock_alerts.forEach((msg: string) => toasterrormsg(msg));
      }
      toastsuccessmsg("Sale saved successfully.");
      setSavedSaleId(Number(body?.id ?? 0));
      handleClearAll();
      setFreight("");
      setOtherExpense("");
      setRoundAmt("");
      setNarration("");
      setShowConfirmModal(true);
    } catch (e: any) {
      toasterrormsg(
        e?.response?.data?.error ??
        e?.response?.data?.message ??
        e?.response?.data?.detail ??
        "Failed to save sale.",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const customerOptions = customers.map((c) => ({
    id: String(c.id),
    label: c.name,
  }));
  const selectedCustomerOption = customer
    ? { id: String(customer.id), label: customer.name }
    : null;

  return (
    <Page title="Sales Entry Form">
      <div className="transition-content w-full px-(--margin-x) py-5 space-y-5 pb-10">

        {/* Top bar */}
        <div className="flex items-center justify-between gap-4">
          <Button
            variant="outlined"
            className="h-9 gap-2 px-4 text-sm"
            onClick={() => navigate("/sales-entry")}
          >
            <ArrowLeftIcon className="size-4" /> Back
          </Button>
          <div className="flex items-center gap-2.5 rounded-full bg-primary px-6 py-2">
            <ShoppingCartIcon className="size-4 text-white" />
            <span className="text-sm font-bold uppercase tracking-widest text-white">
              Sales Entry Form
            </span>
          </div>
          <Button
            color="primary"
            className="h-9 gap-2 px-5 text-sm font-semibold"
            onClick={handleSave}
            disabled={saving}
          >
            <ArrowDownOnSquareIcon className="size-4" />
            {saving ? "Saving..." : "Save Sale"}
          </Button>
        </div>

        {/* Bill Details */}
        <Card className="p-5">
          <SectionHeader icon={DocumentTextIcon} title="Bill Details" />
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <div>
              <FieldLabel>Date</FieldLabel>
              <DatePicker value={date} onChange={(v: any) => setDate(toIsoDate(v))} placeholder="Select date" />
            </div>
            <div>
              <FieldLabel>Bill No.</FieldLabel>
              <Input
                value={billNo || "Auto Generated"}
                readOnly
                prefix={<DocumentTextIcon className="size-4" />}
                classNames={{ input: "bg-gray-50 dark:bg-dark-800 cursor-default" }}
              />
            </div>
            <div>
              <FieldLabel required>Customer</FieldLabel>
              <div className="flex gap-2">
                <div className="flex-1">
                  <Listbox
                    data={customerOptions}
                    placeholder="Select Customer"
                    value={selectedCustomerOption}
                    onChange={(item: any) => {
                      const found = customers.find(
                        (c) => String(c.id) === item.id,
                      );
                      if (found) setCustomer(found);
                    }}
                    displayField="label"
                  />
                </div>
                <Button
                  color="primary"
                  className="h-10 shrink-0 gap-1 px-3 text-sm"
                  onClick={() => setCustomerModal(true)}
                >
                  <PlusIcon className="size-3.5" /> Add
                </Button>
              </div>
            </div>
            <div>
              <FieldLabel>Payment Terms</FieldLabel>
              <Listbox
                data={termOptions}
                placeholder="Select Terms"
                value={terms}
                onChange={(item: any) => {
                  setTerms(item);
                  setDueDate("");
                  setSelectedAccount(null);
                  setAccountError(false);
                }}
                displayField="label"
              />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {(terms.id === "Cash" || terms.id === "Bank") && (
              <div>
                <FieldLabel required>Account</FieldLabel>
                <Listbox
                  data={accounts}
                  placeholder={`Select ${terms.label} Account`}
                  value={selectedAccount}
                  onChange={(item: any) => {
                    setSelectedAccount(item);
                    setAccountError(false);
                  }}
                  displayField="label"
                  disabled={accountLoading}
                />
                {accountError && (
                  <p className="mt-1 text-xs text-error">Account is required</p>
                )}
              </div>
            )}
            {terms.id === "Credit" && (
              <div>
                <FieldLabel required>Due Date</FieldLabel>
                <DatePicker value={dueDate} onChange={(v: any) => setDueDate(toIsoDate(v))} placeholder="Select" />
              </div>
            )}
            <div>
              <FieldLabel>Narration</FieldLabel>
              <Textarea
                value={narration}
                onChange={(e: any) => setNarration(e.target.value)}
                placeholder="Optional notes..."
                rows={2}
                maxLength={200}
              />
              <p className="mt-1 text-right text-xs text-gray-400">{narration.length}/200</p>
            </div>
          </div>
        </Card>

        {/* Item Entry */}
        <Card className="p-5">
          <div className="flex items-center gap-2 border-b border-gray-200 pb-3 dark:border-dark-600">
            <ShoppingCartIcon className="size-4 text-primary-500" />
            <span className="text-sm font-semibold text-primary-600 dark:text-primary-400">
              Item Entry
            </span>
            <div className="ml-auto flex items-center gap-3">
              <div className="max-w-[340px] min-w-[220px]">
                <div className="flex items-center gap-1.5">
                  <div className="flex-1">
                    <Input
                      ref={barcodeRef}
                      value={barcodeInput}
                      onChange={(e) => setBarcodeInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleBarcodeSearch(barcodeInput);
                        }
                      }}
                      prefix={<QrCodeIcon className="size-3.5" />}
                      classNames={{ input: "h-8 text-xs font-mono" }}
                      placeholder="Scan barcode here"
                      autoComplete="off"
                      disabled={barcodeScanning}
                    />
                  </div>
                  <Button
                    type="button"
                    color="primary"
                    className="h-8 gap-0.5 rounded px-2 text-xs shrink-0"
                    onClick={() => handleBarcodeSearch(barcodeInput)}
                    disabled={barcodeScanning || !barcodeInput.trim()}
                  >
                    {barcodeScanning ? (
                      <span className="size-2.5 animate-spin rounded-full border-2 border-white border-t-transparent" />
                    ) : (
                      <QrCodeIcon className="size-3" />
                    )}
                  </Button>
                  {isNativeApp() && (
                    <Button
                      type="button"
                      color="success"
                      className="h-8 shrink-0 rounded px-2"
                      onClick={handleCameraScan}
                      disabled={barcodeScanning}
                      title="Scan with camera"
                    >
                      <CameraIcon className="size-4" />
                    </Button>
                  )}
                </div>
              </div>
              <Button
                type="button"
                color="primary"
                variant="soft"
                className="h-8 gap-2 rounded-lg px-3 text-xs shrink-0"
                onClick={() => setItemModal(true)}
              >
                <MagnifyingGlassIcon className="size-3.5" /> Select Item
              </Button>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {selectedItem && (
              <div className="relative grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                {[
                  { label: "Item", value: selectedItem.itemName },
                  { label: "Barcode", value: selectedItem.barcode || "—" },
                  { label: "HSN", value: selectedItem.hsn || "—" },
                  { label: "Unit", value: selectedItem.unit || "—" },
                  { label: "Tax", value: `${selectedItem.taxPercent || 0}%` },
                  { label: "Stock", value: String(selectedItem.stock) },
                ].map((f) => (
                  <Input key={f.label} label={f.label} value={f.value} readOnly disabled />
                ))}
                <Button
                  type="button"
                  isIcon
                  variant="flat"
                  className="absolute -top-1 -right-1 size-6 rounded-full text-gray-400 hover:text-error-600"
                  onClick={resetItemEntry}
                >
                  <XMarkIcon className="size-4" />
                </Button>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 items-start">
              <Input
                label="Price ₹"
                type="number"
                step="0.01"
                min="0"
                value={priceInput}
                onChange={(e) => {
                  setPrice(e.target.value);
                  setItemErrors(({ price: _, ...rest }) => rest);
                }}
                disabled={!selectedItem}
                placeholder="0.00"
                error={itemErrors.price}
              />
              <Input
                ref={qtyRef}
                label={<>Qty <span className="text-red-500">*</span></>}
                type="number"
                step="any"
                min="0"
                value={qtyInput}
                onChange={(e) => {
                  setQty(e.target.value);
                  setItemErrors(({ qty: _, ...rest }) => rest);
                }}
                disabled={!selectedItem}
                placeholder="0"
                error={itemErrors.qty}
              />
              <Input
                label="Disc %"
                type="number"
                step="0.01"
                min="0"
                max="100"
                value={discInput}
                onChange={(e) => setDiscPercent(e.target.value)}
                disabled={!selectedItem}
                placeholder="0"
              />
              <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-1.5 dark:border-dark-500 dark:bg-dark-800">
                <p className="text-xs text-gray-400 dark:text-dark-400">Net Value</p>
                <p className="text-sm font-bold text-primary-600 dark:text-primary-400">
                  ₹{currentNetValue}
                </p>
              </div>
              <Button
                type="button"
                color="primary"
                className="mt-6 h-9 w-9 gap-0 rounded-lg px-0 text-sm"
                onClick={handleAdd}
                disabled={!selectedItem}
              >
                <PlusIcon className="size-5" />
              </Button>
            </div>

            {selectedItem?.unitSupportsFractional && qty > 0 && price > 0 && (
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-2 dark:border-sky-800/60 dark:bg-sky-900/10">
                <p className="text-sm text-sky-700 dark:text-sky-300">
                  <span className="font-semibold">Per Unit Price:</span> ₹
                  {price.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 4,
                  })}{" "}
                  per {selectedItem.unit}
                </p>
                <p className="mt-0.5 text-sm text-sky-600 dark:text-sky-400">
                  {qty} {selectedItem.unit} × ₹
                  {price.toLocaleString(undefined, {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 4,
                  })}{" "}
                  ={" "}
                  <span className="font-bold">
                    ₹
                    {(qty * price).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                    })}
                  </span>
                </p>
              </div>
            )}
          </div>
        </Card>

        {/* Cart Table */}
        {cart.length > 0 && (
          <Card className="overflow-hidden">
            <div className="border-b border-gray-200 px-5 py-3 dark:border-dark-600">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-dark-100">
                Cart — {cart.length} item{cart.length > 1 ? "s" : ""}
              </h3>
            </div>
            <div className="overflow-x-auto">
              <Table hoverable className="min-w-full text-left">
                <THead>
                  <Tr className="bg-primary text-white">
                    {[
                      "#", "Item", "HSN", "Qty", "Price", "Unit", "Tax%",
                      "Disc%", "Basic", "Disc Amt", "Tax Amt", "Net", "Del",
                    ].map((h) => (
                      <Th key={h} className="whitespace-nowrap px-3 py-3 text-xs font-semibold">
                        {h}
                      </Th>
                    ))}
                  </Tr>
                </THead>
                <TBody>
                  {cart.map((l, i) => (
                    <Tr
                      key={l.id}
                      className="border-b border-gray-100 transition-colors hover:bg-primary/[0.03] dark:border-dark-700 dark:hover:bg-primary/10"
                    >
                      <Td className="px-3 py-3 text-gray-400">{i + 1}</Td>
                      <Td className="px-3 py-3 font-medium text-gray-800 dark:text-dark-100">
                        {l.itemName}
                      </Td>
                      <Td className="px-3 py-3 text-xs text-gray-500">{l.hsn}</Td>
                      <Td className="px-3 py-3">
                        <div className="flex items-center gap-1">
                          <Button
                            isIcon
                            variant="outlined"
                            className="size-6 rounded-full"
                            onClick={() => updateCartQty(l, l.qty - 1)}
                          >
                            <MinusIcon className="size-3" />
                          </Button>
                          <span className="w-8 text-center text-sm font-bold text-gray-800 dark:text-dark-100">
                            {l.qty}
                          </span>
                          <Button
                            isIcon
                            variant="outlined"
                            className="size-6 rounded-full"
                            onClick={() => updateCartQty(l, l.qty + 1)}
                          >
                            <PlusIcon className="size-3" />
                          </Button>
                        </div>
                      </Td>
                      <Td className="px-3 py-3 font-semibold text-gray-800 dark:text-dark-100">
                        ₹{l.price}
                      </Td>
                      <Td className="px-3 py-3 text-gray-500">{l.unit}</Td>
                      <Td className="px-3 py-3">
                        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700 dark:bg-amber-500/10 dark:text-amber-300">
                          {l.taxPercent}%
                        </span>
                      </Td>
                      <Td className="px-3 py-3 text-gray-500">{l.discPercent}%</Td>
                      <Td className="px-3 py-3 text-gray-700 dark:text-dark-200">
                        ₹{l.basic.toFixed(2)}
                      </Td>
                      <Td className="px-3 py-3 text-gray-500">
                        ₹{l.discAmt.toFixed(2)}
                      </Td>
                      <Td className="px-3 py-3 text-gray-500">
                        ₹{l.taxAmt.toFixed(2)}
                      </Td>
                      <Td className="px-3 py-3 font-bold text-primary-600 dark:text-primary-400">
                        ₹{l.net.toFixed(2)}
                      </Td>
                      <Td className="px-3 py-3">
                        <Button
                          isIcon
                          variant="flat"
                          color="error"
                          className="size-7 rounded-full"
                          onClick={() => removeCartLine(l.id)}
                        >
                          <TrashIcon className="size-4" />
                        </Button>
                      </Td>
                    </Tr>
                  ))}
                </TBody>
                <TBody>
                  <Tr className="bg-gray-50 dark:bg-dark-800">
                    <Td
                      colSpan={8}
                      className="px-3 py-3 text-right text-xs font-bold uppercase tracking-wide text-gray-600 dark:text-dark-300"
                    >
                      Total:
                    </Td>
                    <Td className="px-3 py-3 font-bold text-gray-800 dark:text-dark-100">
                      ₹{summary.totalBasic.toFixed(2)}
                    </Td>
                    <Td className="px-3 py-3 font-bold text-gray-500">
                      ₹{summary.totalDiscount.toFixed(2)}
                    </Td>
                    <Td className="px-3 py-3 font-bold text-gray-500">
                      ₹{summary.totalTax.toFixed(2)}
                    </Td>
                    <Td className="px-3 py-3 font-bold text-primary-600 dark:text-primary-400">
                      ₹{cart.reduce((s, l) => s + l.net, 0).toFixed(2)}
                    </Td>
                    <Td />
                  </Tr>
                </TBody>
              </Table>
            </div>
          </Card>
        )}

        {/* Charges + Summary */}
        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="p-5">
            <SectionHeader
              icon={TruckIcon}
              title="Additional Charges"
              color="text-indigo-600 dark:text-indigo-400"
            />
            <div className="grid grid-cols-3 gap-4">
              <div>
                <FieldLabel>Freight Charge</FieldLabel>
                <Input
                  type="number"
                  value={freightInput}
                  placeholder="0"
                  onChange={(e) => setFreight(e.target.value)}
                  prefix={<CurrencyRupeeIcon className="size-4" />}
                />
              </div>
              <div>
                <FieldLabel>Other Expense</FieldLabel>
                <Input
                  type="number"
                  value={otherInput}
                  placeholder="0"
                  onChange={(e) => setOtherExpense(e.target.value)}
                  prefix={<CurrencyRupeeIcon className="size-4" />}
                />
              </div>
              <div>
                <FieldLabel>Round Amount</FieldLabel>
                <Input
                  type="number"
                  value={roundInput}
                  placeholder="0"
                  onChange={(e) => setRoundAmt(e.target.value)}
                  prefix={<CurrencyRupeeIcon className="size-4" />}
                />
              </div>
            </div>
          </Card>

          <Card className="p-5">
            <SectionHeader
              icon={ClipboardDocumentListIcon}
              title="Payment Summary"
              color="text-emerald-600 dark:text-emerald-400"
            />
            <div className="space-y-2">
              {[
                { label: "Total Basic", val: summary.totalBasic, muted: false },
                ...(summary.cgst > 0 || summary.sgst > 0
                  ? [
                    { label: "CGST", val: summary.cgst, muted: true,
                      account: taxAccounts?.SALES_CGST?.account_name || "Sales CGST" },
                    { label: "SGST", val: summary.sgst, muted: true,
                      account: taxAccounts?.SALES_SGST?.account_name || "Sales SGST" },
                  ]
                  : summary.igst > 0
                    ? [{ label: "IGST", val: summary.igst, muted: true,
                      account: taxAccounts?.SALES_IGST?.account_name || "Sales IGST" }]
                    : []),
                { label: "Total Tax", val: summary.totalTax, muted: false },
                { label: "Total Discount", val: summary.totalDiscount, muted: true },
                { label: "Freight", val: summary.freight, muted: true },
                { label: "Other Expense", val: summary.otherExpense, muted: true },
                { label: "Round Off", val: summary.roundAmt, muted: true },
              ].map(({ label, val, muted, account }: { label: string; val: number; muted: boolean; account?: string }) => (
                <div key={label} className="flex items-center justify-between">
                  <span
                    className={
                      muted
                        ? "text-sm text-gray-400 dark:text-dark-400"
                        : "text-sm text-gray-600 dark:text-dark-200"
                    }
                  >
                    {label}
                    {account && (
                      <span className="block text-[10px] text-primary">→ {account} (Credit)</span>
                    )}
                  </span>
                  <span
                    className={
                      muted
                        ? "text-sm font-medium tabular-nums text-gray-500 dark:text-dark-300"
                        : "text-sm font-medium tabular-nums text-gray-700 dark:text-dark-100"
                    }
                  >
                    ₹ {val.toFixed(2)}
                  </span>
                </div>
              ))}
              <div className="mt-3 flex items-center justify-between rounded-xl bg-primary/5 px-4 py-3 dark:bg-primary/10">
                <span className="text-base font-bold text-gray-800 dark:text-dark-50">
                  Grand Total
                </span>
                <span className="text-2xl font-black text-primary tabular-nums">
                  ₹ {summary.grandTotal.toFixed(2)}
                </span>
              </div>
            </div>
          </Card>
        </div>

        {saving && (
          <p className="text-center text-sm font-medium text-primary">
            Saving sale &amp; sending receipt email... please wait, don&apos;t click Save again.
          </p>
        )}

        {/* Bottom actions */}
        <div className="flex flex-wrap justify-center gap-3 pb-4">
          <Button
            variant="outlined"
            color="error"
            className="gap-2"
            onClick={handleClearAll}
            disabled={saving || cart.length === 0}
          >
            <TrashIcon className="size-4" /> Clear All
          </Button>
          <Button
            color="primary"
            className="h-11 gap-2 px-8 text-base font-bold shadow-lg shadow-primary/30"
            onClick={handleSave}
            disabled={saving || cart.length === 0}
          >
            <ArrowDownOnSquareIcon className="size-5" />
            {saving ? "Saving Sale..." : "Save Entry"}
          </Button>
          <Button
            variant="outlined"
            onClick={() => navigate("/sales-entry")}
            disabled={saving}
          >
            List
          </Button>
        </div>
      </div>

      <ItemSelectorModal
        open={itemModal}
        onClose={() => setItemModal(false)}
        onSelect={handleSelectItem}
        branchType={branchType}
      />
      <CustomerModal
        open={customerModal}
        onClose={() => setCustomerModal(false)}
        onSelect={(c) => {
          setCustomer(c);
          setCustomers((prev) =>
            prev.some((x) => x.id === c.id) ? prev : [...prev, c],
          );
        }}
      />

      {/* Print confirmation */}
      <Transition appear show={showConfirmModal} as={Fragment}>
        <Dialog
          as="div"
          className="relative z-[210]"
          onClose={() => setShowConfirmModal(false)}
        >
          <TransitionChild
            as="div"
            enter="ease-out duration-200"
            enterFrom="opacity-0"
            enterTo="opacity-100"
            leave="ease-in duration-150"
            leaveFrom="opacity-100"
            leaveTo="opacity-0"
            className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm"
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
                className="w-full max-w-md rounded-2xl bg-white p-8 text-center shadow-2xl dark:bg-dark-700"
              >
                <div className="mx-auto mb-4 grid size-16 place-items-center rounded-full bg-emerald-100 dark:bg-emerald-500/20">
                  <CheckCircleIcon className="size-8 text-emerald-600" />
                </div>
                <h3 className="text-xl font-semibold text-gray-800 dark:text-dark-100">
                  Print Receipt?
                </h3>
                <p className="mt-2 text-sm text-gray-500">
                  Do you want to print the sales receipt?
                </p>
                <div className="mt-6 flex justify-center gap-3">
                  <Button
                    color="primary"
                    className="gap-2"
                    onClick={() => {
                      setShowConfirmModal(false);
                      setShowReceiptModal(true);
                    }}
                  >
                    <PrinterIcon className="size-4" /> Yes, Print
                  </Button>
                  <Button
                    variant="outlined"
                    onClick={() => {
                      setShowConfirmModal(false);
                      navigate("/sales-entry");
                    }}
                  >
                    No, Close
                  </Button>
                </div>
              </TransitionChild>
            </div>
          </div>
        </Dialog>
      </Transition>

      <SaleReceiptModal
        saleId={savedSaleId}
        open={showReceiptModal}
        onClose={() => {
          setShowReceiptModal(false);
          navigate("/sales-entry");
        }}
      />
    </Page>
  );
}