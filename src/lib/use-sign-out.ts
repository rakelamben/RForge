"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { signOut } from "@/lib/auth-client";

export function useSignOutAction(options?: { redirectTo?: string }) {
  const router = useRouter();
  const [isSigningOut, setIsSigningOut] = React.useState(false);

  async function executeSignOut() {
    setIsSigningOut(true);
    try {
      const res = await signOut();
      if (res?.error) {
        toast.error("Gagal menutup sesi. Coba lagi.");
        return false;
      }

      toast.success("Sesi ditutup.");
      if (options?.redirectTo) {
        router.push(options.redirectTo);
      }
      router.refresh();
      return true;
    } catch {
      toast.error("Gagal menghubungi server untuk keluar.");
      return false;
    } finally {
      setIsSigningOut(false);
    }
  }

  return { isSigningOut, executeSignOut };
}
