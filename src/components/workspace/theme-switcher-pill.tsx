"use client";

import * as React from "react";
import { useTheme } from "next-themes";
import { Moon, Sun } from "@phosphor-icons/react";
import { cn } from "@/lib/utils";

const emptySubscribe = () => () => {};

export function ThemeSwitcherPill() {
  const { resolvedTheme, setTheme } = useTheme();
  const mounted = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const isDark = mounted && resolvedTheme === "dark";

  return (
    <div
      role="group"
      aria-label="Pilihan tema antarmuka"
      className="grid h-[38px] w-full grid-cols-2 gap-0.5 rounded-full bg-subtle p-[3px]"
    >
      <button
        type="button"
        onClick={() => setTheme("light")}
        aria-label="Mode Terang"
        aria-pressed={!isDark}
        className={cn(
          "flex h-full cursor-pointer items-center justify-center rounded-full transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50",
          !isDark
            ? "bg-surface text-ink shadow-xs"
            : "text-muted-ink hover:text-ink"
        )}
      >
        <Sun weight="bold" className="h-4 w-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={() => setTheme("dark")}
        aria-label="Mode Gelap"
        aria-pressed={isDark}
        className={cn(
          "flex h-full cursor-pointer items-center justify-center rounded-full transition-all motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-forge-primary/50",
          isDark
            ? "bg-surface text-ink shadow-xs"
            : "text-muted-ink hover:text-ink"
        )}
      >
        <Moon weight="bold" className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
