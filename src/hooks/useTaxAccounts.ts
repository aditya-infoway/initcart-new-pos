// src/hooks/useTaxAccounts.ts
import { useEffect, useState } from "react";

import { safeGet } from "@/ApiHelper";

export interface TaxAccount {
  id: number;
  system_key: string; // PURCHASE_CGST, SALES_IGST ...
  account_name: string;
  side: "Dr" | "Cr";
}

export const useTaxAccounts = () => {
  const [accounts, setAccounts] = useState<Record<string, TaxAccount>>({});

  useEffect(() => {
    safeGet<TaxAccount[]>("pos/default-tax-accounts/")
      .then((rows) => {
        const map: Record<string, TaxAccount> = {};
        (rows || []).forEach((a) => { map[a.system_key] = a; });
        setAccounts(map);
      })
      .catch(() => {});
  }, []);

  return accounts;
};
