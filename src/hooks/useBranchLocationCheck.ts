// src/hooks/useBranchLocationCheck.ts
import { useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";

import { safeGet, toasterrormsg } from "@/ApiHelper";

const PROFILE_ROUTE = "/profile";

// ApiHelper keeps the logged-in user's role in localStorage
const getUserRole = () =>
  (localStorage.getItem("role") || "").replace(/"/g, "").trim().toLowerCase();

export const useBranchLocationCheck = () => {
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();

  const checkLocation = async (): Promise<boolean> => {
    // Only superadmin needs this check
    if (getUserRole() !== "superadmin") return true;

    setIsLoading(true);
    try {
      const response = await safeGet<any>("pos/auth/me/");
      if (!response?.success) {
        toasterrormsg("Could not verify branch location.");
        return false;
      }

      const { city, state, country } = response.data ?? {};
      if (!city?.trim() || !state?.trim() || !country?.trim()) {
        toast.warning("Location Incomplete!", {
          description: "Please add City, State, and Country in your Profile first.",
          action: { label: "Go to Profile", onClick: () => navigate(PROFILE_ROUTE) },
          duration: 10000,
        });
        return false;
      }
      return true;
    } catch (error) {
      console.error("Location check error:", error);
      toasterrormsg("Could not verify branch location.");
      return false;
    } finally {
      setIsLoading(false);
    }
  };

  return { checkLocation, isLoading };
};
