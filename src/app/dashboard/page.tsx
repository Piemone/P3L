"use client";

import { useEffect, useState, useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  collection,
  onSnapshot,
  query,
  orderBy,
  doc,
  setDoc,
  updateDoc,
  addDoc,
  deleteDoc,
} from "firebase/firestore";
import { signOut } from "firebase/auth";
import { db, auth } from "@/lib/firebase";
import { useAuthRole } from "@/lib/useAuthRole";
import * as XLSX from "xlsx";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Area,
  AreaChart,
} from "recharts";

// ─── Types ───────────────────────────────────────────────────────
interface Transaction {
  id: string;
  totalAmount: number;
  totalItems: number;
  createdAt: any;
  items: Array<{ name: string; qty: number; price: number }>;
  payment_method?: string; // "CASH" | "QRIS"
  // camelCase (legacy / fallback)
  cashierName?: string;
  orderType?: string;
  edcRef?: string;
  // snake_case (format kasir page)
  kasir_name?: string;
  order_type?: string;
  edc_ref?: string;
}

interface DailyRecap {
  dateLabel: string;
  dateObj: Date;
  totalOmzet: number;
  totalStruk: number;
  transactions: Transaction[];
}

interface MenuItemDoc {
  id: string;
  nama_item: string;
  kategori: string;
  harga: number;
  is_available: boolean;
}

// ─── Seed data (36 item, ID tetap menu_01 … menu_36) ────────────
type SeedItem = Omit<MenuItemDoc, "id"> & { _id: string };
const SEED_MENUS: SeedItem[] = [
  // Paket
  { _id: "menu_01", nama_item: "Ayam kecil + nasi", kategori: "Paket", harga: 10000, is_available: true },
  { _id: "menu_02", nama_item: "Ayam besar + nasi", kategori: "Paket", harga: 18000, is_available: true },
  { _id: "menu_03", nama_item: "Soto ayam + nasi", kategori: "Paket", harga: 10000, is_available: true },
  // Lauk Utama & Ikan
  { _id: "menu_04", nama_item: "Ayam besar", kategori: "Lauk Utama & Ikan", harga: 15000, is_available: true },
  { _id: "menu_05", nama_item: "Ayam kecil", kategori: "Lauk Utama & Ikan", harga: 10000, is_available: true },
  { _id: "menu_06", nama_item: "Ikan nila", kategori: "Lauk Utama & Ikan", harga: 14000, is_available: true },
  { _id: "menu_07", nama_item: "Ikan lele", kategori: "Lauk Utama & Ikan", harga: 10000, is_available: true },
  { _id: "menu_08", nama_item: "Udang", kategori: "Lauk Utama & Ikan", harga: 10000, is_available: true },
  { _id: "menu_09", nama_item: "Ikan cue", kategori: "Lauk Utama & Ikan", harga: 10000, is_available: true },
  { _id: "menu_10", nama_item: "Ikan bandeng", kategori: "Lauk Utama & Ikan", harga: 10000, is_available: true },
  { _id: "menu_11", nama_item: "Ikan sepat", kategori: "Lauk Utama & Ikan", harga: 5000, is_available: true },
  { _id: "menu_12", nama_item: "Ikan dendeng (3 pcs)", kategori: "Lauk Utama & Ikan", harga: 5000, is_available: true },
  { _id: "menu_13", nama_item: "Ikan peda", kategori: "Lauk Utama & Ikan", harga: 10000, is_available: true },
  { _id: "menu_14", nama_item: "Cumi asin", kategori: "Lauk Utama & Ikan", harga: 5000, is_available: true },
  // Add-on & Lalapan
  { _id: "menu_15", nama_item: "Ati ampela", kategori: "Add-on & Lalapan", harga: 5000, is_available: true },
  { _id: "menu_16", nama_item: "Kulit", kategori: "Add-on & Lalapan", harga: 3000, is_available: true },
  { _id: "menu_17", nama_item: "Usus", kategori: "Add-on & Lalapan", harga: 3000, is_available: true },
  { _id: "menu_18", nama_item: "Ceker (per tusuk)", kategori: "Add-on & Lalapan", harga: 2000, is_available: true },
  { _id: "menu_19", nama_item: "Kepala (per tusuk)", kategori: "Add-on & Lalapan", harga: 2000, is_available: true },
  { _id: "menu_20", nama_item: "Terong ungu", kategori: "Add-on & Lalapan", harga: 4000, is_available: true },
  { _id: "menu_21", nama_item: "Terong bulat", kategori: "Add-on & Lalapan", harga: 2000, is_available: true },
  { _id: "menu_22", nama_item: "Jukut goreng (Kecil)", kategori: "Add-on & Lalapan", harga: 3000, is_available: true },
  { _id: "menu_23", nama_item: "Jukut goreng (Besar)", kategori: "Add-on & Lalapan", harga: 5000, is_available: true },
  { _id: "menu_24", nama_item: "Kol goreng (Kecil)", kategori: "Add-on & Lalapan", harga: 3000, is_available: true },
  { _id: "menu_25", nama_item: "Kol goreng (Besar)", kategori: "Add-on & Lalapan", harga: 5000, is_available: true },
  { _id: "menu_26", nama_item: "Jengkol", kategori: "Add-on & Lalapan", harga: 2000, is_available: true },
  // Nasi & Sayur
  { _id: "menu_27", nama_item: "Nasi ½ porsi", kategori: "Nasi & Sayur", harga: 3000, is_available: true },
  { _id: "menu_28", nama_item: "Nasi 1 porsi", kategori: "Nasi & Sayur", harga: 5000, is_available: true },
  { _id: "menu_29", nama_item: "Nasi tutug oncom", kategori: "Nasi & Sayur", harga: 7000, is_available: true },
  { _id: "menu_30", nama_item: "Aneka tumisan", kategori: "Nasi & Sayur", harga: 5000, is_available: true },
  { _id: "menu_31", nama_item: "Sayur asem", kategori: "Nasi & Sayur", harga: 5000, is_available: true },
  // Minuman
  { _id: "menu_32", nama_item: "Es teh manis", kategori: "Minuman", harga: 3000, is_available: true },
  { _id: "menu_33", nama_item: "Es teh tawar", kategori: "Minuman", harga: 2000, is_available: true },
  { _id: "menu_34", nama_item: "Le mineral", kategori: "Minuman", harga: 4000, is_available: true },
  { _id: "menu_35", nama_item: "Oasis", kategori: "Minuman", harga: 3000, is_available: true },
  { _id: "menu_36", nama_item: "Oasis cup", kategori: "Minuman", harga: 1000, is_available: true },
];

const KATEGORI_OPTIONS = [
  "Paket",
  "Lauk Utama & Ikan",
  "Add-on & Lalapan",
  "Nasi & Sayur",
  "Minuman",
];

type DashboardTab = "rekap" | "menu";
type PeriodFilter = "today" | "week" | "month" | "custom";

// ─── Helper: format date to WIB datetime string ──────────────────
function formatDateWIB(date: Date): string {
  return date.toLocaleString("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

function formatCurrency(amount: number): string {
  return `Rp ${amount.toLocaleString("id-ID")}`;
}

// ─── Custom Tooltip for Chart ─────────────────────────────────────
function CustomChartTooltip({ active, payload, label }: any) {
  if (active && payload && payload.length) {
    return (
      <div className="bg-white border border-[#1F3D2B]/10 rounded-xl shadow-lg p-3 text-xs">
        <p className="font-bold text-[#1F3D2B] mb-1">{label}</p>
        {payload.map((entry: any, i: number) => (
          <p key={i} style={{ color: entry.color }} className="font-semibold">
            {entry.name}: {formatCurrency(entry.value)}
          </p>
        ))}
      </div>
    );
  }
  return null;
}

// ─── Component ───────────────────────────────────────────────────
export default function DashboardPage() {
  const router = useRouter();
  const { user, role, loading: authLoading } = useAuthRole();

  // Tab state
  const [activeTab, setActiveTab] = useState<DashboardTab>("rekap");

  // ══════════════════════════════════════════════════════════════
  //  REKAP STATE
  // ══════════════════════════════════════════════════════════════
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [dailyRecaps, setDailyRecaps] = useState<DailyRecap[]>([]);
  const [loading, setLoading] = useState(true);

  const [customPrompt, setCustomPrompt] = useState("");
  const [aiAnalysis, setAiAnalysis] = useState("");
  const [analyzing, setAnalyzing] = useState(false);

  // Period filter
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("today");
  const [inputStartDate, setInputStartDate] = useState<string>("");
  const [inputEndDate, setInputEndDate] = useState<string>("");
  const [activeStartDate, setActiveStartDate] = useState<string>("");
  const [activeEndDate, setActiveEndDate] = useState<string>("");

  // Void transaction state
  const [voidTarget, setVoidTarget] = useState<Transaction | null>(null);
  const [voiding, setVoiding] = useState(false);

  // ══════════════════════════════════════════════════════════════
  //  MENU STATE
  // ══════════════════════════════════════════════════════════════
  const [menuItems, setMenuItems] = useState<MenuItemDoc[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [seedResult, setSeedResult] = useState("");

  const [newNama, setNewNama] = useState("");
  const [newKategori, setNewKategori] = useState(KATEGORI_OPTIONS[0]);
  const [newHarga, setNewHarga] = useState("");
  const [addingItem, setAddingItem] = useState(false);

  const [editItem, setEditItem] = useState<MenuItemDoc | null>(null);
  const [editNama, setEditNama] = useState("");
  const [editHarga, setEditHarga] = useState("");
  const [editKategori, setEditKategori] = useState("");
  const [saving, setSaving] = useState(false);

  const [menuKategoriFilter, setMenuKategoriFilter] = useState("Semua");

  // ── Proteksi ──
  useEffect(() => {
    if (!authLoading && (!user || role !== "owner")) {
      router.replace("/");
    }
  }, [authLoading, user, role, router]);

  // ── Listener: transactions ──
  useEffect(() => {
    if (authLoading || role !== "owner") return;

    const q = query(collection(db, "transactions"), orderBy("createdAt", "desc"));

    const unsubscribe = onSnapshot(
      q,
      (querySnapshot) => {
        const data: Transaction[] = [];
        querySnapshot.forEach((docSnap) => {
          data.push({ id: docSnap.id, ...docSnap.data() } as Transaction);
        });

        setTransactions(data);

        const grouped = data.reduce((acc, trx) => {
          const dateObj = trx.createdAt?.toDate
            ? trx.createdAt.toDate()
            : new Date(trx.createdAt || Date.now());

          const dateKey = dateObj.toLocaleDateString("id-ID", {
            weekday: "long",
            day: "numeric",
            month: "long",
            year: "numeric",
          });

          if (!acc[dateKey]) {
            acc[dateKey] = {
              dateLabel: dateKey,
              dateObj,
              totalOmzet: 0,
              totalStruk: 0,
              transactions: [],
            };
          }

          acc[dateKey].totalOmzet += trx.totalAmount || 0;
          acc[dateKey].totalStruk += 1;
          acc[dateKey].transactions.push(trx);

          return acc;
        }, {} as Record<string, DailyRecap>);

        const sortedRecaps = Object.values(grouped).sort(
          (a, b) => b.dateObj.getTime() - a.dateObj.getTime()
        );
        setDailyRecaps(sortedRecaps);
        setLoading(false);
      },
      (error) => {
        console.error("Gagal menarik data transaksi real-time:", error);
        setLoading(false);
      }
    );

    return () => unsubscribe();
  }, [authLoading, role]);

  // ── Listener: menus (real-time) ──
  useEffect(() => {
    if (authLoading || role !== "owner") return;

    const unsubscribe = onSnapshot(
      collection(db, "menus"),
      (snapshot) => {
        const items: MenuItemDoc[] = [];
        snapshot.forEach((docSnap) => {
          const d = docSnap.data();
          items.push({
            id: docSnap.id,
            nama_item: d.nama_item ?? "",
            kategori: d.kategori ?? "",
            harga: d.harga ?? 0,
            is_available: d.is_available ?? true,
          });
        });
        const catOrder = KATEGORI_OPTIONS.reduce((m, c, i) => { m[c] = i; return m; }, {} as Record<string, number>);
        items.sort((a, b) => {
          const ca = catOrder[a.kategori] ?? 99;
          const cb = catOrder[b.kategori] ?? 99;
          if (ca !== cb) return ca - cb;
          return a.nama_item.localeCompare(b.nama_item);
        });
        setMenuItems(items);
        setMenuLoading(false);
      },
      (error) => {
        console.error("Gagal menarik data menu:", error);
        setMenuLoading(false);
      }
    );

    return () => unsubscribe();
  }, [authLoading, role]);

  // ══════════════════════════════════════════════════════════════
  //  PERIOD FILTER HELPERS
  // ══════════════════════════════════════════════════════════════
  function getDateRange(period: PeriodFilter): { start: Date | null; end: Date | null } {
    const now = new Date();
    if (period === "today") {
      const start = new Date(now);
      start.setHours(0, 0, 0, 0);
      const end = new Date(now);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
    if (period === "week") {
      const day = now.getDay(); // 0=Sun
      const diffToMon = (day === 0 ? -6 : 1 - day);
      const start = new Date(now);
      start.setDate(now.getDate() + diffToMon);
      start.setHours(0, 0, 0, 0);
      const end = new Date(now);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
    if (period === "month") {
      const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      const end = new Date(now);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    }
    // custom
    return {
      start: activeStartDate ? (() => { const d = new Date(activeStartDate); d.setHours(0,0,0,0); return d; })() : null,
      end: activeEndDate ? (() => { const d = new Date(activeEndDate); d.setHours(23,59,59,999); return d; })() : null,
    };
  }

  const handlePeriodClick = (period: PeriodFilter) => {
    setPeriodFilter(period);
    if (period !== "custom") {
      setInputStartDate("");
      setInputEndDate("");
      setActiveStartDate("");
      setActiveEndDate("");
    }
  };

  const applyCustomFilter = () => {
    if (inputStartDate && inputEndDate) {
      if (new Date(inputStartDate) > new Date(inputEndDate)) {
        alert("Validasi Error: Tanggal 'Dari' tidak boleh melewati tanggal 'Sampai'.");
        return;
      }
    }
    setActiveStartDate(inputStartDate);
    setActiveEndDate(inputEndDate);
    setPeriodFilter("custom");
  };

  const resetFilter = () => {
    setInputStartDate("");
    setInputEndDate("");
    setActiveStartDate("");
    setActiveEndDate("");
    setPeriodFilter("today");
  };

  // ── Filtered recaps based on period ──
  const filteredRecaps = useMemo(() => {
    const { start, end } = getDateRange(periodFilter);
    if (!start && !end) return dailyRecaps;
    return dailyRecaps.filter((day) => {
      const targetTime = new Date(day.dateObj).getTime();
      if (start && end) return targetTime >= start.getTime() && targetTime <= end.getTime();
      if (start) return targetTime >= start.getTime();
      if (end) return targetTime <= end.getTime();
      return true;
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dailyRecaps, periodFilter, activeStartDate, activeEndDate]);

  // ── Flat list of filtered transactions ──
  const filteredTransactions = useMemo(() => {
    return filteredRecaps.flatMap((day) => day.transactions);
  }, [filteredRecaps]);

  // ── KPI Calculations ──
  const kpiTotal = useMemo(() => filteredTransactions.reduce((s, t) => s + (t.totalAmount || 0), 0), [filteredTransactions]);
  const kpiCash = useMemo(() => filteredTransactions.filter(t => (t.payment_method?.toUpperCase() ?? "") === "CASH").reduce((s, t) => s + (t.totalAmount || 0), 0), [filteredTransactions]);
  const kpiQris = useMemo(() => filteredTransactions.filter(t => (t.payment_method?.toUpperCase() ?? "") === "QRIS").reduce((s, t) => s + (t.totalAmount || 0), 0), [filteredTransactions]);
  const kpiCount = filteredTransactions.length;

  // ── Chart Data: daily omzet within filtered range ──
  const chartData = useMemo(() => {
    const map: Record<string, { label: string; cash: number; qris: number; total: number }> = {};
    filteredTransactions.forEach((trx) => {
      const dateObj = trx.createdAt?.toDate
        ? trx.createdAt.toDate()
        : new Date(trx.createdAt || Date.now());
      const key = dateObj.toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit" });
      if (!map[key]) map[key] = { label: key, cash: 0, qris: 0, total: 0 };
      const method = trx.payment_method?.toUpperCase() ?? "";
      const amt = trx.totalAmount || 0;
      if (method === "CASH") map[key].cash += amt;
      else if (method === "QRIS") map[key].qris += amt;
      map[key].total += amt;
    });
    // Sort by date ascending
    return Object.values(map).sort((a, b) => {
      const [da, ma] = a.label.split("/").map(Number);
      const [db2, mb] = b.label.split("/").map(Number);
      if (ma !== mb) return ma - mb;
      return da - db2;
    });
  }, [filteredTransactions]);

  // ── Period label for display ──
  const periodLabel = useMemo(() => {
    if (periodFilter === "today") return "Hari Ini";
    if (periodFilter === "week") return "Minggu Ini";
    if (periodFilter === "month") return "Bulan Ini";
    if (activeStartDate && activeEndDate) return `${activeStartDate} s/d ${activeEndDate}`;
    if (activeStartDate) return `Sejak ${activeStartDate}`;
    if (activeEndDate) return `Sampai ${activeEndDate}`;
    return "Semua Data";
  }, [periodFilter, activeStartDate, activeEndDate]);

  // ══════════════════════════════════════════════════════════════
  //  VOID TRANSACTION HANDLER
  // ══════════════════════════════════════════════════════════════
  async function handleVoidTransaction() {
    if (!voidTarget) return;
    setVoiding(true);
    try {
      await deleteDoc(doc(db, "transactions", voidTarget.id));
      setVoidTarget(null);
    } catch (err) {
      console.error("Void error:", err);
      alert("Gagal menghapus transaksi. Cek koneksi dan coba lagi.");
    } finally {
      setVoiding(false);
    }
  }

  // ══════════════════════════════════════════════════════════════
  //  EXPORT EXCEL HANDLER
  // ══════════════════════════════════════════════════════════════
  const handleExportExcel = () => {
    if (filteredTransactions.length === 0) {
      alert("Tidak ada data untuk diekspor pada periode tersebut.");
      return;
    }

    const wb = XLSX.utils.book_new();
    const ws_data: any[][] = [];

    // Header row
    ws_data.push([
      "No",
      "Tanggal & Waktu",
      "ID Transaksi",
      "Nama Kasir",
      "Tipe Pesanan",
      "Detail Item",
      "Metode Pembayaran",
      "No. Ref EDC",
      "Total Nominal",
    ]);

    // Sort by date ascending for export
    const sortedTrx = [...filteredTransactions].sort((a, b) => {
      const da = a.createdAt?.toDate ? a.createdAt.toDate().getTime() : new Date(a.createdAt || 0).getTime();
      const db2 = b.createdAt?.toDate ? b.createdAt.toDate().getTime() : new Date(b.createdAt || 0).getTime();
      return da - db2;
    });

    sortedTrx.forEach((trx, idx) => {
      const dateObj = trx.createdAt?.toDate
        ? trx.createdAt.toDate()
        : new Date(trx.createdAt || Date.now());
      const dateStr = formatDateWIB(dateObj);
      const detailItem = trx.items?.map((i) => `${i.name} (x${i.qty})`).join(", ") ?? "-";
      const method = trx.payment_method ?? "-";
      ws_data.push([
        idx + 1,
        dateStr,
        trx.id,
        trx.kasir_name || trx.cashierName || "-",
        trx.order_type || trx.orderType || "-",
        detailItem,
        method,
        method.toUpperCase() === "QRIS" ? (trx.edc_ref || trx.edcRef || "-") : "-",
        trx.totalAmount || 0,
      ]);
    });

    // Data rows span: row 2 to row (sortedTrx.length + 1) in 1-based Excel
    const dataStartRow = 2;
    const dataEndRow = sortedTrx.length + 1;
    const totalNominalCol = "I"; // Column I = Total Nominal (1-indexed = 9th)
    // Payment method column = G (index 7, 1-based)
    const paymentMethodCol = "G";

    // Blank separator row
    ws_data.push([]);

    // Summary rows with Excel formulas (bold via cell style later)
    const summaryRowStart = dataEndRow + 2; // +1 blank row

    ws_data.push([
      "", "", "", "", "", "", "", "TOTAL PENJUALAN TUNAI (CASH)",
      { f: `SUMIF(${paymentMethodCol}${dataStartRow}:${paymentMethodCol}${dataEndRow},"CASH",${totalNominalCol}${dataStartRow}:${totalNominalCol}${dataEndRow})` },
    ]);
    ws_data.push([
      "", "", "", "", "", "", "", "TOTAL PENJUALAN QRIS (EDC)",
      { f: `SUMIF(${paymentMethodCol}${dataStartRow}:${paymentMethodCol}${dataEndRow},"QRIS",${totalNominalCol}${dataStartRow}:${totalNominalCol}${dataEndRow})` },
    ]);
    ws_data.push([
      "", "", "", "", "", "", "", "GRAND TOTAL PENJUALAN",
      { f: `SUM(${totalNominalCol}${dataStartRow}:${totalNominalCol}${dataEndRow})` },
    ]);

    const ws = XLSX.utils.aoa_to_sheet(ws_data);

    // ── Column widths ──
    ws["!cols"] = [
      { wch: 5 },   // No
      { wch: 22 },  // Tanggal & Waktu
      { wch: 24 },  // ID Transaksi
      { wch: 18 },  // Nama Kasir
      { wch: 14 },  // Tipe Pesanan
      { wch: 50 },  // Detail Item
      { wch: 18 },  // Metode Pembayaran
      { wch: 20 },  // No. Ref EDC
      { wch: 18 },  // Total Nominal
    ];

    // ── Apply bold styling on header + summary rows ──
    const boldStyle = { font: { bold: true } };
    const summaryLabelStyle = { font: { bold: true }, alignment: { horizontal: "right" as const } };
    const summaryValueStyle = {
      font: { bold: true },
      numFmt: "#,##0",
      fill: { fgColor: { rgb: "FFF3E0" } },
    };
    const headerStyle = {
      font: { bold: true, color: { rgb: "FFFFFF" } },
      fill: { fgColor: { rgb: "1F3D2B" } },
      alignment: { horizontal: "center" as const },
    };

    // Header row styling (row index 0 = row 1 in Excel)
    const headerCols = ["A","B","C","D","E","F","G","H","I"];
    headerCols.forEach((col) => {
      const cell = ws[`${col}1`];
      if (cell) cell.s = headerStyle;
    });

    // Summary rows styling
    const summaryRows = [summaryRowStart, summaryRowStart + 1, summaryRowStart + 2];
    summaryRows.forEach((r) => {
      const labelCell = ws[`H${r}`];
      const valueCell = ws[`I${r}`];
      if (labelCell) labelCell.s = summaryLabelStyle;
      if (valueCell) valueCell.s = summaryValueStyle;
    });

    // Format numeric cells in Total Nominal column as currency
    for (let r = dataStartRow; r <= dataEndRow; r++) {
      const cell = ws[`I${r}`];
      if (cell) {
        cell.s = { numFmt: "#,##0" };
      }
    }

    XLSX.utils.book_append_sheet(wb, ws, "Rekap Penjualan");

    const rangeLabel = periodFilter === "custom"
      ? `${activeStartDate || "All"}_to_${activeEndDate || "All"}`
      : periodFilter;
    const fileName = `Rekap_AyamCajo_${rangeLabel}.xlsx`;
    XLSX.writeFile(wb, fileName);
  };

  // ══════════════════════════════════════════════════════════════
  //  AI ANALYSIS HANDLER
  // ══════════════════════════════════════════════════════════════
  async function handleAnalyze() {
    if (filteredRecaps.length === 0) {
      alert("Belum ada data untuk dianalisis!");
      return;
    }
    setAnalyzing(true);
    setAiAnalysis("");
    try {
      const summaryData = filteredRecaps.map((day) => ({
        tanggal: day.dateLabel,
        totalOmzet: day.totalOmzet,
        jumlahTransaksi: day.totalStruk,
        rincianItem: day.transactions.flatMap((t) => t.items),
      }));
      const baseDataContext = `Berikut adalah data rekap penjualan (difilter dari rentang tanggal yang dipilih) UMKM "Ayam Cajo":\n${JSON.stringify(summaryData, null, 2)}\n\n`;
      const finalPrompt =
        customPrompt.trim() !== ""
          ? `${baseDataContext}Pertanyaan / Perintah dari owner: "${customPrompt}"\n\nTolong jawab pertanyaan tersebut berdasarkan data di atas dengan Bahasa Indonesia yang kasual tapi profesional.`
          : `${baseDataContext}Tolong bertindak sebagai konsultan bisnis UMKM kuliner. Analisis data rekap di atas, berikan ringkasan performa, menu potensial, serta saran strategi singkat dalam Bahasa Indonesia.`;
      const res = await fetch("/api/evaluate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt: finalPrompt }),
      });
      const data = await res.json();
      if (data.result) setAiAnalysis(data.result);
      else setAiAnalysis("Gagal mendapatkan analisis dari AI.");
    } catch (error) {
      console.error("Error analyzing:", error);
      setAiAnalysis("Terjadi kesalahan saat menghubungi AI.");
    } finally {
      setAnalyzing(false);
    }
  }

  // ══════════════════════════════════════════════════════════════
  //  MENU HANDLERS
  // ══════════════════════════════════════════════════════════════
  async function handleSeedMenus() {
    setSeeding(true);
    setSeedResult("");
    try {
      const promises = SEED_MENUS.map((item) => {
        const { _id, ...data } = item;
        return setDoc(doc(db, "menus", _id), data, { merge: true });
      });
      await Promise.all(promises);
      setSeedResult(`✅ Berhasil seed ${SEED_MENUS.length} item menu (idempotent).`);
    } catch (err) {
      console.error("Seed error:", err);
      setSeedResult("❌ Gagal seed data menu. Cek console untuk detail.");
    } finally {
      setSeeding(false);
    }
  }

  async function handleToggleAvailability(item: MenuItemDoc) {
    try {
      await updateDoc(doc(db, "menus", item.id), {
        is_available: !item.is_available,
      });
    } catch (err) {
      console.error("Toggle error:", err);
      alert("Gagal mengubah status ketersediaan.");
    }
  }

  async function handleAddMenuItem(e: React.FormEvent) {
    e.preventDefault();
    if (!newNama.trim() || !newHarga.trim()) return;
    setAddingItem(true);
    try {
      await addDoc(collection(db, "menus"), {
        nama_item: newNama.trim(),
        kategori: newKategori,
        harga: Number(newHarga),
        is_available: true,
      });
      setNewNama("");
      setNewHarga("");
      setNewKategori(KATEGORI_OPTIONS[0]);
    } catch (err) {
      console.error("Add error:", err);
      alert("Gagal menambahkan item menu.");
    } finally {
      setAddingItem(false);
    }
  }

  function openEditModal(item: MenuItemDoc) {
    setEditItem(item);
    setEditNama(item.nama_item);
    setEditHarga(String(item.harga));
    setEditKategori(item.kategori);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editItem || !editNama.trim() || !editHarga.trim()) return;
    setSaving(true);
    try {
      await updateDoc(doc(db, "menus", editItem.id), {
        nama_item: editNama.trim(),
        harga: Number(editHarga),
        kategori: editKategori,
      });
      setEditItem(null);
    } catch (err) {
      console.error("Edit error:", err);
      alert("Gagal menyimpan perubahan.");
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteMenuItem(item: MenuItemDoc) {
    if (!confirm(`Yakin hapus "${item.nama_item}" dari menu?`)) return;
    try {
      await deleteDoc(doc(db, "menus", item.id));
    } catch (err) {
      console.error("Delete error:", err);
      alert("Gagal menghapus item menu.");
    }
  }

  const filteredMenuItems = useMemo(() => {
    if (menuKategoriFilter === "Semua") return menuItems;
    return menuItems.filter((m) => m.kategori === menuKategoriFilter);
  }, [menuItems, menuKategoriFilter]);

  // ── Guard ──
  if (authLoading || !user || role !== "owner") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#E8DCC4] text-[#1F3D2B]">
        <p className="text-lg font-semibold animate-pulse">Memuat...</p>
      </div>
    );
  }

  // ── KPI Card component ──
  const KpiCard = ({
    label,
    value,
    sub,
    accent,
    icon,
  }: {
    label: string;
    value: string;
    sub?: string;
    accent?: boolean;
    icon: string;
  }) => (
    <div className={`bg-white p-5 rounded-2xl shadow-md border-l-4 flex flex-col gap-2 ${accent ? "border-[#D35400]" : "border-[#1F3D2B]"}`}>
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-black uppercase tracking-widest text-[#1F3D2B]/60">{label}</span>
        <span className="text-xl">{icon}</span>
      </div>
      <p className={`text-2xl md:text-3xl font-black tracking-tight ${accent ? "text-[#D35400]" : "text-[#1F3D2B]"}`}>{value}</p>
      {sub && <p className="text-[10px] text-[#1F3D2B]/40 font-semibold">{sub}</p>}
    </div>
  );

  return (
    <main className="p-4 md:p-8 max-w-7xl mx-auto font-sans bg-[#E8DCC4] min-h-screen text-[#1F3D2B]">
      {/* ─── Header Dashboard ─── */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6 bg-[#1F3D2B] p-4 md:p-5 rounded-2xl text-[#E8DCC4] shadow-md">
        <div>
          <p className="text-[10px] md:text-[11px] font-medium tracking-[0.22em] uppercase">OWNER PANEL</p>
          <h1 className="text-xl md:text-2xl font-bold">Dashboard Ayam Cajo</h1>
        </div>
        <div className="flex w-full sm:w-auto gap-2">
          <a
            href="/"
            className="flex-1 sm:flex-none px-4 py-2 bg-white/10 text-[#E8DCC4] rounded-lg text-sm font-semibold hover:bg-white/20 transition text-center"
          >
            Kembali ke Kasir
          </a>
          <button
            onClick={() => signOut(auth)}
            className="flex-1 sm:flex-none px-4 py-2 bg-white/10 text-[#E8DCC4] rounded-lg text-sm font-semibold hover:bg-white/20 transition text-center"
          >
            Logout
          </button>
        </div>
      </div>

      {/* ─── Tab Navigation ─── */}
      <div className="flex gap-2 mb-6">
        <button
          onClick={() => setActiveTab("rekap")}
          className={`flex-1 sm:flex-none px-6 py-3 rounded-xl text-sm font-bold uppercase tracking-wide transition ${
            activeTab === "rekap"
              ? "bg-[#1F3D2B] text-white shadow-lg"
              : "bg-white text-[#1F3D2B] hover:bg-[#1F3D2B]/10 border border-[#1F3D2B]/20"
          }`}
        >
          📊 Rekap Penjualan
        </button>
        <button
          onClick={() => setActiveTab("menu")}
          className={`flex-1 sm:flex-none px-6 py-3 rounded-xl text-sm font-bold uppercase tracking-wide transition ${
            activeTab === "menu"
              ? "bg-[#1F3D2B] text-white shadow-lg"
              : "bg-white text-[#1F3D2B] hover:bg-[#1F3D2B]/10 border border-[#1F3D2B]/20"
          }`}
        >
          🍗 Manajemen Menu
        </button>
      </div>

      {/* ═══════════════════════════════════════════════════════════
          TAB: REKAP PENJUALAN
      ═══════════════════════════════════════════════════════════ */}
      {activeTab === "rekap" && (
        <>
          {/* ── Period Filter Bar ── */}
          <div className="bg-white p-4 md:p-5 rounded-2xl shadow-md mb-6 border border-[#1F3D2B]/5">
            <div className="flex flex-col gap-4">
              {/* Preset Buttons */}
              <div className="flex flex-wrap gap-2 items-center">
                <span className="text-[11px] font-black text-[#1F3D2B]/50 uppercase tracking-widest mr-1">Periode:</span>
                {(["today", "week", "month", "custom"] as PeriodFilter[]).map((p) => {
                  const labels: Record<PeriodFilter, string> = {
                    today: "Hari Ini",
                    week: "Minggu Ini",
                    month: "Bulan Ini",
                    custom: "Custom",
                  };
                  return (
                    <button
                      key={p}
                      onClick={() => handlePeriodClick(p)}
                      className={`px-4 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wide transition border ${
                        periodFilter === p
                          ? "bg-[#1F3D2B] text-white border-[#1F3D2B] shadow"
                          : "bg-white text-[#1F3D2B]/70 border-[#1F3D2B]/20 hover:border-[#1F3D2B]/50"
                      }`}
                    >
                      {labels[p]}
                    </button>
                  );
                })}
              </div>

              {/* Custom Date Range (shown when "custom" is selected) */}
              {periodFilter === "custom" && (
                <div className="flex flex-col sm:flex-row items-center gap-3 pt-1 border-t border-[#1F3D2B]/5">
                  <div className="flex w-full sm:w-auto items-center gap-2">
                    <span className="text-[11px] font-bold text-[#1F3D2B]/70 uppercase w-12 sm:w-auto">Dari:</span>
                    <input
                      type="date"
                      value={inputStartDate}
                      onChange={(e) => setInputStartDate(e.target.value)}
                      className="w-full sm:w-auto bg-[#E8DCC4]/20 border border-[#1F3D2B]/20 rounded-lg p-2 text-sm text-[#1F3D2B] focus:outline-none focus:border-[#D35400]"
                    />
                  </div>
                  <div className="flex w-full sm:w-auto items-center gap-2">
                    <span className="text-[11px] font-bold text-[#1F3D2B]/70 uppercase w-12 sm:w-auto">Sampai:</span>
                    <input
                      type="date"
                      value={inputEndDate}
                      onChange={(e) => setInputEndDate(e.target.value)}
                      className="w-full sm:w-auto bg-[#E8DCC4]/20 border border-[#1F3D2B]/20 rounded-lg p-2 text-sm text-[#1F3D2B] focus:outline-none focus:border-[#D35400]"
                    />
                  </div>
                  <button
                    onClick={applyCustomFilter}
                    className="w-full sm:w-auto px-4 py-2 bg-[#1F3D2B] text-white text-xs font-bold rounded-lg hover:bg-[#152c1e] transition uppercase tracking-wide"
                  >
                    Terapkan
                  </button>
                  <button
                    onClick={resetFilter}
                    className="w-full sm:w-auto px-3 py-2 bg-red-50 text-red-600 text-xs font-bold rounded-lg hover:bg-red-100 transition uppercase tracking-wide"
                  >
                    Reset
                  </button>
                </div>
              )}

              {/* Active filter info + Export button */}
              <div className="flex flex-col sm:flex-row justify-between items-center gap-3 pt-1 border-t border-[#1F3D2B]/5">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse"></span>
                  <span className="text-xs font-semibold text-[#1F3D2B]/60">
                    Menampilkan: <span className="text-[#1F3D2B] font-bold">{periodLabel}</span>
                    {" · "}
                    <span className="text-[#D35400] font-bold">{kpiCount} transaksi</span>
                  </span>
                </div>
                <button
                  onClick={handleExportExcel}
                  disabled={loading || filteredTransactions.length === 0}
                  className="w-full sm:w-auto px-5 py-2.5 bg-[#D35400] text-white font-bold rounded-lg shadow hover:bg-[#b04600] disabled:opacity-50 transition uppercase tracking-wide text-xs flex justify-center items-center gap-2"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
                  </svg>
                  Export Excel (.xlsx)
                </button>
              </div>
            </div>
          </div>

          {/* ── 4 KPI Cards ── */}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4 mb-6">
            <KpiCard
              label="Total Omzet"
              value={formatCurrency(kpiTotal)}
              sub={periodLabel}
              icon="💰"
            />
            <KpiCard
              label="Total Tunai (Cash)"
              value={formatCurrency(kpiCash)}
              sub="Cocokkan dengan laci kasir"
              accent
              icon="💵"
            />
            <KpiCard
              label="Total QRIS / EDC"
              value={formatCurrency(kpiQris)}
              sub="Cocokkan settlement EDC"
              icon="📱"
            />
            <KpiCard
              label="Jumlah Transaksi"
              value={`${kpiCount} Struk`}
              sub={periodLabel}
              icon="🧾"
            />
          </div>

          {/* ── Sales Chart ── */}
          <div className="bg-white p-5 md:p-6 rounded-2xl shadow-md mb-6 border border-[#1F3D2B]/5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2 mb-5">
              <div>
                <h3 className="text-base md:text-lg font-bold">Grafik Tren Penjualan</h3>
                <p className="text-[11px] text-[#1F3D2B]/50 mt-0.5">{periodLabel} · per hari</p>
              </div>
              <div className="flex items-center gap-4 text-[11px] font-bold">
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-[#1F3D2B] inline-block"></span>Cash</span>
                <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-[#D35400] inline-block"></span>QRIS</span>
              </div>
            </div>
            {chartData.length === 0 ? (
              <div className="h-48 flex items-center justify-center text-sm text-[#1F3D2B]/40">
                Tidak ada data pada periode ini
              </div>
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={chartData} margin={{ top: 4, right: 8, bottom: 4, left: 8 }} barCategoryGap="30%">
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8DCC4" vertical={false} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: "#1F3D2B", fontWeight: 600 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`}
                    tick={{ fontSize: 11, fill: "#1F3D2B99" }}
                    axisLine={false}
                    tickLine={false}
                    width={48}
                  />
                  <Tooltip content={<CustomChartTooltip />} />
                  <Bar dataKey="cash" name="Cash" fill="#1F3D2B" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="qris" name="QRIS" fill="#D35400" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>

          {/* ── AI Analysis ── */}
          <div className="bg-white p-5 md:p-6 rounded-2xl shadow-md mb-6 border border-[#1F3D2B]/5">
            <div className="mb-4">
              <h3 className="text-base md:text-lg font-bold">Analisa Dengan AI</h3>
              <p className="text-[11px] md:text-xs text-[#1F3D2B]/60 mt-1">
                AI akan menganalisis data berdasarkan {periodLabel}.
              </p>
            </div>
            <div className="flex flex-col gap-3">
              <textarea
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Tanya ke AI (contoh: Mana hari terbaik minggu ini?)..."
                className="w-full bg-[#E8DCC4]/20 border border-[#1F3D2B]/20 rounded-xl p-4 text-sm text-[#1F3D2B] focus:outline-none focus:border-[#D35400] transition-all resize-none"
                rows={2}
              ></textarea>
              <button
                onClick={handleAnalyze}
                disabled={analyzing || loading}
                className="w-full md:w-auto self-end px-6 py-3 bg-[#D35400] text-white font-bold rounded-xl shadow hover:bg-[#b04600] disabled:opacity-50 transition uppercase tracking-wide text-xs md:text-sm flex justify-center items-center gap-2"
              >
                {analyzing ? <span>AI Sedang Berpikir...</span> : <span>✨ Kirim ke AI</span>}
              </button>
            </div>
            {aiAnalysis && (
              <div className="mt-5 p-5 bg-[#E8DCC4]/30 border border-[#1F3D2B]/10 rounded-xl text-[#1F3D2B] text-sm whitespace-pre-line leading-relaxed shadow-inner">
                <h4 className="font-bold text-[#1F3D2B] mb-3 border-b border-[#1F3D2B]/10 pb-2">Jawaban Gemini:</h4>
                {aiAnalysis}
              </div>
            )}
          </div>

          {/* ── Transaction History Table ── */}
          <div className="bg-white rounded-2xl shadow-md overflow-hidden border border-[#1F3D2B]/5 mb-6">
            <div className="bg-[#1F3D2B]/5 px-5 py-4 border-b flex flex-row justify-between items-center gap-2">
              <div>
                <h3 className="text-base md:text-lg font-bold text-[#1F3D2B]">Riwayat Transaksi</h3>
                <p className="text-[11px] text-[#1F3D2B]/50 mt-0.5">{periodLabel} · {kpiCount} transaksi ditemukan</p>
              </div>
            </div>

            {loading ? (
              <p className="text-xs md:text-sm text-[#1F3D2B]/60 p-6 animate-pulse">Memuat data dari database...</p>
            ) : filteredTransactions.length === 0 ? (
              <p className="text-xs md:text-sm text-red-500 p-6 border border-red-200 m-4 rounded-xl bg-red-50">
                Tidak ada transaksi pada periode ini.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs md:text-sm text-[#1F3D2B] min-w-[800px]">
                  <thead className="text-[#1F3D2B]/60 uppercase text-[10px] md:text-[11px] border-b border-gray-100 bg-[#1F3D2B]/3">
                    <tr>
                      <th className="pb-3 pt-3 px-4 font-bold">No</th>
                      <th className="pb-3 pt-3 px-3 font-bold">Tanggal & Waktu</th>
                      <th className="pb-3 pt-3 px-3 font-bold">ID Transaksi</th>
                      <th className="pb-3 pt-3 px-3 font-bold">Kasir</th>
                      <th className="pb-3 pt-3 px-3 font-bold">Tipe</th>
                      <th className="pb-3 pt-3 px-3 font-bold">Detail Item</th>
                      <th className="pb-3 pt-3 px-3 font-bold">Metode</th>
                      <th className="pb-3 pt-3 px-3 font-bold">No. Ref EDC</th>
                      <th className="pb-3 pt-3 px-3 font-bold text-right">Total</th>
                      <th className="pb-3 pt-3 px-3 font-bold text-center">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {filteredTransactions.map((trx, idx) => {
                      const dateObj = trx.createdAt?.toDate
                        ? trx.createdAt.toDate()
                        : new Date(trx.createdAt || Date.now());
                      const method = trx.payment_method?.toUpperCase() ?? "";
                      return (
                        <tr key={trx.id} className="hover:bg-[#E8DCC4]/20 transition">
                          <td className="py-3 px-4 font-bold text-[#1F3D2B]/40">{idx + 1}</td>
                          <td className="py-3 px-3 whitespace-nowrap text-[10px] text-[#1F3D2B]/70">
                            {dateObj.toLocaleDateString("id-ID", { day: "2-digit", month: "short", year: "numeric" })}
                            <br />
                            <span className="text-[9px] font-mono">
                              {dateObj.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-mono text-[9px] md:text-[10px] text-gray-400 max-w-[90px] truncate">{trx.id}</td>
                          <td className="py-3 px-3 font-semibold text-[11px]">{trx.kasir_name || trx.cashierName || <span className="text-[#1F3D2B]/30 italic">-</span>}</td>
                          <td className="py-3 px-3">
                            {(trx.order_type || trx.orderType) ? (
                              <span className="bg-[#1F3D2B]/10 text-[#1F3D2B] px-2 py-0.5 rounded-full text-[10px] font-bold">
                                {trx.order_type || trx.orderType}
                              </span>
                            ) : <span className="text-[#1F3D2B]/30 italic text-[10px]">-</span>}
                          </td>
                          <td className="py-3 px-3 max-w-[220px]">
                            <div className="flex flex-wrap gap-1">
                              {trx.items?.map((i, iIdx) => (
                                <span key={iIdx} className="inline-block bg-[#E8DCC4]/60 px-2 py-0.5 rounded text-[10px] text-[#1F3D2B] font-semibold border border-[#E8DCC4]">
                                  {i.name} ×{i.qty}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-3 px-3">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              method === "CASH"
                                ? "bg-green-100 text-green-700"
                                : method === "QRIS"
                                ? "bg-blue-100 text-blue-700"
                                : "bg-gray-100 text-gray-500"
                            }`}>
                              {method || "-"}
                            </span>
                          </td>
                          <td className="py-3 px-3 font-mono text-[10px] text-[#1F3D2B]/60">
                            {method === "QRIS" ? (trx.edc_ref || trx.edcRef || <span className="italic text-[#1F3D2B]/30">-</span>) : <span className="italic text-[#1F3D2B]/30">-</span>}
                          </td>
                          <td className="py-3 px-3 text-right font-bold text-[#D35400] whitespace-nowrap">
                            {formatCurrency(trx.totalAmount || 0)}
                          </td>
                          <td className="py-3 px-3 text-center">
                            <button
                              onClick={() => setVoidTarget(trx)}
                              className="px-2.5 py-1.5 bg-red-50 hover:bg-red-100 text-red-600 text-[10px] font-bold rounded-lg transition border border-red-200 hover:border-red-400 uppercase tracking-wide"
                              title="Void Transaksi"
                            >
                              Void
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {/* Summary footer */}
                  <tfoot className="border-t-2 border-[#1F3D2B]/10 bg-[#1F3D2B]/5">
                    <tr>
                      <td colSpan={6} className="py-3 px-4"></td>
                      <td className="py-3 px-3 text-[11px] font-bold text-[#1F3D2B]/60 uppercase tracking-wide">Grand Total</td>
                      <td></td>
                      <td className="py-3 px-3 text-right font-black text-[#1F3D2B] text-sm whitespace-nowrap">
                        {formatCurrency(kpiTotal)}
                      </td>
                      <td></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ═══════════════════════════════════════════════════════════
          TAB: MANAJEMEN MENU
      ═══════════════════════════════════════════════════════════ */}
      {activeTab === "menu" && (
        <>
          {/* ── Seed Data Button ── */}
          <div className="bg-white p-5 md:p-6 rounded-2xl shadow-md mb-6 border border-[#1F3D2B]/5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
              <div>
                <h3 className="text-base md:text-lg font-bold">🌱 Seed Data Menu Awal</h3>
                <p className="text-[11px] md:text-xs text-[#1F3D2B]/60 mt-1">
                  Masukkan 36 item menu bawaan ke Firestore. Aman diklik berulang kali (idempotent, tidak duplikasi).
                </p>
              </div>
              <button
                onClick={handleSeedMenus}
                disabled={seeding}
                className="w-full sm:w-auto px-6 py-3 bg-[#1F3D2B] text-white font-bold rounded-xl shadow hover:bg-[#152c1e] disabled:opacity-50 transition uppercase tracking-wide text-xs md:text-sm"
              >
                {seeding ? "Sedang Seed..." : "Seed Data Menu Awal"}
              </button>
            </div>
            {seedResult && (
              <p className={`mt-3 text-sm font-semibold ${seedResult.startsWith("✅") ? "text-green-700" : "text-red-600"}`}>
                {seedResult}
              </p>
            )}
          </div>

          {/* ── Add New Menu Item Form ── */}
          <div className="bg-white p-5 md:p-6 rounded-2xl shadow-md mb-6 border border-[#1F3D2B]/5">
            <h3 className="text-base md:text-lg font-bold mb-4">➕ Tambah Item Menu Baru</h3>
            <form onSubmit={handleAddMenuItem} className="flex flex-col sm:flex-row gap-3 items-end">
              <div className="flex-1 w-full">
                <label className="block text-[11px] font-bold text-[#1F3D2B]/70 uppercase mb-1">Nama Item</label>
                <input
                  type="text"
                  value={newNama}
                  onChange={(e) => setNewNama(e.target.value)}
                  required
                  placeholder="Contoh: Tahu goreng"
                  className="w-full bg-[#E8DCC4]/20 border border-[#1F3D2B]/20 rounded-lg p-2.5 text-sm text-[#1F3D2B] focus:outline-none focus:border-[#D35400]"
                />
              </div>
              <div className="w-full sm:w-48">
                <label className="block text-[11px] font-bold text-[#1F3D2B]/70 uppercase mb-1">Kategori</label>
                <select
                  value={newKategori}
                  onChange={(e) => setNewKategori(e.target.value)}
                  className="w-full bg-[#E8DCC4]/20 border border-[#1F3D2B]/20 rounded-lg p-2.5 text-sm text-[#1F3D2B] focus:outline-none focus:border-[#D35400]"
                >
                  {KATEGORI_OPTIONS.map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </select>
              </div>
              <div className="w-full sm:w-36">
                <label className="block text-[11px] font-bold text-[#1F3D2B]/70 uppercase mb-1">Harga (Rp)</label>
                <input
                  type="number"
                  value={newHarga}
                  onChange={(e) => setNewHarga(e.target.value)}
                  required
                  min={0}
                  placeholder="10000"
                  className="w-full bg-[#E8DCC4]/20 border border-[#1F3D2B]/20 rounded-lg p-2.5 text-sm text-[#1F3D2B] focus:outline-none focus:border-[#D35400]"
                />
              </div>
              <button
                type="submit"
                disabled={addingItem}
                className="w-full sm:w-auto px-6 py-2.5 bg-[#D35400] text-white font-bold rounded-lg shadow hover:bg-[#b04600] disabled:opacity-50 transition uppercase tracking-wide text-xs md:text-sm whitespace-nowrap"
              >
                {addingItem ? "Menambah..." : "Tambah"}
              </button>
            </form>
          </div>

          {/* ── Menu List ── */}
          <div className="bg-white p-5 md:p-6 rounded-2xl shadow-md border border-[#1F3D2B]/5">
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-5">
              <div>
                <h3 className="text-base md:text-lg font-bold">📋 Daftar Menu</h3>
                <p className="text-[11px] md:text-xs text-[#1F3D2B]/60 mt-1">
                  {menuItems.length} item total · Real-time dari Firestore
                </p>
              </div>
              <div className="w-full sm:w-auto">
                <select
                  value={menuKategoriFilter}
                  onChange={(e) => setMenuKategoriFilter(e.target.value)}
                  className="w-full sm:w-auto bg-[#E8DCC4]/20 border border-[#1F3D2B]/20 rounded-lg p-2 text-sm text-[#1F3D2B] focus:outline-none focus:border-[#D35400]"
                >
                  <option value="Semua">Semua Kategori</option>
                  {KATEGORI_OPTIONS.map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </select>
              </div>
            </div>

            {menuLoading ? (
              <p className="text-sm text-[#1F3D2B]/60 animate-pulse">Memuat data menu...</p>
            ) : filteredMenuItems.length === 0 ? (
              <p className="text-sm text-[#1F3D2B]/60">Belum ada item menu. Gunakan tombol &quot;Seed Data Menu Awal&quot; atau tambah manual.</p>
            ) : (
              <div className="space-y-3">
                {(() => {
                  const grouped: Record<string, MenuItemDoc[]> = {};
                  filteredMenuItems.forEach((item) => {
                    if (!grouped[item.kategori]) grouped[item.kategori] = [];
                    grouped[item.kategori].push(item);
                  });
                  return Object.entries(grouped).map(([kategori, items]) => (
                    <div key={kategori}>
                      <div className="flex items-center gap-2 mb-2 mt-4 first:mt-0">
                        <h4 className="text-sm font-bold text-[#1F3D2B] uppercase tracking-wide">{kategori}</h4>
                        <span className="text-[10px] bg-[#1F3D2B]/10 text-[#1F3D2B]/70 px-2 py-0.5 rounded-full font-bold">{items.length}</span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
                        {items.map((item) => (
                          <div
                            key={item.id}
                            className={`flex items-center justify-between gap-3 p-3 rounded-xl border transition-all ${
                              item.is_available
                                ? "bg-white border-[#1F3D2B]/10 hover:border-[#1F3D2B]/30"
                                : "bg-red-50/60 border-red-200 opacity-70"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <p className={`text-sm font-bold truncate ${!item.is_available ? "line-through text-[#1F3D2B]/40" : ""}`}>
                                {item.nama_item}
                              </p>
                              <p className="text-sm font-bold text-[#D35400]">
                                Rp {item.harga.toLocaleString("id-ID")}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <button
                                onClick={() => handleToggleAvailability(item)}
                                title={item.is_available ? "Tandai Habis" : "Tandai Tersedia"}
                                className={`relative inline-flex h-7 w-12 items-center rounded-full transition-colors duration-200 focus:outline-none ${
                                  item.is_available ? "bg-green-500" : "bg-red-400"
                                }`}
                              >
                                <span
                                  className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition-transform duration-200 ${
                                    item.is_available ? "translate-x-6" : "translate-x-1"
                                  }`}
                                />
                              </button>
                              <span className={`text-[10px] font-bold uppercase w-14 ${item.is_available ? "text-green-600" : "text-red-500"}`}>
                                {item.is_available ? "Tersedia" : "Habis"}
                              </span>
                              <button
                                onClick={() => openEditModal(item)}
                                className="p-1.5 rounded-lg hover:bg-[#E8DCC4]/50 text-[#1F3D2B]/60 hover:text-[#1F3D2B] transition"
                                title="Edit"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                                </svg>
                              </button>
                              <button
                                onClick={() => handleDeleteMenuItem(item)}
                                className="p-1.5 rounded-lg hover:bg-red-50 text-red-400 hover:text-red-600 transition"
                                title="Hapus"
                              >
                                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ));
                })()}
              </div>
            )}
          </div>
        </>
      )}

      {/* ─── Edit Menu Modal ─── */}
      {editItem && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h3 className="text-lg font-bold mb-4 text-[#1F3D2B]">✏️ Edit Item Menu</h3>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-[11px] font-bold text-[#1F3D2B]/70 uppercase mb-1">Nama Item</label>
                <input
                  type="text"
                  value={editNama}
                  onChange={(e) => setEditNama(e.target.value)}
                  required
                  className="w-full bg-[#E8DCC4]/20 border border-[#1F3D2B]/20 rounded-lg p-2.5 text-sm text-[#1F3D2B] focus:outline-none focus:border-[#D35400]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#1F3D2B]/70 uppercase mb-1">Kategori</label>
                <select
                  value={editKategori}
                  onChange={(e) => setEditKategori(e.target.value)}
                  className="w-full bg-[#E8DCC4]/20 border border-[#1F3D2B]/20 rounded-lg p-2.5 text-sm text-[#1F3D2B] focus:outline-none focus:border-[#D35400]"
                >
                  {KATEGORI_OPTIONS.map((k) => (
                    <option key={k} value={k}>{k}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#1F3D2B]/70 uppercase mb-1">Harga (Rp)</label>
                <input
                  type="number"
                  value={editHarga}
                  onChange={(e) => setEditHarga(e.target.value)}
                  required
                  min={0}
                  className="w-full bg-[#E8DCC4]/20 border border-[#1F3D2B]/20 rounded-lg p-2.5 text-sm text-[#1F3D2B] focus:outline-none focus:border-[#D35400]"
                />
              </div>
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditItem(null)}
                  className="flex-1 px-4 py-2.5 bg-gray-100 text-[#1F3D2B] font-bold rounded-lg hover:bg-gray-200 transition text-sm"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 px-4 py-2.5 bg-[#D35400] text-white font-bold rounded-lg shadow hover:bg-[#b04600] disabled:opacity-50 transition text-sm"
                >
                  {saving ? "Menyimpan..." : "Simpan Perubahan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Void Transaction Confirmation Modal ─── */}
      {voidTarget && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6 border-t-4 border-red-500">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-10 h-10 bg-red-100 rounded-full flex items-center justify-center shrink-0">
                <svg className="w-5 h-5 text-red-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-black text-red-700">Konfirmasi Void Transaksi</h3>
                <p className="text-xs text-[#1F3D2B]/60 mt-0.5">Tindakan ini tidak dapat dibatalkan</p>
              </div>
            </div>

            <div className="bg-red-50 border border-red-200 rounded-xl p-4 mb-5 space-y-2">
              <p className="text-xs font-bold text-[#1F3D2B]/60 uppercase tracking-wide">Detail Transaksi yang Akan Di-Void:</p>
              <div className="space-y-1">
                <div className="flex justify-between text-sm">
                  <span className="text-[#1F3D2B]/60">ID Transaksi:</span>
                  <span className="font-mono text-xs text-[#1F3D2B] font-bold break-all text-right">{voidTarget.id}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-[#1F3D2B]/60">Total:</span>
                  <span className="font-black text-red-700">{formatCurrency(voidTarget.totalAmount || 0)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-[#1F3D2B]/60">Metode:</span>
                  <span className="font-bold">{voidTarget.payment_method ?? "-"}</span>
                </div>
                {(voidTarget.kasir_name || voidTarget.cashierName) && (
                  <div className="flex justify-between text-sm">
                    <span className="text-[#1F3D2B]/60">Kasir:</span>
                    <span className="font-bold">{voidTarget.kasir_name || voidTarget.cashierName}</span>
                  </div>
                )}
                <div className="pt-1 text-xs text-[#1F3D2B]/60">
                  Item: {voidTarget.items?.map((i) => `${i.name} ×${i.qty}`).join(", ") ?? "-"}
                </div>
              </div>
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setVoidTarget(null)}
                disabled={voiding}
                className="flex-1 px-4 py-3 bg-gray-100 text-[#1F3D2B] font-bold rounded-xl hover:bg-gray-200 transition text-sm disabled:opacity-50"
              >
                Batalkan
              </button>
              <button
                type="button"
                onClick={handleVoidTransaction}
                disabled={voiding}
                className="flex-1 px-4 py-3 bg-red-600 text-white font-black rounded-xl hover:bg-red-700 shadow-lg transition text-sm disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {voiding ? (
                  <>
                    <span className="w-4 h-4 border-2 border-white/50 border-t-white rounded-full animate-spin"></span>
                    Menghapus...
                  </>
                ) : (
                  "🗑️ Ya, Void Transaksi"
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
