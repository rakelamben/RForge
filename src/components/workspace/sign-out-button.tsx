"use client";

import * as React from "react";
import { SignOut } from "@phosphor-icons/react";
import { useSignOutAction } from "@/lib/use-sign-out";
import { Button } from "@/components/ui/button";

export function SignOutButton() {
  const { isSigningOut, executeSignOut } = useSignOutAction({
    redirectTo: "/",
  });

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={isSigningOut}
      onClick={executeSignOut}
      aria-label="Keluar dari akun"
      title="Keluar"
    >
      <SignOut weight="bold" className="h-4 w-4" aria-hidden="true" />
    </Button>
  );
}
