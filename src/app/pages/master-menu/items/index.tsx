// src/app/pages/master/items/index.tsx(theme)
import {
  Dialog, DialogPanel, Transition, TransitionChild,
} from "@headlessui/react";
import { WithIcon, type TabItem } from "@/components/ui/Tab";
import {
  getCoreRowModel, getFilteredRowModel, getPaginationRowModel,
  getSortedRowModel, SortingState, useReactTable,
  ColumnDef, CellContext, RowSelectionState,
} from "@tanstack/react-table";
import {
  ArrowPathIcon, CubeIcon, EyeIcon, PencilSquareIcon,
  MagnifyingGlassIcon, PlusIcon, TrashIcon, XMarkIcon, HomeIcon, BuildingOfficeIcon, UserIcon,
  ClockIcon, CurrencyRupeeIcon, CameraIcon, QrCodeIcon,
} from "@heroicons/react/24/outline";
import clsx from "clsx";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";

import { Page } from "@/components/shared/Page";
import { Badge, Button, Input, Card, Table, THead, TBody, Tr, Th, Td } from "@/components/ui";
import { Combobox } from "@/components/shared/form/StyledCombobox";
import { Get, Delete, toasterrormsg, toastsuccessmsg } from "@/ApiHelper";
import { MasterTable } from "@/app/pages/master/shared/MasterTable";
import { fuzzyFilter } from "@/utils/react-table/fuzzyFilter";
import { Highlight } from "@/components/shared/Highlight";
import { ensureString } from "@/utils/ensureString";
import { usePermission } from "@/hooks/usePermissions";
import { isNativeApp, scanBarcodeWithCamera } from "@/utils/cameraBarcodeScanner";

// ── Types ──────────────────────────────────────────────────────────────────
interface ItemRow {
  id: number;
  entryType: string;
  itemName: string;
  brand: string;
  category: string;
  subCategory: string;
  subsubCategory: string;
  group: string;
  unit: string;
  hsnCode: string;
  taxSlab: string;
  createdBySuperadmin: boolean;
  createdByName?: string;
}

interface PriceHistoryRow {
  id: number;
  changed_at: string;
  old_price: number | null;
  new_price: number;
  source: string;
  reference?: string | null;
}

function mapRow(raw: any): ItemRow {
  return {
    id:                  Number(raw.id ?? 0),
    entryType:           String(raw.entry_type ?? ""),
    itemName:            String(raw.itemName ?? raw.item_name ?? ""),
    brand:               String(raw.brand?.name ?? raw.brand ?? ""),
    category:            String(raw.category?.name ?? raw.category ?? ""),
    subCategory:         String(raw.subCategory?.name ?? raw.sub_category ?? ""),
    subsubCategory:      String(raw.subsubCategory?.name ?? raw.sub_sub_category ?? ""),
    group:               String(raw.group?.name ?? raw.group ?? ""),
    unit:                String(raw.unit?.symbol ?? raw.unit?.name ?? raw.unit ?? ""),
    hsnCode:             String(raw.hsnCode ?? raw.hsn_code ?? ""),
    taxSlab:             String(raw.taxSlab ?? raw.tax_slab ?? ""),
    createdBySuperadmin: Boolean(raw.created_by_superadmin),
    createdByName:       String(raw.created_by_name ?? ""),
  };
}

const TABS_SUPERADMIN = [
  { key: "all",     label: "All Items"      },
  { key: "company", label: "Company Items"  },
  { key: "manual",  label: "Manual Items"   },
];
const TABS_BRANCH = [
  { key: "all",              label: "All Items"        },
  { key: "superadmin_items", label: "Main Branch Items"},
  { key: "my_items",         label: "My Items"         },
];

// ── Price History Modal ────────────────────────────────────────────────────
function PriceHistoryModal({
  isOpen, onClose, variantId, variantLabel,
}: {
  isOpen: boolean;
  onClose: () => void;
  variantId: number | null;
  variantLabel: string;
}) {
  const [history, setHistory] = useState<PriceHistoryRow[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !variantId) return;
    setLoading(true);
    setHistory([]);
    Get("pos/items-variant-price-history/", { variant: variantId })
      .then((res: any) => {
        const body = res?.data ?? res;
        setHistory(Array.isArray(body?.history) ? body.history : []);
      })
      .catch(() => toasterrormsg("Failed to fetch price history."))
      .finally(() => setLoading(false));
  }, [isOpen, variantId]);

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-100" onClose={onClose}>
        <TransitionChild
          as="div"
          enter="ease-out duration-200"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-150"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
          className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm transition-opacity dark:bg-black/40"
        />

        <div className="fixed inset-0 flex items-center justify-center p-4">
          <TransitionChild
            as={DialogPanel}
            enter="ease-out duration-200"
            enterFrom="opacity-0 scale-95"
            enterTo="opacity-100 scale-100"
            leave="ease-in duration-150"
            leaveFrom="opacity-100 scale-100"
            leaveTo="opacity-0 scale-95"
            className="w-full max-w-3xl transform-gpu overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-dark-700"
          >
            {/* Header */}
            <div className="bg-primary flex items-center justify-between px-5 py-4">
              <div className="flex items-center gap-3">
                <div className="flex size-10 items-center justify-center rounded-full bg-white/20 text-white">
                  <ClockIcon className="size-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-white">
                    Purchase Price History
                  </h3>
                  <p className="mt-0.5 text-xs text-white/75">
                    {variantLabel || "Variant"}
                  </p>
                </div>
              </div>
              <Button
                onClick={onClose}
                variant="flat"
                isIcon
                className="size-8 rounded-full text-white hover:bg-white/10"
              >
                <XMarkIcon className="size-5" />
              </Button>
            </div>

            {/* Content */}
            <div className="max-h-[65vh] overflow-y-auto px-5 py-5">
              {loading ? (
                <div className="flex items-center justify-center py-16">
                  <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
                </div>
              ) : history.length === 0 ? (
                <div className="py-16 text-center">
                  <CurrencyRupeeIcon className="mx-auto size-10 text-gray-300 dark:text-dark-500" />
                  <p className="mt-3 text-sm text-gray-400 dark:text-dark-400">
                    No price changes recorded yet.
                  </p>
                </div>
              ) : (
                <Card className="overflow-hidden">
                  <div className="overflow-x-auto">
                    <Table hoverable className="w-full text-left">
                      <THead>
                        <Tr>
                          <Th className="dark:bg-dark-800 dark:text-dark-100 bg-gray-100 font-semibold text-gray-700 uppercase tracking-wide text-xs whitespace-nowrap">Date</Th>
                          <Th className="dark:bg-dark-800 dark:text-dark-100 bg-gray-100 font-semibold text-gray-700 uppercase tracking-wide text-xs whitespace-nowrap">Old Price</Th>
                          <Th className="dark:bg-dark-800 dark:text-dark-100 bg-gray-100 font-semibold text-gray-700 uppercase tracking-wide text-xs whitespace-nowrap">New Price</Th>
                          <Th className="dark:bg-dark-800 dark:text-dark-100 bg-gray-100 font-semibold text-gray-700 uppercase tracking-wide text-xs whitespace-nowrap">Source</Th>
                          <Th className="dark:bg-dark-800 dark:text-dark-100 bg-gray-100 font-semibold text-gray-700 uppercase tracking-wide text-xs whitespace-nowrap">Reference</Th>
                        </Tr>
                      </THead>
                      <TBody>
                        {history.map((h) => (
                          <Tr key={h.id} className="dark:border-b-dark-500 border-b border-gray-100 transition-colors hover:bg-gray-50 dark:hover:bg-dark-800">
                            <Td className="px-4 py-3 text-sm text-gray-700 dark:text-dark-100 whitespace-nowrap">
                              {new Date(h.changed_at).toLocaleString()}
                            </Td>
                            <Td className="px-4 py-3 text-sm text-gray-600 dark:text-dark-200">
                              {h.old_price === null ? "—" : `₹${Number(h.old_price).toFixed(2)}`}
                            </Td>
                            <Td className="px-4 py-3 text-sm font-semibold text-gray-800 dark:text-dark-50">
                              ₹{Number(h.new_price).toFixed(2)}
                            </Td>
                            <Td className="px-4 py-3 text-sm text-gray-600 dark:text-dark-200">
                              <Badge color="info" variant="soft" className="text-xs capitalize">
                                {h.source || "—"}
                              </Badge>
                            </Td>
                            <Td className="px-4 py-3 text-sm text-gray-500 dark:text-dark-300">
                              {h.reference || "—"}
                            </Td>
                          </Tr>
                        ))}
                      </TBody>
                    </Table>
                  </div>
                </Card>
              )}
            </div>

            {/* Footer */}
            <div className="flex shrink-0 items-center justify-end border-t border-gray-200 px-5 py-4 dark:border-dark-500">
              <Button variant="outlined" onClick={onClose}>Close</Button>
            </div>
          </TransitionChild>
        </div>
      </Dialog>
    </Transition>
  );
}

// ── Variants Drawer ─────────────────────────────────────────────────────────
function VariantsDrawer({
  isOpen, onClose, itemId, itemName, branchFields,
  onViewHistory,
}: {
  isOpen: boolean;
  onClose: () => void;
  itemId: number | null;
  itemName: string;
  branchFields: string[];
  onViewHistory: (variantId: number, label: string) => void;
}) {
  const [variants, setVariants] = useState<any[]>([]);
  const [loading, setLoading]   = useState(false);

  useEffect(() => {
    if (!isOpen || !itemId) return;
    setLoading(true);
    Get("pos/items-variantes/", { item: itemId }).then((res: any) => {
      const body = res?.data ?? res;
      setVariants(Array.isArray(body?.variants) ? body.variants : Array.isArray(body) ? body : []);
    }).catch(() => toasterrormsg("Failed to fetch variants."))
      .finally(() => setLoading(false));
  }, [isOpen, itemId]);

  const COLS = [...branchFields, "purchasePrice", "salesPrice", "mrp", "barcode", "location", "current_stock", "netValue"];

  // ✅ Build a readable label for each variant from its dynamic fields
  const buildVariantLabel = (v: any, idx: number): string => {
    const parts = branchFields
      .map((f) => v?.[f])
      .filter((x) => x !== null && x !== undefined && x !== "");
    if (parts.length > 0) return parts.join(" ").trim();
    return `Variant #${v?.id ?? idx + 1}`;
  };

  return (
    <Transition appear show={isOpen} as={Fragment}>
      <Dialog as="div" className="relative z-100" onClose={onClose}>
        <TransitionChild
          as="div"
          enter="ease-out duration-300"
          enterFrom="opacity-0"
          enterTo="opacity-100"
          leave="ease-in duration-200"
          leaveFrom="opacity-100"
          leaveTo="opacity-0"
          className="fixed inset-0 bg-gray-900/50 backdrop-blur-sm transition-opacity dark:bg-black/40"
        />

        <TransitionChild
          as={DialogPanel}
          enter="ease-out transform-gpu transition-transform duration-200"
          enterFrom="translate-x-full"
          enterTo="translate-x-0"
          leave="ease-in transform-gpu transition-transform duration-200"
          leaveFrom="translate-x-0"
          leaveTo="translate-x-full"
          className="fixed top-0 right-0 flex h-full w-full lg:max-w-[65%] xl:max-w-[55%] transform-gpu flex-col bg-white dark:bg-dark-700"
        >
          {/* Header */}
          <div className="bg-primary flex shrink-0 items-center justify-between border-b border-primary/20 px-5 py-4">
            <div className="flex items-center gap-3">
              <div className="flex size-11 items-center justify-center rounded-full bg-white/20 text-white">
                <CubeIcon className="size-6" />
              </div>
              <div>
                <h3 className="text-lg font-semibold text-white">Item Variants</h3>
                <p className="mt-0.5 text-sm text-white/75">{itemName}</p>
              </div>
            </div>
            <Button
              onClick={onClose}
              variant="flat"
              isIcon
              className="size-8 rounded-full text-white hover:bg-white/10"
            >
              <XMarkIcon className="size-5" />
            </Button>
          </div>

          {/* Content */}
          <div className="hide-scrollbar grow overflow-y-auto px-5 py-5">
            {loading ? (
              <div className="flex items-center justify-center py-16">
                <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
            ) : variants.length === 0 ? (
              <div className="py-16 text-center text-sm text-gray-400 dark:text-dark-400">
                No variants found.
              </div>
            ) : (
              <Card className="overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-200 dark:border-dark-600 flex items-center gap-3 bg-gray-50 dark:bg-dark-800">
                  <CubeIcon className="size-4 text-primary" />
                  <h3 className="text-sm font-bold text-gray-800 dark:text-dark-50">Variant Details</h3>
                  <Badge color="primary" variant="soft" className="text-xs font-semibold">
                    {variants.length}
                  </Badge>
                </div>
                <div className="overflow-x-auto">
                  <Table hoverable className="w-full text-left">
                    <THead>
                      <Tr>
                        <Th className="dark:bg-dark-800 dark:text-dark-100 bg-gray-100 font-semibold text-gray-700 uppercase tracking-wide text-xs whitespace-nowrap">#</Th>
                        {COLS.map(c => (
                          <Th key={c} className="dark:bg-dark-800 dark:text-dark-100 bg-gray-100 font-semibold text-gray-700 uppercase tracking-wide text-xs whitespace-nowrap">
                            {c.replace(/([A-Z])/g, ' $1').trim()}
                          </Th>
                        ))}
                        <Th className="dark:bg-dark-800 dark:text-dark-100 bg-gray-100 font-semibold text-gray-700 uppercase tracking-wide text-xs whitespace-nowrap">
                          Price History
                        </Th>
                      </Tr>
                    </THead>
                    <TBody>
                      {variants.map((v, i) => (
                        <Tr key={v.id ?? i} className="dark:border-b-dark-500 border-b border-gray-100 transition-colors hover:bg-gray-50 dark:hover:bg-dark-800">
                          <Td className="px-4 py-3 text-gray-400 text-xs">{i + 1}</Td>
                          {COLS.map(c => (
                            <Td key={c} className="px-4 py-3 text-sm text-gray-700 dark:text-dark-100">
                              {v[c] ?? "—"}
                            </Td>
                          ))}
                          <Td className="px-4 py-3 text-center">
                            <Button
                              variant="flat"
                              color="primary"
                              className="h-7 gap-1.5 rounded-md px-2.5 text-xs"
                              onClick={() =>
                                onViewHistory(
                                  Number(v.id),
                                  buildVariantLabel(v, i)
                                )
                              }
                            >
                              <ClockIcon className="size-3.5" />
                              View
                            </Button>
                          </Td>
                        </Tr>
                      ))}
                    </TBody>
                  </Table>
                </div>
              </Card>
            )}
          </div>

          {/* Footer */}
          <div className="flex shrink-0 items-center justify-end border-t border-gray-200 px-5 py-4 dark:border-dark-500">
            <Button variant="outlined" onClick={onClose}>Close</Button>
          </div>
        </TransitionChild>
      </Dialog>
    </Transition>
  );
}

// ── Main List Page ─────────────────────────────────────────────────────────
export default function ItemsListPage() {
  const navigate = useNavigate();
  const { canAdd, canEdit, canDelete } = usePermission("/AddItems");
  const searchRef = useRef<HTMLInputElement>(null);

  const isSuperAdmin = useMemo(() => {
    return localStorage.getItem("role") === "superadmin";
  }, []);
  const TABS = isSuperAdmin ? TABS_SUPERADMIN : TABS_BRANCH;

  const [rows, setRows]                 = useState<ItemRow[]>([]);
  const [loading, setLoading]           = useState(true);
  const [globalFilter, setGlobalFilter] = useState("");
  const [debouncedFilter, setDebouncedFilter] = useState("");
  const [sorting, setSorting]           = useState<SortingState>([]);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [activeTab, setActiveTab]       = useState("all");
  const [page, setPage]                 = useState(1);
  const [pageSize, setPageSize]         = useState(15);
  const reqIdRef                        = useRef(0);
  const barcodeRef                      = useRef<HTMLInputElement>(null);
  const refocusBarcodeRef               = useRef(false);
  const [initialLoaded, setInitialLoaded] = useState(false);
  const [total, setTotal]               = useState(0);

  // filter state — Combobox objects
  const [catOpts, setCatOpts]           = useState<{id:string;label:string}[]>([]);
  const [brandOpts, setBrandOpts]       = useState<{id:string;label:string}[]>([]);
  const [groupOpts, setGroupOpts]       = useState<{id:string;label:string}[]>([]);
  const [filterCat, setFilterCat]       = useState<{id:string;label:string} | null>(null);
  const [filterBrand, setFilterBrand]   = useState<{id:string;label:string} | null>(null);
  const [filterGroup, setFilterGroup]   = useState<{id:string;label:string} | null>(null);

  const [barcodeInput, setBarcodeInput]     = useState("");
  const [appliedBarcode, setAppliedBarcode] = useState("");

  // variants drawer
  const [variantItem, setVariantItem]   = useState<ItemRow | null>(null);
  const [branchFields, setBranchFields] = useState<string[]>([]);

  // ✅ price history modal state
  const [historyVariantId, setHistoryVariantId] = useState<number | null>(null);
  const [historyVariantLabel, setHistoryVariantLabel] = useState<string>("");

  // debounce search
  useEffect(() => {
    const t = setTimeout(() => setDebouncedFilter(globalFilter), 500);
    return () => clearTimeout(t);
  }, [globalFilter]);

  // fetch filter options once
  useEffect(() => {
    Get("pos/items/filter-options/").then((res: any) => {
      const body = res?.data ?? res;
      if (body?.success !== false) {
        setCatOpts([{ id: "", label: "All Categories" }, ...(body?.categories ?? []).map((c: any) => ({ id: String(c.id), label: c.name }))]);
        setBrandOpts([{ id: "", label: "All Brands"    }, ...(body?.brands    ?? []).map((b: any) => ({ id: String(b.id), label: b.name }))]);
        setGroupOpts([{ id: "", label: "All Groups"    }, ...(body?.groups    ?? []).map((g: any) => ({ id: String(g.id), label: g.name }))]);
      }
    }).catch(() => {});

    Get("pos/user-branch/").then((res: any) => {
      const b = (res?.data ?? res)?.branch_type?.toLowerCase() ?? "fashion";
      const map: Record<string, string[]> = {
        fashion: ["size","color"], electronics: ["size","color","srno","warrantydate"], mart: ["size"],
      };
      setBranchFields(map[b] ?? []);
    }).catch(() => {});
  }, []);

  const fetchRows = useCallback(async (p = 1) => {
    const reqId = ++reqIdRef.current;
    setLoading(true);
    try {
      const params: any = { page: p, page_size: pageSize, tab: activeTab, lite: 1 };
      if (debouncedFilter) params.search = debouncedFilter;
      if (filterCat?.id)   params.category = filterCat.id;
      if (filterBrand?.id) params.brand    = filterBrand.id;
      if (filterGroup?.id) params.group    = filterGroup.id;
      if (appliedBarcode)  params.barcode  = appliedBarcode;

      const res  = await Get("pos/items/", params) as any;
      if (reqId !== reqIdRef.current) return; // purana (late aaya) response ignore
      const body = res?.data ?? res;
      const items: any[] = body?.results?.items ?? body?.items ?? (Array.isArray(body?.results) ? body.results : []);
      setRows(items.map(mapRow));
      setTotal(body?.count ?? items.length);
      setPage(p);
    } catch {
      if (reqId !== reqIdRef.current) return;
      toasterrormsg("Failed to fetch items.");
    } finally {
      if (reqId === reqIdRef.current) {
        setLoading(false);
        setInitialLoaded(true);
        // barcode search ke baad cursor wapas barcode input me, taki agla scan seedha ho
        if (refocusBarcodeRef.current) {
          refocusBarcodeRef.current = false;
          if (!isNativeApp()) {
            setTimeout(() => {
              barcodeRef.current?.focus();
              barcodeRef.current?.select();
            }, 50);
          }
        }
      }
    }
  }, [pageSize, activeTab, debouncedFilter, filterCat, filterBrand, filterGroup, appliedBarcode]);

  useEffect(() => { fetchRows(1); }, [activeTab, debouncedFilter, filterCat, filterBrand, filterGroup, appliedBarcode, pageSize]);

  // page pehli baar load hote hi barcode input me cursor (scanner ready)
  useEffect(() => {
    if (initialLoaded && !isNativeApp()) barcodeRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialLoaded]);

  const handleDelete = async (item: ItemRow) => {
    if (!confirm(`Delete "${item.itemName}"?`)) return;
    try {
      await Delete(`pos/item-delete/${item.id}/`, {});
      toastsuccessmsg("Item deleted successfully.");
      fetchRows(page);
    } catch (e: any) {
      toasterrormsg(e?.response?.data?.error ?? "Failed to delete item.");
    }
  };

  const canEditDelete = (item: ItemRow) => isSuperAdmin || !item.createdBySuperadmin;

  const cleanBarcode = (v: string) => v.replace(/[^a-zA-Z0-9]/g, "");

  // Scanner barcode type karke Enter bhejta hai; manual me user Enter dabata hai. Dono ka flow same.
  const handleBarcodeKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const value = cleanBarcode(e.currentTarget.value);
    setBarcodeInput(value);
    if (value !== appliedBarcode) {
      refocusBarcodeRef.current = true;
      setAppliedBarcode(value);
    }
    e.currentTarget.select(); // agla scan purane ko replace kare
  };

  const handleBarcodeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setBarcodeInput(v);
    if (v === "" && appliedBarcode !== "") {
      refocusBarcodeRef.current = true;
      setAppliedBarcode("");
    }
  };

  const handleClearBarcode = () => {
    setBarcodeInput("");
    if (appliedBarcode !== "") setAppliedBarcode("");
    barcodeRef.current?.focus();
  };

  // Scanner-friendly: Enter na bhi aaye to ~0.4s baad barcode khud apply ho jata hai
  useEffect(() => {
    const cleaned = cleanBarcode(barcodeInput);
    if (cleaned.length < 3 || cleaned === appliedBarcode) return;
    const t = setTimeout(() => {
      refocusBarcodeRef.current = true;
      setAppliedBarcode(cleaned);
    }, 400);
    return () => clearTimeout(t);
  }, [barcodeInput, appliedBarcode]);

  const handleCameraScan = async () => {
    try {
      const v = await scanBarcodeWithCamera();
      if (!v) { toasterrormsg("No barcode detected."); return; }
      setBarcodeInput(v);
      setAppliedBarcode(v);
    } catch (e: any) {
      if (!/cancel/i.test(String(e?.message || e))) toasterrormsg(e?.message || "Camera scan failed.");
    }
  };

  const hasFilter = !!(filterCat?.id || filterBrand?.id || filterGroup?.id || appliedBarcode);

  // ✅ Open price history modal
  const handleViewPriceHistory = (variantId: number, label: string) => {
    if (!variantId) {
      toasterrormsg("Invalid variant.");
      return;
    }
    setHistoryVariantId(variantId);
    setHistoryVariantLabel(label);
  };

  const columns = useMemo<ColumnDef<ItemRow>[]>(() => [
    {
      id: "srNo", header: "#", size: 55, enableSorting: false, enableGlobalFilter: false,
      cell: ({ row }: CellContext<ItemRow, unknown>) => (
        <span className="text-gray-400 dark:text-dark-400">{(page - 1) * pageSize + row.index + 1}</span>
      ),
    },
    {
      id: "entryType", accessorKey: "entryType", header: "Type",
      cell: ({ getValue }: CellContext<ItemRow, unknown>) => {
        const v = String(getValue() ?? "");
        return <Badge color={v === "company" ? "info" : "success"} variant="soft" className="text-xs capitalize">{v || "—"}</Badge>;
      },
    },
    {
      id: "itemName", accessorKey: "itemName", header: "Item Name",
      cell: ({ getValue, table }: CellContext<ItemRow, unknown>) => {
        const q = ensureString(table.getState().globalFilter);
        return <span className="font-medium text-gray-800 dark:text-dark-100"><Highlight query={q}>{String(getValue() ?? "—")}</Highlight></span>;
      },
    },
    {
      id: "brand", accessorKey: "brand", header: "Brand",
      cell: ({ getValue }: CellContext<ItemRow, unknown>) => <span className="text-gray-600 dark:text-dark-200">{String(getValue() ?? "") || "—"}</span>,
    },
    {
      id: "category", accessorKey: "category", header: "Category",
      cell: ({ getValue }: CellContext<ItemRow, unknown>) => <span className="text-gray-600 dark:text-dark-200">{String(getValue() ?? "") || "—"}</span>,
    },
    {
      id: "subCategory", accessorKey: "subCategory", header: "Sub Category",
      cell: ({ getValue }: CellContext<ItemRow, unknown>) => <span className="text-gray-500 dark:text-dark-300">{String(getValue() ?? "") || "—"}</span>,
    },
    {
      id: "subsubCategory", accessorKey: "subsubCategory", header: "Sub Sub Category",
      cell: ({ getValue }: CellContext<ItemRow, unknown>) => <span className="text-gray-500 dark:text-dark-300">{String(getValue() ?? "") || "—"}</span>,
    },
    {
      id: "group", accessorKey: "group", header: "Group",
      cell: ({ getValue }: CellContext<ItemRow, unknown>) => <span className="text-gray-600 dark:text-dark-200">{String(getValue() ?? "") || "—"}</span>,
    },
    {
      id: "unit", accessorKey: "unit", header: "Unit",
      cell: ({ getValue }: CellContext<ItemRow, unknown>) => <span className="text-gray-600 dark:text-dark-200">{String(getValue() ?? "") || "—"}</span>,
    },
    {
      id: "hsnCode", accessorKey: "hsnCode", header: "HSN",
      cell: ({ getValue }: CellContext<ItemRow, unknown>) => (
        <span className=" text-xs text-gray-500 dark:text-dark-300">{String(getValue() ?? "") || "—"}</span>
      ),
    },
    {
      id: "taxSlab", accessorKey: "taxSlab", header: "Tax",
      cell: ({ getValue }: CellContext<ItemRow, unknown>) => {
        const v = String(getValue() ?? "");
        return v ? <Badge color="warning" variant="soft" className="text-xs">{v}</Badge> : <span className="text-gray-400">—</span>;
      },
    },
    {
      id: "createdByName", accessorKey: "createdByName", header: "Created By",
      cell: ({ getValue }: CellContext<ItemRow, unknown>) => (
        <span className="text-gray-600 dark:text-dark-200">
          {String(getValue() ?? "") || "—"}
        </span>
      ),
    },
    {
      id: "actions", header: "Actions", enableSorting: false, enableGlobalFilter: false,
      cell: ({ row }: CellContext<ItemRow, unknown>) => (
        <div className="flex items-center gap-1.5">
          <Button isIcon variant="flat" className="size-7 rounded-full" title="View Variants"
            onClick={() => setVariantItem(row.original)}>
            <EyeIcon className="size-3.5" />
          </Button>
          {canEditDelete(row.original) && (
            <>
              {canEdit && (
                <Button isIcon variant="flat" className="size-7 rounded-full" title="Edit"
                  onClick={() => navigate(`/Additems/${row.original.id}/edit`)}>
                  <PencilSquareIcon className="size-3.5 text-primary-600" />
                </Button>
              )}
              {canDelete && (
                <Button isIcon variant="flat" className="size-7 rounded-full hover:bg-error-50 dark:hover:bg-error-900/20"
                  title="Delete" onClick={() => handleDelete(row.original)}>
                  <TrashIcon className="size-3.5 text-error-600" />
                </Button>
              )}
            </>
          )}
          {!isSuperAdmin && row.original.createdBySuperadmin && (
            <span className="text-xs italic text-gray-400 dark:text-dark-500">Main</span>
          )}
        </div>
      ),
    },
 ], [navigate, page, pageSize, isSuperAdmin, canEdit, canDelete]);

  const table = useReactTable({
    data: rows, columns,
    state: { globalFilter, sorting, rowSelection },
    enableRowSelection: true,
    getRowId: row => String(row.id),
    filterFns: { fuzzy: fuzzyFilter },
    globalFilterFn: fuzzyFilter,
    onGlobalFilterChange: setGlobalFilter,
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
    manualPagination: true,
    pageCount: Math.ceil(total / pageSize),
  });

  return (
    <Page title="Items List">
      <div className="transition-content w-full pb-8">

        {/* Toolbar */}
        <div className="px-(--margin-x) flex flex-wrap items-center justify-between gap-4 pt-4 pb-2">
          <div>
            <h2 className="text-xl font-medium tracking-wide text-gray-800 dark:text-dark-50">Items List</h2>
            <p className="mt-1 text-sm text-gray-500 dark:text-dark-300">
              <span className="font-semibold text-gray-800 dark:text-dark-100">{total}</span>{" "}items total
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
                        <Button variant="outlined" className="h-9 gap-2 rounded-md px-3 text-sm"
              onClick={() => { fetchRows(page); toastsuccessmsg("Data refreshed"); }} disabled={loading}>
              <ArrowPathIcon className={clsx("size-4", loading && "animate-spin")} /><span>Refresh</span>
            </Button>
            {canAdd && (
              <Button color="primary" className="h-9 gap-2 rounded-md px-4 text-sm"
                onClick={() => navigate("/Items")}>
                <PlusIcon className="size-4" /><span>Add Item</span>
              </Button>
            )}
          </div>
        </div>

        {/* Tabs */}
        <div className="px-(--margin-x) mt-3">
          <WithIcon
            tabs={TABS.map(tab => {
              const getIcon = () => {
                if (isSuperAdmin) {
                  switch(tab.key) {
                    case "all": return HomeIcon;
                    case "company": return BuildingOfficeIcon;
                    case "manual": return PencilSquareIcon;
                    default: return HomeIcon;
                  }
                } else {
                  switch(tab.key) {
                    case "all": return HomeIcon;
                    case "superadmin_items": return BuildingOfficeIcon;
                    case "my_items": return UserIcon;
                    default: return HomeIcon;
                  }
                }
              };

              return {
                id: tab.key,
                title: tab.label,
                icon: getIcon(),
                content: null,
              };
            })}
            selectedIndex={TABS.findIndex(t => t.key === activeTab)}
            onChange={(idx) => {
              setActiveTab(TABS[idx].key);
              setPage(1);
            }}
            hidePanels={true}
          />
        </div>

        {/* Search + Combobox filters */}
        <div className="px-(--margin-x) mt-3 flex flex-wrap items-end gap-3">
          <div className="max-w-sm flex-1">
            <Input ref={searchRef} value={globalFilter} onChange={e => setGlobalFilter(e.target.value)}
              prefix={<MagnifyingGlassIcon className="size-4" />}
              classNames={{ input: "h-9 text-sm focus:ring-3 ring-primary-500/50" }}
              placeholder="Search by item name, HSN, brand, category…" />
          </div>
          <div className="flex items-center gap-2">
            <div className="relative w-48">
              <Input
                ref={barcodeRef}
                value={barcodeInput}
                autoComplete="off"
                onChange={handleBarcodeChange}
                onKeyDown={handleBarcodeKeyDown}
                prefix={<QrCodeIcon className="size-4" />}
                classNames={{ input: "h-9 pr-8 text-sm focus:ring-3 ring-primary-500/50" }}
                placeholder="Scan / enter barcode"
              />
              {barcodeInput && (
                <button type="button" onClick={handleClearBarcode} title="Clear barcode"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600">
                  <XMarkIcon className="size-4" />
                </button>
              )}
            </div>
            {isNativeApp() && (
              <Button type="button" color="primary" isIcon className="size-9 rounded-md"
                title="Scan with camera" onClick={handleCameraScan}>
                <CameraIcon className="size-4" />
              </Button>
            )}
          </div>
          <div className="w-44">
            <Combobox data={catOpts} displayField="label" searchFields={["label"]}
              value={filterCat ?? catOpts[0] ?? null}
              onChange={(v: any) => setFilterCat(v?.id ? v : null)}
              placeholder="All Categories" />
          </div>
          <div className="w-40">
            <Combobox data={brandOpts} displayField="label" searchFields={["label"]}
              value={filterBrand ?? brandOpts[0] ?? null}
              onChange={(v: any) => setFilterBrand(v?.id ? v : null)}
              placeholder="All Brands" />
          </div>
          <div className="w-40">
            <Combobox data={groupOpts} displayField="label" searchFields={["label"]}
              value={filterGroup ?? groupOpts[0] ?? null}
              onChange={(v: any) => setFilterGroup(v?.id ? v : null)}
              placeholder="All Groups" />
          </div>
          {(hasFilter || globalFilter || barcodeInput) && (
            <Button variant="outlined"
              className="h-9 gap-1.5 rounded-md px-3 text-xs text-error-600 border-error-300 hover:bg-error-50 dark:border-error-700 dark:hover:bg-error-900/20"
              onClick={() => { setGlobalFilter(""); setFilterCat(null); setFilterBrand(null); setFilterGroup(null); setBarcodeInput(""); setAppliedBarcode(""); }}>
              <XMarkIcon className="size-3.5" /> Clear
            </Button>
          )}
        </div>

        {/* Table */}
        <MasterTable table={table} columnCount={columns.length} hidePagination={true}
          emptyMessage={loading ? "Loading items…" : appliedBarcode ? `No item found for barcode "${appliedBarcode}"` : "No items found."} />

        {/* Server-side pagination footer */}
        {total > 0 && (
          <div className="px-(--margin-x) mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-sm text-gray-500 dark:text-dark-300">
              <span>
                Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} of {total}
              </span>
              <select
                value={pageSize}
                onChange={e => setPageSize(Number(e.target.value))}
                className="rounded-md border border-gray-300 bg-white px-2 py-1 text-sm dark:border-dark-500 dark:bg-dark-800 dark:text-dark-100"
              >
                {[10, 15, 25, 50].map(s => <option key={s} value={s}>{s} / page</option>)}
              </select>
            </div>
            <div className="flex gap-2">
              <Button variant="outlined" className="h-8 px-3 text-xs" disabled={page <= 1} onClick={() => fetchRows(page - 1)}>Prev</Button>
              {Array.from({ length: Math.min(5, Math.ceil(total / pageSize)) }, (_, i) => {
                const tp = Math.ceil(total / pageSize);
                let start = Math.max(1, page - 2);
                if (start + 4 > tp) start = Math.max(1, tp - 4);
                const n = start + i;
                if (n > tp) return null;
                return (
                  <Button key={n} variant={n === page ? "filled" : "outlined"}
                    color={n === page ? "primary" : undefined}
                    className="h-8 px-3 text-xs"
                    onClick={() => fetchRows(n)}>{n}</Button>
                );
              })}
              <Button variant="outlined" className="h-8 px-3 text-xs" disabled={page >= Math.ceil(total / pageSize)} onClick={() => fetchRows(page + 1)}>Next</Button>
            </div>
          </div>
        )}
      </div>

      {/* Variants drawer */}
      <VariantsDrawer
        isOpen={!!variantItem}
        itemId={variantItem?.id ?? null}
        itemName={variantItem?.itemName ?? ""}
        branchFields={branchFields}
        onClose={() => setVariantItem(null)}
        onViewHistory={handleViewPriceHistory}
      />

      {/* ✅ Price History Modal */}
      <PriceHistoryModal
        isOpen={historyVariantId !== null}
        variantId={historyVariantId}
        variantLabel={historyVariantLabel}
        onClose={() => {
          setHistoryVariantId(null);
          setHistoryVariantLabel("");
        }}
      />
    </Page>
  );
}