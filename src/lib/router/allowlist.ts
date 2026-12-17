import {
  ALLOWED_READ_MENUS,
  ALLOWED_WRITE_MENUS,
  type AllowedReadMenu,
  type AllowedWriteMenu,
} from "./types";

const READ_MENU_SET = new Set<string>(ALLOWED_READ_MENUS);
const WRITE_MENU_SET = new Set<string>(ALLOWED_WRITE_MENUS);

export class RouterAllowlistError extends Error {
  readonly menu: string;
  readonly operation: "read" | "write";

  constructor(operation: "read" | "write", menu: string) {
    super(
      `Akses ${operation} ke menu RouterOS "${menu}" diblokir oleh allowlist keamanan RForge.`
    );
    this.name = "RouterAllowlistError";
    this.menu = menu;
    this.operation = operation;
  }
}

function normalizeMenuPath(menu: string): string {
  const trimmed = menu.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.includes("..") ||
    trimmed.includes("?") ||
    trimmed.includes("#") ||
    /\s/.test(trimmed)
  ) {
    return "";
  }
  return trimmed.replace(/\/+$/, "");
}

export function assertAllowedReadMenu(menu: string): AllowedReadMenu {
  const normalized = normalizeMenuPath(menu);
  if (!READ_MENU_SET.has(normalized)) {
    throw new RouterAllowlistError("read", menu);
  }
  return normalized as AllowedReadMenu;
}

export function assertAllowedWriteMenu(menu: string): AllowedWriteMenu {
  const normalized = normalizeMenuPath(menu);
  if (!WRITE_MENU_SET.has(normalized)) {
    throw new RouterAllowlistError("write", menu);
  }
  return normalized as AllowedWriteMenu;
}

export function assertValidRouterId(id: string): string {
  const trimmed = id.trim();
  if (!/^\*[0-9A-Fa-f]+$/.test(trimmed)) {
    throw new Error(`Format .id RouterOS tidak valid: "${id}"`);
  }
  return trimmed;
}
