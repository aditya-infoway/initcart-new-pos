// src/app/pages/settings/InvoiceBankTermsForm.tsx(theme)
// Themed version of components/settings/InvoiceBankTermsForm (+ its helpers).
// NOTE: backend keys assumed: `${prefix}_bank_account_holder`, `${prefix}_bank_name`, `${prefix}_bank_account_number`,
// `${prefix}_bank_ifsc`, `${prefix}_bank_branch`, `${prefix}_bank_upi_id`, `${prefix}_terms_conditions`
// with prefix = "sales" | "stock_transfer" | "b2b". Agar tumhare original helper me alag keys hain to yahan match kar lena.
import { BanknotesIcon, CheckIcon } from "@heroicons/react/24/outline";

import { Button, Input, Textarea } from "@/components/ui";

export type InvoicePrefix = "sales" | "stock_transfer" | "b2b";

export interface InvoiceFormValues {
  bank_account_holder: string;
  bank_name: string;
  bank_account_number: string;
  bank_ifsc: string;
  bank_branch: string;
  bank_upi_id: string;
  terms: string;
}

export const EMPTY_INVOICE_FORM: InvoiceFormValues = {
  bank_account_holder: "",
  bank_name: "",
  bank_account_number: "",
  bank_ifsc: "",
  bank_branch: "",
  bank_upi_id: "",
  terms: "",
};

export const invoiceFormFromData = (data: any, prefix: InvoicePrefix): InvoiceFormValues => ({
  bank_account_holder: data?.[`${prefix}_bank_account_holder`] || "",
  bank_name: data?.[`${prefix}_bank_name`] || "",
  bank_account_number: data?.[`${prefix}_bank_account_number`] || "",
  bank_ifsc: data?.[`${prefix}_bank_ifsc`] || "",
  bank_branch: data?.[`${prefix}_bank_branch`] || "",
  bank_upi_id: data?.[`${prefix}_bank_upi_id`] || "",
  terms: data?.[`${prefix}_terms_conditions`] || "",
});

export const invoiceFormToPayload = (v: InvoiceFormValues, prefix: InvoicePrefix) => ({
  [`${prefix}_bank_account_holder`]: v.bank_account_holder.trim(),
  [`${prefix}_bank_name`]: v.bank_name.trim(),
  [`${prefix}_bank_account_number`]: v.bank_account_number.replace(/\s/g, ""),
  [`${prefix}_bank_ifsc`]: v.bank_ifsc.trim().toUpperCase(),
  [`${prefix}_bank_branch`]: v.bank_branch.trim(),
  [`${prefix}_bank_upi_id`]: v.bank_upi_id.trim(),
  [`${prefix}_terms_conditions`]: v.terms,
});

export const validateInvoiceForm = (v: InvoiceFormValues): string | null => {
  const ifsc = v.bank_ifsc.trim().toUpperCase();
  const acc = v.bank_account_number.replace(/\s/g, "");
  const upi = v.bank_upi_id.trim();
  if (ifsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc)) return "Invalid IFSC code (e.g. SBIN0001234)";
  if (acc && !/^\d{9,18}$/.test(acc)) return "Account number must be 9 to 18 digits";
  if (upi && !/^[\w.\-]{2,256}@[A-Za-z]{2,64}$/.test(upi)) return "Invalid UPI ID (e.g. name@bank)";
  return null;
};

interface Props {
  title: string;
  description?: string;
  values: InvoiceFormValues;
  onChange: (v: InvoiceFormValues) => void;
  onSave: () => void;
  saving: boolean;
  buttonColor?: "primary" | "info" | "success" | "warning";
}

export default function InvoiceBankTermsForm({
  title, description, values, onChange, onSave, saving, buttonColor = "primary",
}: Props) {
  const set = (key: keyof InvoiceFormValues, value: string) => onChange({ ...values, [key]: value });

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 dark:border-dark-500 dark:bg-dark-750 space-y-4">
      <div>
        <div className="flex items-center gap-2 text-sm font-semibold text-primary-600 dark:text-primary-400">
          <BanknotesIcon className="size-4" />
          {title}
        </div>
        {description && <p className="mt-1 text-xs text-gray-400 dark:text-dark-400">{description}</p>}
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <Input label="Account Holder Name" value={values.bank_account_holder} maxLength={150}
          onChange={(e) => set("bank_account_holder", e.target.value)}
          placeholder="e.g. ABC Traders" classNames={{ input: "h-9 text-sm" }} />
        <Input label="Bank Name" value={values.bank_name} maxLength={100}
          onChange={(e) => set("bank_name", e.target.value)}
          placeholder="e.g. State Bank of India" classNames={{ input: "h-9 text-sm" }} />
        <Input label="Account Number" value={values.bank_account_number} maxLength={18} inputMode="numeric"
          onChange={(e) => set("bank_account_number", e.target.value.replace(/[^\d]/g, ""))}
          placeholder="9 to 18 digits" classNames={{ input: "h-9 text-sm" }} />
        <Input label="IFSC Code" value={values.bank_ifsc} maxLength={11}
          onChange={(e) => set("bank_ifsc", e.target.value.toUpperCase())}
          placeholder="e.g. SBIN0001234" classNames={{ input: "h-9 text-sm" }} />
        <Input label="Bank Branch" value={values.bank_branch} maxLength={100}
          onChange={(e) => set("bank_branch", e.target.value)}
          placeholder="e.g. Navrangpura, Ahmedabad" classNames={{ input: "h-9 text-sm" }} />
        <Input label="UPI ID" value={values.bank_upi_id} maxLength={100}
          onChange={(e) => set("bank_upi_id", e.target.value)}
          placeholder="e.g. abctraders@sbi" classNames={{ input: "h-9 text-sm" }} />
      </div>

      <div>
        <label className="mb-1.5 block text-sm font-semibold text-gray-700 dark:text-dark-200">
          Terms &amp; Conditions
        </label>
        <Textarea
          value={values.terms}
          onChange={(e: any) => set("terms", e.target.value)}
          placeholder="e.g. 1. Goods once sold will not be taken back..."
          rows={6}
        />
      </div>

      <div className="flex justify-end">
        <Button color={buttonColor as any} className="h-10 min-w-[170px] gap-2 rounded-md px-6 text-sm"
          onClick={onSave} disabled={saving}>
          {saving ? (
            <>
              <span className="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
              Saving…
            </>
          ) : (
            <>
              <CheckIcon className="size-4" />
              Save Invoice Details
            </>
          )}
        </Button>
      </div>
    </div>
  );
}