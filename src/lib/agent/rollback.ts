import type { AllowedWriteMenu, RouterClient } from "@/lib/router/types";
import { sanitizeRouterErrorForUser } from "./error-sanitizer";
import type {
  AppliedResourceRecord,
  RollbackReport,
  RollbackStepResult,
} from "./schemas";

/**
 * Reverse Dependency deletion order for Sandbox Reset (Rank 100 -> 10):
 * Firewall -> Queue -> Bridge Ports -> WiFi/Wireless Virtual APs -> NAT ->
 * DHCP Server -> DHCP Network -> Pool -> IP -> Bridge.
 */
const SANDBOX_RESET_MENUS: readonly AllowedWriteMenu[] = [
  "/ip/firewall/filter",
  "/queue/simple",
  "/interface/bridge/port",
  "/interface/wifi",
  "/interface/wireless",
  "/ip/firewall/nat",
  "/ip/dhcp-server",
  "/ip/dhcp-server/network",
  "/ip/pool",
  "/ip/address",
  "/interface/bridge",
];

function isAlreadyRemovedError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  return (
    msg.includes("404") ||
    msg.includes("tidak ditemukan") ||
    msg.includes("no such item")
  );
}

/**
 * Executes Ordered Rollback strictly from highest rollbackRank (100) down to lowest (10),
 * breaking ties in reverse insertion order (LIFO), and restoring singleton snapshots (e.g. /ip/dns).
 */
export async function executeOrderedRollback(params: {
  routerClient: RouterClient;
  resources: AppliedResourceRecord[];
  triggeredBy: "auto" | "manual" | "demo_simulation";
  reason: string;
  onStep?: (step: RollbackStepResult) => void;
}): Promise<RollbackReport> {
  const { routerClient, resources, triggeredBy, reason, onStep } = params;

  const indexed = resources.map((rec, originalIndex) => ({
    rec,
    originalIndex,
  }));

  // Strict descending rollbackRank (100 -> 10), ties LIFO
  indexed.sort((a, b) => {
    if (b.rec.rollbackRank !== a.rec.rollbackRank) {
      return b.rec.rollbackRank - a.rec.rollbackRank;
    }
    return b.originalIndex - a.originalIndex;
  });

  const steps: RollbackStepResult[] = [];
  let allOk = true;

  for (const { rec } of indexed) {
    try {
      if (rec.kind === "created") {
        await routerClient.remove(rec.menu, rec.routerId);
        const result: RollbackStepResult = {
          label: `Menghapus ${rec.label}`,
          status: "ok",
        };
        steps.push(result);
        onStep?.(result);
      } else {
        await routerClient.set(rec.menu, rec.previousState, rec.routerId);
        const result: RollbackStepResult = {
          label: `Memulihkan ${rec.label} ke pengaturan awal`,
          status: "ok",
        };
        steps.push(result);
        onStep?.(result);
      }
    } catch (err) {
      if (rec.kind === "created" && isAlreadyRemovedError(err)) {
        const result: RollbackStepResult = {
          label: `${rec.label} sudah tidak ada di router`,
          status: "ok",
        };
        steps.push(result);
        onStep?.(result);
      } else {
        allOk = false;
        const result: RollbackStepResult = {
          label: `Gagal memulihkan ${rec.label}`,
          status: "error",
          detail: sanitizeRouterErrorForUser(
            err,
            "Terjadi kendala saat memulihkan pengaturan ini."
          ),
        };
        steps.push(result);
        onStep?.(result);
      }
    }
  }

  return {
    triggeredBy,
    reason,
    completed: allOk,
    steps,
    rolledBackAt: new Date().toISOString(),
  };
}

export interface SandboxResetResult {
  removedCount: number;
  errors: string[];
}

/**
 * Deletes ONLY resources tagged with `comment` starting with `"agent:"` on a sandbox router,
 * strictly in Reverse Dependency Order (Rank 100 -> 10). Never touches non-`agent:` management objects.
 */
export async function executeSandboxReset(params: {
  routerClient: RouterClient;
}): Promise<SandboxResetResult> {
  const { routerClient } = params;
  let removedCount = 0;
  const errors: string[] = [];

  for (const menu of SANDBOX_RESET_MENUS) {
    let rows: Record<string, string>[] = [];
    try {
      rows = await routerClient.getRaw(menu);
    } catch {
      // Optional menus (e.g. /interface/wifi on CHR without WiFi package) can be skipped cleanly
      continue;
    }

    const agentRows = rows.filter(
      (row) => typeof row.comment === "string" && row.comment.startsWith("agent:")
    );

    for (const row of agentRows) {
      const id = row[".id"];
      if (!id) continue;
      try {
        await routerClient.remove(menu, id);
        removedCount++;
      } catch (err) {
        if (!isAlreadyRemovedError(err)) {
          errors.push(
            sanitizeRouterErrorForUser(
              err,
              `Gagal menghapus pengaturan pada ${menu}.`
            )
          );
        }
      }
    }
  }

  return { removedCount, errors };
}
