"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";

const emptySubscribe = () => () => {};

export function ThemeToggleButton() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <Button
      type="button"
      variant="forgeSecondary"
      size="sm"
      onClick={() => setTheme(isDark ? "light" : "dark")}
      aria-label={isDark ? "Aktifkan Mode Terang" : "Aktifkan Mode Gelap"}
      className="h-9 px-4 text-xs font-semibold"
    >
      {mounted ? (
        isDark ? (
          <>
            <Sun weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mode Terang</span>
          </>
        ) : (
          <>
            <Moon weight="bold" className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Mode Gelap</span>
          </>
        )
      ) : (
        <span>Mode Gelap</span>
      )}
    </Button>
  );
}
