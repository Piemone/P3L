export type PrintMode = "browser" | "rawbt";

export interface ReceiptItem {
  name: string;
  qty: number;
  price: number;
  subtotal: number;
  catatan?: string;
}

export interface ReceiptData {
  id: string;
  createdAt: string;
  kasirName: string;
  orderType: "Dine-In" | "Takeaway";
  customerNote?: string;
  items: ReceiptItem[];
  totalAmount: number;
  paymentMethod: "CASH" | "QRIS";
  cashReceived?: number;
  changeAmount?: number;
  edcRef?: string;
}

export const STORE_NAME = 'AYAM CABE IJO "KAROMAH"';
export const STORE_ADDRESS = "Jl. Raya Condet, Jakarta Timur";
export const RECEIPT_FOOTER = "Terima kasih, selamat menikmati!";
export const RECEIPT_WIDTH = 32;
export const PRINT_MODE_STORAGE_KEY = "ayamcajo_print_mode";

const ESC_INIT = "\x1B\x40";
const ESC_ALIGN_LEFT = "\x1B\x61\x00";
const ESC_ALIGN_CENTER = "\x1B\x61\x01";
const ESC_BOLD_ON = "\x1B\x45\x01";
const ESC_BOLD_OFF = "\x1B\x45\x00";

/**
 * Normalizes a Firestore transaction ID into an 8-character uppercase receipt code.
 */
export function formatReceiptId(docId: string): string {
  const cleaned = docId.trim().slice(-8).toUpperCase();
  return cleaned || "--------";
}

/**
 * Formats a Date, Firestore Timestamp-like object, string, or number into `DD/MM/YYYY HH:mm` WIB.
 */
export function formatWibDateTime(
  input?: Date | { toDate?: () => Date } | string | number | null
): string {
  let date: Date;

  if (input instanceof Date) {
    date = input;
  } else if (
    input &&
    typeof input === "object" &&
    "toDate" in input &&
    typeof input.toDate === "function"
  ) {
    date = input.toDate();
  } else if (typeof input === "string" || typeof input === "number") {
    date = new Date(input);
  } else {
    date = new Date();
  }

  if (Number.isNaN(date.getTime())) {
    date = new Date();
  }

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const getPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";

  const day = getPart("day");
  const month = getPart("month");
  const year = getPart("year");
  const hour = getPart("hour") === "24" ? "00" : getPart("hour");
  const minute = getPart("minute");

  return `${day}/${month}/${year} ${hour}:${minute}`;
}

/**
 * Formats an integer with Indonesian dot thousand separators (deterministic ASCII).
 */
export function formatNumberId(value: number): string {
  const rounded = Math.round(value);
  const absFormatted = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return rounded < 0 ? `-${absFormatted}` : absFormatted;
}

/**
 * Formats a currency value as `Rp12.000` (or `-Rp12.000`).
 */
export function formatRp(value: number): string {
  const rounded = Math.round(value);
  const absFormatted = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return rounded < 0 ? `-Rp${absFormatted}` : `Rp${absFormatted}`;
}

/**
 * Sanitizes text into printable ASCII safe for 58mm ESC/POS printers (e.g. CP-58 KI).
 */
export function sanitizeAsciiForEscPos(text: string): string {
  const mapped = text
    .replace(/\u00A0/g, " ")
    .replace(/½/g, "1/2")
    .replace(/¼/g, "1/4")
    .replace(/¾/g, "3/4")
    .replace(/×/g, "x")
    .replace(/[–—−]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/[•·]/g, "-");

  return mapped
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\x20-\x7E]/g, "");
}

/**
 * Wraps text into lines of at most `maxWidth` characters, splitting oversized tokens cleanly.
 */
export function wrapText(
  text: string,
  maxWidth: number = RECEIPT_WIDTH
): string[] {
  const normalized = sanitizeAsciiForEscPos(text).replace(/\s+/g, " ").trim();
  if (!normalized) return [""];

  const words = normalized.split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    if (word.length > maxWidth) {
      if (current) {
        lines.push(current);
        current = "";
      }
      for (let i = 0; i < word.length; i += maxWidth) {
        const slice = word.slice(i, i + maxWidth);
        if (slice.length === maxWidth) {
          lines.push(slice);
        } else {
          current = slice;
        }
      }
      continue;
    }

    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxWidth) {
      current = `${current} ${word}`;
    } else {
      lines.push(current);
      current = word;
    }
  }

  if (current) {
    lines.push(current);
  }

  return lines.length > 0 ? lines : [""];
}

/**
 * Formats a single 32-character row with left-aligned and right-aligned text.
 */
export function padLeftRight(
  left: string,
  right: string,
  width: number = RECEIPT_WIDTH
): string {
  const cleanLeft = sanitizeAsciiForEscPos(left).replace(/\s+/g, " ").trim();
  const cleanRight = sanitizeAsciiForEscPos(right).replace(/\s+/g, " ").trim();

  if (cleanRight.length >= width) {
    return cleanRight.slice(0, width);
  }

  const maxLeftLen = Math.max(0, width - cleanRight.length - 1);
  const fittedLeft =
    cleanLeft.length > maxLeftLen
      ? cleanLeft.slice(0, maxLeftLen)
      : cleanLeft;

  const spaces = Math.max(1, width - fittedLeft.length - cleanRight.length);
  return `${fittedLeft}${" ".repeat(spaces)}${cleanRight}`;
}

/**
 * Builds a complete 58mm (32-char/line) ESC/POS payload string.
 */
export function buildEscPos58mm(receipt: ReceiptData): string {
  const sep = "-".repeat(RECEIPT_WIDTH);
  const lines: string[] = [];

  lines.push(ESC_INIT);

  // Header (Center, Bold)
  lines.push(ESC_ALIGN_CENTER);
  lines.push(ESC_BOLD_ON);
  lines.push(`${STORE_NAME}\n`);
  lines.push(`${STORE_ADDRESS}\n`);
  lines.push(ESC_BOLD_OFF);

  const receiptId = sanitizeAsciiForEscPos(receipt.id) || "--------";
  const createdAt = sanitizeAsciiForEscPos(receipt.createdAt);
  const kasir = sanitizeAsciiForEscPos(receipt.kasirName || "Kasir") || "Kasir";
  const orderType = sanitizeAsciiForEscPos(receipt.orderType);

  // Info section
  lines.push(ESC_ALIGN_LEFT);
  lines.push(`${sep}\n`);
  lines.push(`${padLeftRight("Tanggal", createdAt, RECEIPT_WIDTH)}\n`);
  lines.push(`${padLeftRight("No. Struk", `#${receiptId}`, RECEIPT_WIDTH)}\n`);
  lines.push(`${padLeftRight("Kasir", kasir, RECEIPT_WIDTH)}\n`);
  lines.push(`${padLeftRight("Pesanan", orderType, RECEIPT_WIDTH)}\n`);

  const note = sanitizeAsciiForEscPos(receipt.customerNote ?? "").trim();
  if (note) {
    if ("Nama/Meja".length + 1 + note.length <= RECEIPT_WIDTH) {
      lines.push(`${padLeftRight("Nama/Meja", note, RECEIPT_WIDTH)}\n`);
    } else {
      for (const wrapped of wrapText(`Nama/Meja: ${note}`, RECEIPT_WIDTH)) {
        lines.push(`${wrapped}\n`);
      }
    }
  }

  // Items
  lines.push(`${sep}\n`);
  for (const item of receipt.items) {
    for (const nameLine of wrapText(item.name, RECEIPT_WIDTH)) {
      lines.push(`${nameLine}\n`);
    }
    const itemNote = sanitizeAsciiForEscPos(item.catatan ?? "").trim();
    if (itemNote) {
      for (const noteLine of wrapText(`  * ${itemNote}`, RECEIPT_WIDTH)) {
        lines.push(`${noteLine}\n`);
      }
    }
    const qtyPrice = `${item.qty} x ${formatNumberId(item.price)}`;
    const subtotalText = formatRp(item.subtotal);
    lines.push(`${padLeftRight(qtyPrice, subtotalText, RECEIPT_WIDTH)}\n`);
  }

  // Summary
  lines.push(`${sep}\n`);
  lines.push(ESC_BOLD_ON);
  lines.push(
    `${padLeftRight("TOTAL", formatRp(receipt.totalAmount), RECEIPT_WIDTH)}\n`
  );
  lines.push(ESC_BOLD_OFF);
  lines.push(
    `${padLeftRight("Metode", receipt.paymentMethod, RECEIPT_WIDTH)}\n`
  );

  if (receipt.paymentMethod === "CASH") {
    if (typeof receipt.cashReceived === "number") {
      lines.push(
        `${padLeftRight("Tunai", formatRp(receipt.cashReceived), RECEIPT_WIDTH)}\n`
      );
    }
    if (typeof receipt.changeAmount === "number") {
      lines.push(
        `${padLeftRight("Kembalian", formatRp(receipt.changeAmount), RECEIPT_WIDTH)}\n`
      );
    }
  } else if (receipt.paymentMethod === "QRIS") {
    const edcRef = sanitizeAsciiForEscPos(receipt.edcRef ?? "").trim();
    if (edcRef) {
      lines.push(`${padLeftRight("Ref EDC", edcRef, RECEIPT_WIDTH)}\n`);
    }
  }

  // Footer (Center) + 3 trailing blank lines for tearing
  lines.push(`${sep}\n`);
  lines.push(ESC_ALIGN_CENTER);
  lines.push(`${RECEIPT_FOOTER}\n\n\n\n`);

  return lines.join("");
}

/**
 * Encodes a UTF-8 string (including ESC/POS control bytes) to Base64 safely.
 */
export function utf8ToBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Triggers Android RawBT thermal printing via Chrome intent or deep link.
 */
export function printViaRawBT(receipt: ReceiptData): void {
  if (typeof window === "undefined") return;
  const escPosPayload = buildEscPos58mm(receipt);
  const base64Payload = utf8ToBase64(escPosPayload);
  const ua = navigator.userAgent || "";
  if (/android/i.test(ua) && /chrome/i.test(ua)) {
    window.location.href = `intent:base64,${base64Payload}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
    return;
  }
  window.location.href = `rawbt:base64,${base64Payload}`;
}
