// src/app/pages/sales-master/sales-entry/invoice.ts
// GST lookups + A4 invoice mapping for the sale receipt

// safeGet: a 401/403 on these optional lookups must not log the user out
import { safeGet } from "@/ApiHelper";
import type { InvoiceData } from "@/utils/printInvoiceA4";

export async function fetchBranchGst(): Promise<string> {
  try {
    const body = await safeGet<any>("pos/auth/me/");
    return body?.data?.gst_number ?? body?.gst_number ?? "";
  } catch (err) {
    console.error("Failed to fetch branch GST number:", err);
    return "";
  }
}

export async function fetchPartyGst(receipt: any): Promise<string> {
  // New backend sends customer_gst_no → no extra API calls needed
  if (receipt?.customer_gst_no !== undefined) return receipt.customer_gst_no ?? "";

  // Fallback for older backend
  const customer = receipt?.customer;
  const customerId =
    receipt?.customer_id ??
    receipt?.account_id ??
    (typeof customer === "number" ? customer : customer?.id);
  if (customer?.gst_no) return customer.gst_no;

  try {
    if (customerId != null) {
      const account = await safeGet<any>(`pos/account/${customerId}/`);
      return account?.gst_no || "";
    }
    if (receipt?.customer_name) {
      const body = await safeGet<any>("pos/account/", { search: receipt.customer_name });
      const accounts: any[] = Array.isArray(body) ? body : body?.results ?? [];
      const name = String(receipt.customer_name).trim().toLowerCase();
      const match = accounts.find(
        (a) => a.account_name?.trim().toLowerCase() === name,
      );
      return match?.gst_no || "";
    }
  } catch (err) {
    console.error("Failed to fetch customer GST number:", err);
  }
  return "";
}

export function buildInvoiceData(r: any, branchGst: string, partyGst: string): InvoiceData {
  const b = r.branch_details || {};
  const c = r.customer_details || {};
  const inv = r.invoice_settings || {}; // Settings: bank details + terms

  return {
    title: "TAX INVOICE",
    invoiceNo: r.bill_no ?? "",
    date: r.date ?? "",
    time: r.time ?? "",
    dueDate: r.due_date ?? "",
    paymentTerms: r.payment_mode ?? "",
    placeOfSupply: r.customer_state || c.state || "",
    createdBy: r.created_by_name ?? "",
    seller: {
      name: b.name || r.branch_name || "Branch",
      address: b.address || r.address || "",
      city: b.city,
      state: b.state || r.branch_state,
      pincode: b.pincode,
      phone: b.phone,
      email: b.email,
      gstin: b.gst_number || branchGst,
      pan: b.pan_number,
      logoUrl: b.logo_url,
      accountHolder: inv.bank_account_holder,
      bankName: inv.bank_name,
      accountNumber: inv.bank_account_number,
      ifsc: inv.bank_ifsc,
      bankBranch: inv.bank_branch,
      upiId: inv.bank_upi_id,
    },
    buyer: {
      name: c.name || r.customer_name || "-",
      address: c.address,
      city: c.city,
      state: c.state || r.customer_state,
      pincode: c.pincode,
      phone: c.mobile || c.phone || r.mobile,
      email: c.email,
      gstin: c.gst_no || partyGst,
      pan: c.pan_no,
    },
    items: (r.items || []).map((it: any) => ({
      name: it.name ?? "-",
      variant: [it.size, it.color].filter((x: string) => x && x !== "-").join(" / "),
      hsn: it.hsn_code,
      qty: Number(it.qty ?? 0),
      unit: it.unit,
      rate: Number(it.price ?? 0),
      discountPercent: Number(it.discount_percent ?? 0),
      taxable: Number(it.basic ?? 0),
      taxPercent: Number(it.tax_percent ?? 0),
      cgst: Number(it.cgst ?? 0),
      sgst: Number(it.sgst ?? 0),
      igst: Number(it.igst ?? 0),
      amount: Number(it.amount ?? 0),
    })),
    totalTaxable: Number(r.total_basic ?? 0),
    totalDiscount: Number(r.total_discount ?? 0),
    totalTax: Number(r.tax_amount ?? 0),
    freight: Number(r.freight ?? 0),
    otherExpense: Number(r.other_expense ?? 0),
    roundOff: Number(r.round_off ?? 0),
    grandTotal: Number(r.grand_total ?? 0),
    narration: r.narration ?? "",
    gstInclusive: !!r.gst_inclusive,
    taxMode: r.is_igst ? "igst" : "cgst_sgst",
    termsHtml: inv.terms_conditions || "",
  };
}
