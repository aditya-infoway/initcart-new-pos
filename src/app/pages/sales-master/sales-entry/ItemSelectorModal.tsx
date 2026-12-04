// src/app/pages/sales-master/sales-entry/ItemSelectorModal.tsx
import {
  Dialog, DialogPanel, Transition, TransitionChild,
} from "@headlessui/react";
import { CubeIcon, MagnifyingGlassIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";

import { Badge, Button, Input, Table, THead, TBody, Tr, Th, Td } from "@/components/ui";
import { Get, toasterrormsg } from "@/ApiHelper";
import { MODAL_PAGE_SIZE, SaleItem, VARIANT_BY_BRANCH, mapApiSaleItem } from "./data";

const DEBOUNCE_MS = 300;

interface Props {
  open: boolean;
  onClose: () => void;
  onSelect: (item: SaleItem) => void;
  branchType?: string | null;
}

export function ItemSelectorModal({ open, onClose, onSelect, branchType }: Props) {
  const [rows, setRows] = useState<SaleItem[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const reqId = useRef(0); // ignore stale responses

  const variantFields = VARIANT_BY_BRANCH[branchType || ""] || [];
  const columnCount = 8 + variantFields.length;

  const loadItems = useCallback(async (term: string, offset: number) => {
    const id = ++reqId.current;
    setLoading(true);
    try {
      // one extra row tells us whether "Load more" is needed
      const res: any = await Get("pos/sale-search-item/", {
        query: term, limit: MODAL_PAGE_SIZE + 1, offset,
      });
      if (id !== reqId.current) return;
      const body = res?.data ?? res;
      const raw: any[] = Array.isArray(body?.results) ? body.results
        : Array.isArray(body) ? body : [];
      const page = raw.slice(0, MODAL_PAGE_SIZE).map(mapApiSaleItem);
      setRows((prev) => (offset ? [...prev, ...page] : page));
      setHasMore(raw.length > MODAL_PAGE_SIZE);
    } catch {
      if (id === reqId.current) toasterrormsg("Failed to load items.");
    } finally {
      if (id === reqId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) return;
    setSearch("");
    setRows([]);
    setHasMore(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => loadItems(search.trim(), 0), search ? DEBOUNCE_MS : 0);
    return () => clearTimeout(t);
  }, [open, search, loadItems]);

  return (
    <Transition appear show={open} as={Fragment}>
      <Dialog as="div" className="relative z-[200]" onClose={onClose}>
        <TransitionChild as="div"
          enter="ease-out duration-200" enterFrom="opacity-0" enterTo="opacity-100"
          leave="ease-in duration-150" leaveFrom="opacity-100" leaveTo="opacity-0"
          className="fixed inset-0 bg-gray-900/60 backdrop-blur-sm" />
        <div className="fixed inset-0 overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <TransitionChild as={DialogPanel}
              enter="ease-out duration-200" enterFrom="opacity-0 scale-95" enterTo="opacity-100 scale-100"
              leave="ease-in duration-150" leaveFrom="opacity-100 scale-100" leaveTo="opacity-0 scale-95"
              className="w-full max-w-6xl overflow-hidden rounded-2xl bg-white shadow-2xl dark:bg-dark-700">
              <div className="bg-primary flex items-center justify-between px-5 py-4">
                <div className="flex items-center gap-2">
                  <CubeIcon className="size-5 text-white" />
                  <h3 className="text-base font-semibold text-white">Select Item Variant</h3>
                </div>
                <Button isIcon variant="flat" onClick={onClose}
                  className="size-7 rounded-full text-white hover:bg-white/20">
                  <XMarkIcon className="size-4" />
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-3 border-b border-gray-200 px-5 py-3 dark:border-dark-600">
                <div className="min-w-[200px] flex-1">
                  <Input value={search} onChange={(e) => setSearch(e.target.value)}
                    prefix={<MagnifyingGlassIcon className="size-4" />}
                    classNames={{ input: "h-9 text-sm" }}
                    placeholder="Search item, HSN, barcode..." />
                </div>
                <Badge color="primary" variant="soft">
                  {rows.length}{hasMore ? "+" : ""} items
                </Badge>
              </div>

              <div className="max-h-[55vh] overflow-auto">
                <Table hoverable className="w-full min-w-[900px] text-left">
                  <THead>
                    <Tr>
                      {["Action", "Item Name", "HSN", "Barcode", ...variantFields, "Price", "Stock", "Unit", "Tax%"].map((h) => (
                        <Th key={h} className="whitespace-nowrap bg-gray-100 px-3 py-2 text-xs font-semibold uppercase text-gray-700 dark:bg-dark-800 dark:text-dark-100">
                          {h}
                        </Th>
                      ))}
                    </Tr>
                  </THead>
                  <TBody>
                    {rows.map((row) => (
                      <Tr key={row.id} className="border-b border-gray-100 dark:border-dark-600">
                        <Td className="px-3 py-2">
                          <Button color="primary" className="h-7 px-3 text-xs"
                            disabled={row.stock <= 0}
                            onClick={() => { onSelect(row); onClose(); }}>
                            Select
                          </Button>
                        </Td>
                        <Td className="px-3 py-2 font-medium">{row.itemName}</Td>
                        <Td className="px-3 py-2 text-xs">{row.hsn || "—"}</Td>
                        <Td className="px-3 py-2 font-mono text-xs">{row.barcode || "—"}</Td>
                        {variantFields.map((f) => (
                          <Td key={f} className="px-3 py-2 text-xs">{(row as any)[f] ?? "—"}</Td>
                        ))}
                        <Td className="px-3 py-2">₹{row.salesPrice}</Td>
                        <Td className="px-3 py-2">
                          <Badge color={row.stock > 0 ? "success" : "error"} variant="soft">
                            {row.stock}
                          </Badge>
                        </Td>
                        <Td className="px-3 py-2">{row.unit}</Td>
                        <Td className="px-3 py-2">{row.taxPercent}%</Td>
                      </Tr>
                    ))}
                    {rows.length === 0 && (
                      <Tr>
                        <Td colSpan={columnCount} className="py-10 text-center text-sm text-gray-400">
                          {loading ? "Loading..." : "No items with stock available"}
                        </Td>
                      </Tr>
                    )}
                  </TBody>
                </Table>
              </div>

              <div className="flex justify-center gap-3 border-t border-gray-200 px-5 py-3 dark:border-dark-600">
                {hasMore && (
                  <Button color="primary" variant="soft" disabled={loading}
                    onClick={() => loadItems(search.trim(), rows.length)}>
                    {loading ? "Loading..." : "Load more"}
                  </Button>
                )}
                <Button variant="outlined" className="px-6" onClick={onClose}>Close</Button>
              </div>
            </TransitionChild>
          </div>
        </div>
      </Dialog>
    </Transition>
  );
}
