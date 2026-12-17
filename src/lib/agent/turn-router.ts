import type { ChangeProposalStatus } from "@/db/schema";

export type TurnIntent =
  | "general_chat"
  | "clarify_answer"
  | "ask_about_plan"
  | "plan_revision"
  | "cancel_proposal"
  | "read_only_diagnose"
  | "config_change";

export interface TurnRouteContext {
  activeProposalStatus: ChangeProposalStatus | null;
  routerLabel: string;
}

export interface DeterministicRouteResult {
  intent: TurnIntent;
  layer: "deterministic";
  directReply?: string;
}

const EXACT_CANCEL_PHRASES = new Set([
  "batal",
  "batalkan",
  "cancel",
  "gak jadi",
  "ga jadi",
  "nggak jadi",
  "tidak jadi",
  "gajadi",
  "stop",
  "batalin",
  "batal aja",
  "cancel aja",
  "batal deh",
  "gak jadi deh",
  "tutup rencana",
  "batalkan rencana",
  "batalkan saja",
]);

const EXACT_GREETING_OR_ACK_PHRASES = new Set([
  "halo",
  "hallo",
  "hello",
  "hi",
  "hai",
  "hey",
  "hei",
  "p",
  "pagi",
  "siang",
  "sore",
  "malam",
  "selamat pagi",
  "selamat siang",
  "selamat sore",
  "selamat malam",
  "assalamualaikum",
  "terima kasih",
  "terimakasih",
  "makasih",
  "thanks",
  "thank you",
  "thx",
  "ok",
  "oke",
  "okey",
  "okay",
  "sip",
  "siap",
  "mantap",
  "baik",
  "tes",
  "test",
  "halo rforge",
  "hai rforge",
]);

const TECHNICAL_NETWORK_KEYWORDS =
  /\b(router|mikrotik|routeros|ip|cidr|subnet|dhcp|pool|bridge|port|ether\d*|wlan\d*|wifi|ssid|firewall|nat|masquerade|queue|bandwidth|limit|mbps|kbps|ping|dns|wan|lan|vlan|cgnat|winbox|ssh|telnet|ftp|audit|status|cek|periksa|setup|atur|buat|buatkan|konfigurasi|config|isolasi|blokir|block|ubah|ganti|tambah|hapus|reset|rollback|kos|kafe|kantor|tamu|penghuni)\b/i;

function normalizePhrase(input: string): string {
  return input
    .toLowerCase()
    .replace(/[!.,?~:;()[\]{}"'`]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function hasStrongNetworkActionHint(message: string): boolean {
  return TECHNICAL_NETWORK_KEYWORDS.test(message);
}

/**
 * Layer 1 (Deterministic, 0 LLM calls, < 1ms):
 * Catches explicit cancellations and pure greetings/thanks/acks before touching
 * RouterOS or spending Gemini RPD quota.
 */
export function matchDeterministicTurnRoute(
  message: string,
  context: TurnRouteContext,
  explicitAction?: "cancel_proposal"
): DeterministicRouteResult | null {
  const hasCancelableProposal =
    context.activeProposalStatus === "CLARIFYING" ||
    context.activeProposalStatus === "AWAIT_APPROVAL";

  if (explicitAction === "cancel_proposal") {
    return {
      intent: "cancel_proposal",
      layer: "deterministic",
      directReply: hasCancelableProposal
        ? "Rencana yang tertunda telah dibatalkan. Tidak ada perubahan yang diterapkan ke router."
        : "Tidak ada rencana aktif yang perlu dibatalkan.",
    };
  }

  const normalized = normalizePhrase(message);
  if (!normalized) {
    return {
      intent: "general_chat",
      layer: "deterministic",
      directReply: "Tulis kebutuhan jaringan atau pertanyaan tentang router Anda.",
    };
  }

  // Cancel intent only applies when a proposal is actively paused
  if (hasCancelableProposal && EXACT_CANCEL_PHRASES.has(normalized)) {
    return {
      intent: "cancel_proposal",
      layer: "deterministic",
      directReply:
        "Baik, rencana yang tertunda dibatalkan. Tidak ada perubahan yang diterapkan ke router.",
    };
  }

  // Pure greetings / thanks / short acknowledgements (NEVER swallow networking keywords like "ping")
  if (
    normalized.length <= 40 &&
    EXACT_GREETING_OR_ACK_PHRASES.has(normalized) &&
    !hasStrongNetworkActionHint(normalized)
  ) {
    const isThanks =
      normalized.includes("terima kasih") ||
      normalized.includes("terimakasih") ||
      normalized.includes("makasih") ||
      normalized === "thanks" ||
      normalized === "thank you" ||
      normalized === "thx";

    if (context.activeProposalStatus === "CLARIFYING") {
      return {
        intent: "general_chat",
        layer: "deterministic",
        directReply: isThanks
          ? "Sama-sama. Masih ada klarifikasi yang menunggu di atas — silakan jawab jika ingin melanjutkan rencana, atau klik Batal untuk membatalkan."
          : `Halo! RForge terhubung ke ${context.routerLabel}. Masih ada klarifikasi tertunda di atas — kamu bisa menjawabnya untuk lanjut, klik Batal, atau tulis kebutuhan lain.`,
      };
    }

    if (context.activeProposalStatus === "AWAIT_APPROVAL") {
      return {
        intent: "general_chat",
        layer: "deterministic",
        directReply: isThanks
          ? "Sama-sama. Rencana konfigurasi masih siap ditinjau di panel kanan."
          : `Halo! Rencana konfigurasi untuk ${context.routerLabel} masih menunggu persetujuanmu. Kamu bisa menanyakan detail langkahnya, meminta revisi, atau klik Approve / Tolak.`,
      };
    }

    if (isThanks) {
      return {
        intent: "general_chat",
        layer: "deterministic",
        directReply:
          "Sama-sama! Beri tahu saja jika ingin memeriksa status router atau menyusun konfigurasi lainnya.",
      };
    }

    return {
      intent: "general_chat",
      layer: "deterministic",
      directReply: `Halo! RForge siap membantu inspeksi, audit, dan konfigurasi aman MikroTik RouterOS v7 pada ${context.routerLabel}. Tulis kebutuhan jaringanmu atau tanyakan kondisi router saat ini.`,
    };
  }

  return null;
}
