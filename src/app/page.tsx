"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  collection,
  addDoc,
  serverTimestamp,
  onSnapshot,
  query,
  orderBy,
  where,
  Timestamp,
  doc,
  getDoc,
} from "firebase/firestore";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { db, auth } from "@/lib/firebase";
import { useAuthRole } from "@/lib/useAuthRole";
import { ThermalReceipt } from "@/components/ThermalReceipt";
import {
  PRINT_MODE_STORAGE_KEY,
  formatReceiptId,
  formatWibDateTime,
  printViaRawBT,
  type PrintMode,
  type ReceiptData,
} from "@/lib/receiptPrinter";

// ═══════════════════════════════════════════════════════════════
//  Types
// ═══════════════════════════════════════════════════════════════
interface MenuItemDoc {
  id: string;
  nama_item: string;
  kategori: string;
  harga: number;
  is_available: boolean;
}

interface CartLine {
  menuId: string;
  nama_item: string;
  harga: number;
  qty: number;
  catatan: string;
}

type FirestoreDateValue =
  | Timestamp
  | { toDate?: () => Date }
  | Date
  | string
  | number
  | null
  | undefined;

interface TransactionDoc {
  id: string;
  items: Array<{ name: string; qty: number; price: number; catatan?: string }>;
  total_amount: number;
  totalAmount?: number;
  totalItems: number;
  created_at?: FirestoreDateValue;
  createdAt?: FirestoreDateValue;
  kasir_uid: string;
  kasir_name: string;
  order_type: "Dine-In" | "Takeaway";
  customer_note: string;
  payment_method: "CASH" | "QRIS";
  edc_ref: string;
  cash_received?: number | null;
  change_amount?: number | null;
}

type PaymentMethod = "CASH" | "QRIS";
type OrderType = "Dine-In" | "Takeaway";
type PageTab = "kasir" | "riwayat";

const PRINT_MODE_OPTIONS: ReadonlyArray<{
  mode: PrintMode;
  label: string;
  shortLabel: string;
}> = [
  { mode: "browser", label: "🖨️ Browser", shortLabel: "Browser" },
  { mode: "rawbt", label: "📶 RawBT HP", shortLabel: "RawBT HP" },
];

function getCategoryPriority(kategori: string): number {
  const k = kategori.toLowerCase();
  if (k.includes("paket")) return 0;
  if (k.includes("lauk") || k.includes("ikan")) return 1;
  if (
    k.includes("add-on") ||
    k.includes("addon") ||
    k.includes("add on") ||
    k.includes("lalapan")
  )
    return 2;
  if (k.includes("nasi") || k.includes("sayur")) return 3;
  if (k.includes("minum")) return 4;
  return 5;
}

interface CategoryTheme {
  borderLeft: string;
  sectionText: string;
  sectionBadge: string;
  dot: string;
}

function getCategoryTheme(kategori: string): CategoryTheme {
  const k = kategori.toLowerCase();
  if (k.includes("paket")) {
    return {
      borderLeft: "border-l-amber-500",
      sectionText: "text-amber-950",
      sectionBadge: "bg-amber-100 text-amber-800 border-amber-200",
      dot: "bg-amber-500",
    };
  }
  if (k.includes("lauk") || k.includes("ikan")) {
    return {
      borderLeft: "border-l-orange-500",
      sectionText: "text-orange-950",
      sectionBadge: "bg-orange-100 text-orange-800 border-orange-200",
      dot: "bg-orange-500",
    };
  }
  if (
    k.includes("add-on") ||
    k.includes("addon") ||
    k.includes("add on") ||
    k.includes("lalapan")
  ) {
    return {
      borderLeft: "border-l-emerald-500",
      sectionText: "text-emerald-950",
      sectionBadge: "bg-emerald-100 text-emerald-800 border-emerald-200",
      dot: "bg-emerald-500",
    };
  }
  if (k.includes("nasi") || k.includes("sayur")) {
    return {
      borderLeft: "border-l-teal-500",
      sectionText: "text-teal-950",
      sectionBadge: "bg-teal-100 text-teal-800 border-teal-200",
      dot: "bg-teal-500",
    };
  }
  if (k.includes("minum")) {
    return {
      borderLeft: "border-l-sky-500",
      sectionText: "text-sky-950",
      sectionBadge: "bg-sky-100 text-sky-800 border-sky-200",
      dot: "bg-sky-500",
    };
  }
  return {
    borderLeft: "border-l-slate-400",
    sectionText: "text-slate-800",
    sectionBadge: "bg-slate-200/80 text-slate-700 border-slate-300",
    dot: "bg-slate-400",
  };
}

function formatRupiah(value: number) {
  return `Rp${value.toLocaleString("id-ID")}`;
}

// ═══════════════════════════════════════════════════════════════
//  Component
// ═══════════════════════════════════════════════════════════════
export default function Home() {
  const router = useRouter();
  const { user, role, loading } = useAuthRole();
  const justLoggedIn = useRef(false);

  // Login form
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  // Page tab
  const [pageTab, setPageTab] = useState<PageTab>("kasir");

  // Menu data from Firestore
  const [menuItems, setMenuItems] = useState<MenuItemDoc[]>([]);
  const [menuLoading, setMenuLoading] = useState(true);

  // Menu filters
  const [searchQuery, setSearchQuery] = useState("");
  const [activeKategori, setActiveKategori] = useState("Semua");
  const menuScrollRef = useRef<HTMLDivElement>(null);

  // Cart
  const [cart, setCart] = useState<CartLine[]>([]);
  const [orderType, setOrderType] = useState<OrderType>("Dine-In");
  const [customerNote, setCustomerNote] = useState("");

  // Payment
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("CASH");
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [cashReceived, setCashReceived] = useState("");
  const [edcRef, setEdcRef] = useState("");
  const [edcConfirmed, setEdcConfirmed] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [paidMessage, setPaidMessage] = useState("");

  // Thermal Receipt & Hybrid Print Mode (hydration-safe default)
  const [printMode, setPrintMode] = useState<PrintMode>("browser");
  const [activeReceipt, setActiveReceipt] = useState<ReceiptData | null>(null);
  const [isReprintModal, setIsReprintModal] = useState(false);

  // Kasir name from Firestore users doc
  const [kasirName, setKasirName] = useState("");

  // Today's transactions
  const [todayTransactions, setTodayTransactions] = useState<TransactionDoc[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);

  // ── Redirect owner ke /dashboard setelah login ──
  useEffect(() => {
    if (!loading && user && role === "owner" && justLoggedIn.current) {
      justLoggedIn.current = false;
      router.replace("/dashboard");
    }
  }, [loading, user, role, router]);

  // ── Hydration-safe printer mode detection (localStorage / Android User-Agent) ──
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(PRINT_MODE_STORAGE_KEY);
        if (saved === "browser" || saved === "rawbt") {
          setPrintMode(saved);
          return;
        }
        const isAndroid = /android/i.test(navigator.userAgent || "");
        const fallbackMode: PrintMode = isAndroid ? "rawbt" : "browser";
        setPrintMode(fallbackMode);
        window.localStorage.setItem(PRINT_MODE_STORAGE_KEY, fallbackMode);
      } catch {
        // Ignore storage access errors
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // ── Fetch kasir name ──
  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const userDoc = await getDoc(doc(db, "users", user.uid));
        if (userDoc.exists()) {
          setKasirName(userDoc.data().name || user.email || "Kasir");
        } else {
          setKasirName(user.email || "Kasir");
        }
      } catch {
        setKasirName(user.email || "Kasir");
      }
    })();
  }, [user]);

  // ── Listener: menus collection (real-time) ──
  useEffect(() => {
    if (!user || !role) return;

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
        items.sort((a, b) => {
          const ca = getCategoryPriority(a.kategori);
          const cb = getCategoryPriority(b.kategori);
          if (ca !== cb) return ca - cb;
          const catCmp = a.kategori.localeCompare(b.kategori, "id");
          if (catCmp !== 0) return catCmp;
          return a.nama_item.localeCompare(b.nama_item, "id");
        });
        setMenuItems(items);
        setMenuLoading(false);
      },
      (error) => {
        console.error("Gagal memuat menu:", error);
        setMenuLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user, role]);

  // ── Listener: today's transactions (real-time) ──
  useEffect(() => {
    if (!user || !role) return;

    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayTimestamp = Timestamp.fromDate(todayStart);

    const q = query(
      collection(db, "transactions"),
      where("created_at", ">=", todayTimestamp),
      orderBy("created_at", "desc")
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const data: TransactionDoc[] = [];
        snapshot.forEach((docSnap) => {
          data.push({ id: docSnap.id, ...docSnap.data() } as TransactionDoc);
        });
        setTodayTransactions(data);
        setHistoryLoading(false);
      },
      (error) => {
        console.error("Gagal memuat riwayat hari ini:", error);
        setHistoryLoading(false);
      }
    );

    return () => unsubscribe();
  }, [user, role]);

  // ── Dynamic category tabs from Firestore menu data ──
  const kategoriTabs = useMemo(() => {
    const unique = Array.from(
      new Set(menuItems.map((m) => m.kategori.trim() || "Lainnya"))
    );
    unique.sort((a, b) => {
      const pa = getCategoryPriority(a);
      const pb = getCategoryPriority(b);
      if (pa !== pb) return pa - pb;
      return a.localeCompare(b, "id");
    });
    return ["Semua", ...unique];
  }, [menuItems]);

  // ── Filtered menu items ──
  const filteredMenu = useMemo(() => {
    let items = menuItems;
    if (activeKategori !== "Semua") {
      items = items.filter(
        (m) => (m.kategori.trim() || "Lainnya") === activeKategori
      );
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      items = items.filter((m) => m.nama_item.toLowerCase().includes(q));
    }
    return items;
  }, [menuItems, activeKategori, searchQuery]);

  // ── Grouped menu by category (used when filter === "Semua") ──
  const groupedMenu = useMemo(() => {
    const map = new Map<string, MenuItemDoc[]>();
    filteredMenu.forEach((item) => {
      const cat = item.kategori.trim() || "Lainnya";
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(item);
    });
    return Array.from(map.entries()).sort(([a], [b]) => {
      const pa = getCategoryPriority(a);
      const pb = getCategoryPriority(b);
      if (pa !== pb) return pa - pb;
      return a.localeCompare(b, "id");
    });
  }, [filteredMenu]);

  // ── Quick lookup: qty in cart by menuId ──
  const cartQtyMap = useMemo(() => {
    const map: Record<string, number> = {};
    cart.forEach((l) => {
      map[l.menuId] = l.qty;
    });
    return map;
  }, [cart]);

  // ── Cart helpers ──
  const totalQty = cart.reduce((sum, l) => sum + l.qty, 0);
  const totalPrice = cart.reduce((sum, l) => sum + l.harga * l.qty, 0);

  function addItem(item: MenuItemDoc) {
    if (!item.is_available) return;
    setPaidMessage("");
    setCart((current) => {
      const existing = current.find((l) => l.menuId === item.id);
      if (existing) {
        return current.map((l) =>
          l.menuId === item.id ? { ...l, qty: l.qty + 1 } : l
        );
      }
      return [
        ...current,
        {
          menuId: item.id,
          nama_item: item.nama_item,
          harga: item.harga,
          qty: 1,
          catatan: "",
        },
      ];
    });
  }

  function changeQty(menuId: string, delta: number) {
    setPaidMessage("");
    setCart((current) =>
      current
        .map((l) => (l.menuId === menuId ? { ...l, qty: l.qty + delta } : l))
        .filter((l) => l.qty > 0)
    );
  }

  function removeItem(menuId: string) {
    setPaidMessage("");
    setCart((current) => current.filter((l) => l.menuId !== menuId));
  }

  function updateCatatan(menuId: string, catatan: string) {
    setCart((current) =>
      current.map((l) => (l.menuId === menuId ? { ...l, catatan } : l))
    );
  }

  function clearCart() {
    setCart([]);
    setPaidMessage("");
    setCustomerNote("");
  }

  // ── Receipt & Print helpers ──
  function handleChangePrintMode(mode: PrintMode) {
    setPrintMode(mode);
    try {
      window.localStorage.setItem(PRINT_MODE_STORAGE_KEY, mode);
    } catch {
      // Ignore storage write errors
    }
  }

  function handlePrintReceipt(receipt: ReceiptData) {
    if (printMode === "rawbt") {
      printViaRawBT(receipt);
    } else {
      window.print();
    }
  }

  function transactionToReceipt(trx: TransactionDoc): ReceiptData {
    const rawItems = Array.isArray(trx.items) ? trx.items : [];
    const mappedItems = rawItems.map((item) => {
      const qty = Number(item.qty) || 0;
      const price = Number(item.price) || 0;
      return {
        name: item.name || "",
        qty,
        price,
        subtotal: qty * price,
        catatan: item.catatan || undefined,
      };
    });
    const totalAmount = trx.total_amount || trx.totalAmount || 0;
    const paymentMethod = trx.payment_method || "CASH";

    return {
      id: formatReceiptId(trx.id),
      createdAt: formatWibDateTime(trx.created_at ?? trx.createdAt),
      kasirName: trx.kasir_name || "Kasir",
      orderType: trx.order_type || "Dine-In",
      customerNote: trx.customer_note?.trim() || undefined,
      items: mappedItems,
      totalAmount,
      paymentMethod,
      cashReceived:
        paymentMethod === "CASH" && typeof trx.cash_received === "number"
          ? trx.cash_received
          : undefined,
      changeAmount:
        paymentMethod === "CASH" && typeof trx.change_amount === "number"
          ? trx.change_amount
          : undefined,
      edcRef:
        paymentMethod === "QRIS" && trx.edc_ref?.trim()
          ? trx.edc_ref.trim()
          : undefined,
    };
  }

  function handleCloseReceiptModal() {
    setShowPaymentModal(false);
    setActiveReceipt(null);
    setIsReprintModal(false);
  }

  // ── Open payment modal ──
  function openPayment() {
    if (totalPrice === 0) return;
    setActiveReceipt(null);
    setIsReprintModal(false);
    setCashReceived(String(totalPrice)); // default: Uang Pas
    setEdcRef("");
    setEdcConfirmed(false);
    setShowPaymentModal(true);
  }

  // ── Process payment ──
  async function handleConfirmPayment() {
    if (totalPrice === 0) return;
    setProcessing(true);

    try {
      const snapTotalPrice = totalPrice;
      const snapTotalQty = totalQty;
      const snapOrderType = orderType;
      const snapCustomerNote = customerNote.trim();
      const snapPaymentMethod = paymentMethod;
      const snapCashReceived = cashReceivedNum;
      const snapChangeAmount = kembalian;
      const snapEdcRef = edcRef.trim();
      const snapKasirName = kasirName || user?.email || "Kasir";

      // Build items array for Firestore (backward‑compatible field names)
      const itemsPayload = cart.map((l) => ({
        name: l.nama_item,
        qty: l.qty,
        price: l.harga,
        catatan: l.catatan || "",
      }));

      const docRef = await addDoc(collection(db, "transactions"), {
        items: itemsPayload,
        total_amount: snapTotalPrice,
        totalAmount: snapTotalPrice, // backward compat for dashboard
        totalItems: snapTotalQty,
        created_at: serverTimestamp(),
        createdAt: serverTimestamp(), // backward compat for dashboard
        kasir_uid: user?.uid || "",
        kasir_name: snapKasirName,
        order_type: snapOrderType,
        customer_note: snapCustomerNote,
        payment_method: snapPaymentMethod,
        edc_ref: snapPaymentMethod === "QRIS" ? snapEdcRef : "",
        cash_received: snapPaymentMethod === "CASH" ? snapCashReceived : null,
        change_amount: snapPaymentMethod === "CASH" ? snapChangeAmount : null,
      });

      const receiptData: ReceiptData = {
        id: formatReceiptId(docRef.id),
        createdAt: formatWibDateTime(new Date()),
        kasirName: snapKasirName,
        orderType: snapOrderType,
        customerNote: snapCustomerNote || undefined,
        items: cart.map((l) => ({
          name: l.nama_item,
          qty: l.qty,
          price: l.harga,
          subtotal: l.harga * l.qty,
          catatan: l.catatan || undefined,
        })),
        totalAmount: snapTotalPrice,
        paymentMethod: snapPaymentMethod,
        cashReceived:
          snapPaymentMethod === "CASH" ? snapCashReceived : undefined,
        changeAmount:
          snapPaymentMethod === "CASH" ? snapChangeAmount : undefined,
        edcRef:
          snapPaymentMethod === "QRIS" && snapEdcRef ? snapEdcRef : undefined,
      };

      const msg =
        snapPaymentMethod === "CASH"
          ? `✅ Pembayaran TUNAI ${formatRupiah(snapTotalPrice)} berhasil dicatat!`
          : `✅ Pembayaran QRIS ${formatRupiah(snapTotalPrice)} berhasil dicatat!`;

      setCart([]);
      setCustomerNote("");
      setPaidMessage(msg);
      setActiveReceipt(receiptData);
      setIsReprintModal(false);
      setShowPaymentModal(true);
    } catch (error) {
      console.error("Error saving transaction:", error);
      alert("Gagal mencatat transaksi. Cek koneksi internet!");
    } finally {
      setProcessing(false);
    }
  }

  // ── Cash calculation ──
  const cashReceivedNum = parseInt(cashReceived.replace(/\D/g, "")) || 0;
  const kembalian = cashReceivedNum - totalPrice;
  const isCashSufficient = cashReceivedNum >= totalPrice;

  // ── Login handler ──
  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoginError("");
    setLoggingIn(true);
    justLoggedIn.current = true;
    try {
      await signInWithEmailAndPassword(auth, loginEmail, loginPassword);
    } catch (err: unknown) {
      justLoggedIn.current = false;
      const msg = err instanceof Error ? err.message : "Login gagal.";
      setLoginError(msg);
    } finally {
      setLoggingIn(false);
    }
  }

  async function handleLogout() {
    setShowPaymentModal(false);
    setActiveReceipt(null);
    setIsReprintModal(false);
    setCart([]);
    await signOut(auth);
  }

  // ── Role flag & Today's stats (Total Omzet strictly for verified owner) ──
  const isOwner = !loading && role === "owner";
  const todayTotalOmzet = isOwner
    ? todayTransactions.reduce(
        (sum, t) => sum + (t.total_amount || t.totalAmount || 0),
        0
      )
    : 0;

  // ═══════════════════════════════════════════════════════════════
  //  RENDER: Loading
  // ═══════════════════════════════════════════════════════════════
  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#E8DCC4] text-[#1F3D2B]">
        <p className="text-lg font-semibold animate-pulse">Memuat...</p>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  //  RENDER: Login
  // ═══════════════════════════════════════════════════════════════
  if (!user) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#E8DCC4] text-[#1F3D2B] px-4">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-sm rounded-2xl bg-white p-8 shadow-xl"
        >
          <div className="mb-6 text-center">
            <p className="text-[11px] font-medium tracking-[0.22em] uppercase text-[#1F3D2B]/60">
              POS UMKM
            </p>
            <h1 className="text-2xl font-bold tracking-tight">Ayam Cajo</h1>
          </div>

          {loginError && (
            <p className="mb-4 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-600">
              {loginError}
            </p>
          )}

          <label className="block mb-1 text-sm font-semibold">Email</label>
          <input
            type="email"
            value={loginEmail}
            onChange={(e) => setLoginEmail(e.target.value)}
            required
            className="mb-4 w-full rounded-lg border border-[#1F3D2B]/20 bg-[#E8DCC4]/20 px-4 py-3 text-sm focus:border-[#D35400] focus:outline-none"
            placeholder="email@contoh.com"
          />

          <label className="block mb-1 text-sm font-semibold">Password</label>
          <input
            type="password"
            value={loginPassword}
            onChange={(e) => setLoginPassword(e.target.value)}
            required
            className="mb-6 w-full rounded-lg border border-[#1F3D2B]/20 bg-[#E8DCC4]/20 px-4 py-3 text-sm focus:border-[#D35400] focus:outline-none"
            placeholder="••••••••"
          />

          <button
            type="submit"
            disabled={loggingIn}
            className="h-12 w-full rounded-xl bg-[#D35400] text-base font-bold tracking-wide text-white uppercase shadow-lg transition hover:bg-[#b04600] disabled:opacity-50"
          >
            {loggingIn ? "Masuk..." : "Masuk"}
          </button>
        </form>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  //  RENDER: No role
  // ═══════════════════════════════════════════════════════════════
  if (!role) {
    return (
      <div className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-[#E8DCC4] text-[#1F3D2B] px-4 text-center">
        <p className="text-lg font-semibold">Akun belum memiliki role.</p>
        <p className="text-sm text-[#1F3D2B]/60">
          Hubungi owner untuk menambahkan role (owner/kasir) pada akun Anda.
        </p>
        <button
          onClick={handleLogout}
          className="mt-2 rounded-lg bg-[#1F3D2B] px-5 py-2 text-sm font-semibold text-white hover:bg-[#152c1e] transition"
        >
          Logout
        </button>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  //  RENDER: Main App
  // ═══════════════════════════════════════════════════════════════
  return (
    <>
      <div className="flex min-h-dvh flex-col bg-[#E8DCC4] text-[#1F3D2B] lg:h-dvh print:hidden">
      {/* ─── Header ─── */}
      <header className="shrink-0 px-4 pt-4 sm:px-6 sm:pt-6">
        <div className="flex items-center justify-between rounded-2xl bg-[#1F3D2B] px-5 py-4 text-[#E8DCC4] shadow-md">
          <div>
            <p className="text-[11px] font-medium tracking-[0.22em] uppercase">
              POS UMKM
            </p>
            <p className="text-xl font-semibold tracking-tight">Ayam Cajo</p>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            {isOwner && (
              <a
                href="/dashboard"
                className="rounded-full bg-[#D35400] px-4 py-1.5 text-sm font-semibold text-white hover:bg-[#b04600] transition"
              >
                Dashboard
              </a>
            )}
            <p className="rounded-full bg-white/10 px-3 py-1 text-sm font-medium hidden sm:block">
              {kasirName}
            </p>
            <p className="rounded-full bg-white/10 px-3 py-1 text-sm font-medium">
              {role === "owner" ? "Owner" : "Kasir"}
            </p>
            <button
              onClick={handleLogout}
              className="rounded-full bg-white/10 px-3 py-1 text-sm font-medium hover:bg-white/20 transition"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      {/* ─── Page Tabs: Kasir / Riwayat & Mode Printer (semua role) ─── */}
      <div className="shrink-0 px-4 pt-4 sm:px-6 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            onClick={() => setPageTab("kasir")}
            className={`px-5 py-2.5 rounded-xl text-sm font-bold uppercase tracking-wide transition ${
              pageTab === "kasir"
                ? "bg-[#1F3D2B] text-white shadow-lg"
                : "bg-white text-[#1F3D2B] hover:bg-[#1F3D2B]/10 border border-[#1F3D2B]/20"
            }`}
          >
            🛒 Kasir
          </button>
          <button
            onClick={() => setPageTab("riwayat")}
            className={`px-5 py-2.5 rounded-xl text-sm font-bold uppercase tracking-wide transition flex items-center gap-2 ${
              pageTab === "riwayat"
                ? "bg-[#1F3D2B] text-white shadow-lg"
                : "bg-white text-[#1F3D2B] hover:bg-[#1F3D2B]/10 border border-[#1F3D2B]/20"
            }`}
          >
            📋 Riwayat Hari Ini
            {todayTransactions.length > 0 && (
              <span className="bg-[#D35400] text-white text-[10px] px-2 py-0.5 rounded-full font-bold">
                {todayTransactions.length}
              </span>
            )}
          </button>
        </div>

        {/* Toggle Mode Printer untuk kasir & owner */}
        <div className="flex items-center gap-1 rounded-xl bg-white/90 border border-[#1F3D2B]/15 p-1 shadow-sm">
          <span className="px-2 text-[10px] font-bold uppercase tracking-wider text-[#1F3D2B]/60 hidden sm:inline">
            Printer:
          </span>
          {PRINT_MODE_OPTIONS.map((opt) => (
            <button
              key={opt.mode}
              type="button"
              onClick={() => handleChangePrintMode(opt.mode)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition whitespace-nowrap ${
                printMode === opt.mode
                  ? "bg-[#1F3D2B] text-white shadow"
                  : "text-[#1F3D2B]/70 hover:text-[#1F3D2B]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════
          TAB: KASIR
      ═══════════════════════════════════════════════════════ */}
      {pageTab === "kasir" && (
        <div className="grid flex-1 grid-cols-1 gap-4 px-4 py-4 sm:px-6 lg:min-h-0 lg:grid-cols-[minmax(0,7fr)_minmax(340px,3fr)]">
          {/* ─── Panel Kiri: Menu ─── */}
          <section className="flex flex-col lg:min-h-0">
            {/* Search */}
            <div className="mb-2 shrink-0">
              <div className="relative">
                <svg
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-[#1F3D2B]/40"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                  />
                </svg>
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari menu..."
                  className="w-full rounded-xl bg-white border border-[#1F3D2B]/10 pl-10 pr-9 py-2.5 text-sm focus:border-[#D35400] focus:outline-none shadow-sm"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#1F3D2B]/40 hover:text-[#1F3D2B] text-lg"
                  >
                    ×
                  </button>
                )}
              </div>
            </div>

            {/* Kategori Tabs (Sticky) */}
            <div className="sticky top-0 z-20 -mx-1 mb-2 shrink-0 bg-[#E8DCC4]/95 px-1 py-1.5 backdrop-blur-sm">
              <div className="flex gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                {kategoriTabs.map((kat) => {
                  const isActive = activeKategori === kat;
                  const theme = kat !== "Semua" ? getCategoryTheme(kat) : null;
                  return (
                    <button
                      key={kat}
                      type="button"
                      onClick={() => {
                        setActiveKategori(kat);
                        menuScrollRef.current?.scrollTo({
                          top: 0,
                          behavior: "smooth",
                        });
                      }}
                      className={`shrink-0 flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold uppercase tracking-wide transition whitespace-nowrap touch-manipulation active:scale-95 ${
                        isActive
                          ? "bg-[#1F3D2B] text-white shadow-md"
                          : "bg-white text-[#1F3D2B]/80 hover:bg-white/80 border border-[#1F3D2B]/15"
                      }`}
                    >
                      {theme && (
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            isActive ? "ring-2 ring-white/70" : ""
                          } ${theme.dot}`}
                        />
                      )}
                      <span>{kat}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Menu Grid */}
            <div
              ref={menuScrollRef}
              className="flex-1 px-0.5 pt-0.5 pb-2 lg:min-h-0 lg:overflow-y-auto lg:pr-1.5"
            >
              {menuLoading ? (
                <p className="text-sm text-[#1F3D2B]/60 animate-pulse py-10 text-center">
                  Memuat menu...
                </p>
              ) : filteredMenu.length === 0 ? (
                <p className="text-sm text-[#1F3D2B]/60 py-10 text-center">
                  Menu tidak ditemukan.
                </p>
              ) : (
                (() => {
                  const renderCard = (item: MenuItemDoc) => {
                    const qty = cartQtyMap[item.id] ?? 0;
                    const isInCart = qty > 0 && item.is_available;
                    const theme = getCategoryTheme(item.kategori);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={!item.is_available}
                        onClick={() => addItem(item)}
                        className={`relative flex min-h-[76px] flex-col justify-between rounded-xl border border-l-4 px-3 py-2.5 text-left transition duration-100 select-none touch-manipulation ${
                          !item.is_available
                            ? "border-gray-200 border-l-gray-300 bg-gray-100/90 opacity-55 cursor-not-allowed"
                            : isInCart
                            ? `${theme.borderLeft} border-[#D35400]/50 bg-[#FFF4EB] ring-2 ring-[#D35400]/85 shadow-md active:scale-[0.98] cursor-pointer`
                            : `${theme.borderLeft} border-[#1F3D2B]/10 bg-white shadow-sm hover:border-[#1F3D2B]/25 hover:shadow-md active:scale-[0.98] cursor-pointer`
                        }`}
                      >
                        <span
                          className={`text-[13px] sm:text-sm font-bold leading-snug line-clamp-2 ${
                            !item.is_available
                              ? "pr-12 text-[#1F3D2B]/50 line-through"
                              : isInCart
                              ? "pr-7 text-[#1F3D2B]"
                              : "text-[#1F3D2B]"
                          }`}
                        >
                          {item.nama_item}
                        </span>

                        <span
                          className={`mt-1.5 text-sm font-extrabold tracking-tight ${
                            !item.is_available
                              ? "text-gray-400"
                              : "text-[#D35400]"
                          }`}
                        >
                          {formatRupiah(item.harga)}
                        </span>

                        {/* Badge: Habis */}
                        {!item.is_available && (
                          <span className="absolute top-2 right-2 rounded bg-red-600 px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white uppercase shadow-sm">
                            HABIS
                          </span>
                        )}

                        {/* Badge: qty in cart */}
                        {isInCart && (
                          <span className="absolute top-1.5 right-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-[#D35400] px-1.5 text-xs font-extrabold text-white shadow ring-2 ring-white">
                            {qty}
                          </span>
                        )}
                      </button>
                    );
                  };

                  if (activeKategori === "Semua") {
                    return (
                      <div className="space-y-4">
                        {groupedMenu.map(([kategori, items]) => {
                          const theme = getCategoryTheme(kategori);
                          return (
                            <div key={kategori}>
                              {/* Compact Section Header */}
                              <div className="mb-2 flex items-center gap-2">
                                <span
                                  className={`h-2.5 w-2.5 shrink-0 rounded-full ${theme.dot}`}
                                />
                                <h3
                                  className={`text-xs font-extrabold uppercase tracking-wider ${theme.sectionText}`}
                                >
                                  {kategori}
                                </h3>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-bold leading-none ${theme.sectionBadge}`}
                                >
                                  {items.length}
                                </span>
                                <div className="h-px flex-1 bg-[#1F3D2B]/10" />
                              </div>

                              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 content-start gap-2.5">
                                {items.map(renderCard)}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  }

                  return (
                    <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 content-start gap-2.5">
                      {filteredMenu.map(renderCard)}
                    </div>
                  );
                })()
              )}
            </div>
          </section>

          {/* ─── Panel Kanan: Cart (Sticky) ─── */}
          <aside className="flex flex-col rounded-3xl bg-white p-5 shadow-xl lg:min-h-0 lg:sticky lg:top-4 lg:self-start lg:max-h-[calc(100dvh-120px)]">
            {/* Header */}
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-lg font-bold">Keranjang</h2>
              <span className="rounded-full bg-[#E8DCC4] px-3 py-1 text-xs font-bold">
                {totalQty} item
              </span>
            </div>

            {/* Order Type Toggle */}
            <div className="flex gap-1.5 mb-3">
              {(["Dine-In", "Takeaway"] as OrderType[]).map((type) => (
                <button
                  key={type}
                  onClick={() => setOrderType(type)}
                  className={`flex-1 py-2 rounded-lg text-xs font-bold uppercase tracking-wide transition ${
                    orderType === type
                      ? "bg-[#1F3D2B] text-white shadow"
                      : "bg-[#E8DCC4]/50 text-[#1F3D2B]/70 hover:bg-[#E8DCC4]"
                  }`}
                >
                  {type === "Dine-In" ? "🍽️ Makan Disini" : "🛍️ Bawa Pulang"}
                </button>
              ))}
            </div>

            {/* Customer Note / Table */}
            <input
              type="text"
              value={customerNote}
              onChange={(e) => setCustomerNote(e.target.value)}
              placeholder={
                orderType === "Dine-In"
                  ? "Nama / No. Meja (opsional)"
                  : "Nama pelanggan (opsional)"
              }
              className="w-full rounded-lg border border-[#1F3D2B]/10 bg-[#E8DCC4]/20 px-3 py-2 text-sm focus:border-[#D35400] focus:outline-none mb-3"
            />

            {/* Cart Items */}
            <div className="flex-1 overflow-y-auto min-h-24 lg:min-h-0">
              {cart.length === 0 ? (
                <p className="px-2 py-8 text-center text-sm leading-6 text-[#1F3D2B]/50">
                  {paidMessage || "Pilih menu untuk mulai."}
                </p>
              ) : (
                <ul className="divide-y divide-[#1F3D2B]/5">
                  {cart.map((line) => (
                    <li key={line.menuId} className="py-3">
                      <div className="flex items-start gap-2">
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-bold truncate">{line.nama_item}</p>
                          <p className="text-xs font-semibold text-[#D35400]">
                            {formatRupiah(line.harga * line.qty)}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => changeQty(line.menuId, -1)}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#E8DCC4] text-base font-bold active:scale-90 transition"
                          >
                            −
                          </button>
                          <span className="w-6 text-center text-sm font-bold">
                            {line.qty}
                          </span>
                          <button
                            type="button"
                            onClick={() => changeQty(line.menuId, 1)}
                            className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1F3D2B] text-base font-bold text-[#E8DCC4] active:scale-90 transition"
                          >
                            +
                          </button>
                          <button
                            type="button"
                            onClick={() => removeItem(line.menuId)}
                            className="flex h-9 w-9 items-center justify-center rounded-full text-red-400 hover:bg-red-50 hover:text-red-600 transition ml-0.5"
                            title="Hapus item"
                          >
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      </div>
                      {/* Catatan per item */}
                      <input
                        type="text"
                        value={line.catatan}
                        onChange={(e) =>
                          updateCatatan(line.menuId, e.target.value)
                        }
                        placeholder="Catatan (misal: pedas, ga pake…)"
                        className="mt-1.5 w-full rounded-md border border-[#1F3D2B]/5 bg-[#E8DCC4]/10 px-2 py-1 text-[11px] text-[#1F3D2B]/70 focus:border-[#D35400] focus:outline-none"
                      />
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Footer: Totals & Pay */}
            <div className="mt-3 border-t border-[#1F3D2B]/10 pt-4">
              <div className="mb-1 flex items-center justify-between text-sm text-[#1F3D2B]/70">
                <span>Jumlah item</span>
                <span className="font-semibold text-[#1F3D2B]">{totalQty}</span>
              </div>
              <div className="mb-4 flex items-end justify-between">
                <span className="font-medium">Total</span>
                <span className="text-2xl sm:text-3xl font-black tracking-tight text-[#D35400]">
                  {formatRupiah(totalPrice)}
                </span>
              </div>

              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="mb-2 w-full text-xs font-semibold text-[#1F3D2B]/50 hover:text-red-500 transition"
                >
                  Kosongkan keranjang
                </button>
              )}

              <button
                type="button"
                onClick={openPayment}
                disabled={totalPrice === 0}
                className="h-14 w-full rounded-xl bg-[#D35400] text-base font-bold tracking-wide text-white uppercase shadow-lg transition hover:bg-[#b04600] disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none active:scale-[0.98]"
              >
                💳 Bayar {totalPrice > 0 ? formatRupiah(totalPrice) : ""}
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════
          TAB: RIWAYAT HARI INI
      ═══════════════════════════════════════════════════════ */}
      {pageTab === "riwayat" && (
        <div className="flex-1 px-4 py-4 sm:px-6 max-w-5xl mx-auto w-full">
          {/* Summary */}
          <div
            className={`grid gap-3 mb-4 ${
              isOwner ? "grid-cols-2" : "grid-cols-1"
            }`}
          >
            <div className="bg-white rounded-2xl p-4 shadow-md border-l-4 border-[#1F3D2B]">
              <p className="text-[10px] font-bold text-[#1F3D2B]/60 uppercase tracking-widest mb-1">
                Transaksi Hari Ini
              </p>
              <p className="text-2xl font-black text-[#1F3D2B]">
                {todayTransactions.length} Struk
              </p>
            </div>
            {isOwner && (
              <div className="bg-white rounded-2xl p-4 shadow-md border-l-4 border-[#D35400]">
                <p className="text-[10px] font-bold text-[#1F3D2B]/60 uppercase tracking-widest mb-1">
                  Total Omzet Hari Ini
                </p>
                <p className="text-2xl font-black text-[#D35400]">
                  {formatRupiah(todayTotalOmzet)}
                </p>
              </div>
            )}
          </div>

          {/* Transaction List */}
          {historyLoading ? (
            <p className="text-sm text-[#1F3D2B]/60 animate-pulse bg-white rounded-xl p-4 shadow">
              Memuat riwayat...
            </p>
          ) : todayTransactions.length === 0 ? (
            <p className="text-sm text-[#1F3D2B]/60 bg-white rounded-xl p-6 shadow text-center">
              Belum ada transaksi hari ini.
            </p>
          ) : (
            <div className="space-y-3">
              {todayTransactions.map((trx) => {
                const time =
                  trx.created_at &&
                  typeof trx.created_at === "object" &&
                  "toDate" in trx.created_at &&
                  typeof trx.created_at.toDate === "function"
                    ? trx.created_at.toDate()
                    : trx.created_at instanceof Date
                    ? trx.created_at
                    : typeof trx.created_at === "string" ||
                      typeof trx.created_at === "number"
                    ? new Date(trx.created_at)
                    : null;
                const timeStr = time
                  ? time.toLocaleTimeString("id-ID", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "--:--";
                const amount = trx.total_amount || trx.totalAmount || 0;
                return (
                  <div
                    key={trx.id}
                    className="bg-white rounded-2xl shadow-md overflow-hidden border border-gray-100"
                  >
                    <div className="flex items-center justify-between px-4 py-3 bg-[#1F3D2B]/5 border-b border-gray-100">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#1F3D2B]">
                          {timeStr}
                        </span>
                        {trx.order_type && (
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-md ${
                              trx.order_type === "Dine-In"
                                ? "bg-blue-100 text-blue-700"
                                : "bg-amber-100 text-amber-700"
                            }`}
                          >
                            {trx.order_type}
                          </span>
                        )}
                        {trx.payment_method && (
                          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-md bg-green-100 text-green-700">
                            {trx.payment_method}
                          </span>
                        )}
                        {trx.customer_note && (
                          <span className="text-[10px] text-[#1F3D2B]/50">
                            • {trx.customer_note}
                          </span>
                        )}
                      </div>
                      <span className="text-base font-black text-[#D35400]">
                        {formatRupiah(amount)}
                      </span>
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        {trx.items?.map((item, idx) => (
                          <span
                            key={idx}
                            className="inline-block bg-[#E8DCC4]/40 px-2.5 py-1 rounded-md text-[11px] text-[#1F3D2B] font-semibold border border-[#E8DCC4]"
                          >
                            {item.name} ×{item.qty}
                            {item.catatan ? ` (${item.catatan})` : ""}
                          </span>
                        ))}
                      </div>
                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <p className="text-[10px] text-[#1F3D2B]/40">
                          {trx.kasir_name ? `Kasir: ${trx.kasir_name}` : ""}
                          {trx.edc_ref ? ` • Ref: ${trx.edc_ref}` : ""}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveReceipt(transactionToReceipt(trx));
                            setIsReprintModal(true);
                            setShowPaymentModal(true);
                          }}
                          className="shrink-0 rounded-lg border border-[#1F3D2B]/20 bg-[#E8DCC4]/40 px-2.5 py-1 text-[11px] font-bold text-[#1F3D2B] hover:bg-[#1F3D2B] hover:text-white transition active:scale-95"
                        >
                          🖨️ Cetak Ulang
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════
          MODAL: PEMBAYARAN / TRANSAKSI BERHASIL & STRUK
      ═══════════════════════════════════════════════════════ */}
      {showPaymentModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md max-h-[90dvh] overflow-y-auto">
            {activeReceipt ? (
              <>
                {/* Success / Reprint Header */}
                <div className="sticky top-0 bg-[#1F3D2B] text-white px-5 py-4 rounded-t-2xl z-10">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold">
                      {isReprintModal
                        ? "🖨️ Cetak Ulang Struk"
                        : "✅ Transaksi Berhasil"}
                    </h3>
                    <button
                      type="button"
                      onClick={handleCloseReceiptModal}
                      className="text-white/60 hover:text-white text-2xl leading-none"
                    >
                      ×
                    </button>
                  </div>
                  <p className="text-[#E8DCC4]/80 text-xs mt-0.5">
                    No. Struk #{activeReceipt.id} • {activeReceipt.orderType}
                    {activeReceipt.customerNote
                      ? ` • ${activeReceipt.customerNote}`
                      : ""}
                  </p>
                </div>

                <div className="p-5 space-y-4">
                  {/* Status / Kembalian Banner */}
                  {activeReceipt.paymentMethod === "CASH" &&
                  typeof activeReceipt.changeAmount === "number" ? (
                    <div className="rounded-xl bg-green-50 border border-green-200 p-4 text-center">
                      <p className="text-xs font-bold text-green-800 uppercase tracking-widest mb-1">
                        Kembalian (Tunai)
                      </p>
                      <p className="text-4xl font-black text-green-600 tracking-tight">
                        {formatRupiah(activeReceipt.changeAmount)}
                      </p>
                      <p className="text-xs text-[#1F3D2B]/60 mt-1.5">
                        Total {formatRupiah(activeReceipt.totalAmount)}
                        {typeof activeReceipt.cashReceived === "number"
                          ? ` • Diterima ${formatRupiah(
                              activeReceipt.cashReceived
                            )}`
                          : ""}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-xl bg-green-50 border border-green-200 p-4 text-center">
                      <p className="text-xs font-bold text-green-800 uppercase tracking-widest mb-1">
                        Lunas • {activeReceipt.paymentMethod}
                      </p>
                      <p className="text-3xl font-black text-green-600 tracking-tight">
                        {formatRupiah(activeReceipt.totalAmount)}
                      </p>
                      {activeReceipt.edcRef && (
                        <p className="text-xs text-[#1F3D2B]/60 mt-1 font-mono">
                          Ref EDC: {activeReceipt.edcRef}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Printer Mode Toggle */}
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#1F3D2B]/60 mb-1.5">
                      Mode Printer Struk 58mm
                    </p>
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#E8DCC4]/40 p-1">
                      {PRINT_MODE_OPTIONS.map((opt) => (
                        <button
                          key={opt.mode}
                          type="button"
                          onClick={() => handleChangePrintMode(opt.mode)}
                          className={`py-2 px-3 rounded-lg text-xs font-bold transition ${
                            printMode === opt.mode
                              ? "bg-[#1F3D2B] text-white shadow"
                              : "text-[#1F3D2B]/70 hover:text-[#1F3D2B]"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Preview Struk 58mm */}
                  <div className="rounded-xl bg-[#E8DCC4]/30 border border-[#1F3D2B]/10 p-3 flex flex-col items-center">
                    <p className="text-[10px] font-bold uppercase tracking-widest text-[#1F3D2B]/50 mb-2">
                      Preview Struk 58mm
                    </p>
                    <div className="w-[58mm] max-w-full bg-white p-2.5 shadow-sm border border-dashed border-gray-300">
                      <ThermalReceipt receipt={activeReceipt} />
                    </div>
                  </div>
                </div>

                {/* Sticky Action Buttons */}
                <div className="sticky bottom-0 bg-white border-t border-gray-100 px-5 py-3.5 rounded-b-2xl space-y-2 z-10">
                  <button
                    type="button"
                    onClick={() => handlePrintReceipt(activeReceipt)}
                    className="h-14 w-full rounded-xl bg-[#D35400] text-base font-bold tracking-wide text-white uppercase shadow-lg transition hover:bg-[#b04600] active:scale-[0.98]"
                  >
                    🖨️ Cetak Struk (
                    {PRINT_MODE_OPTIONS.find((o) => o.mode === printMode)
                      ?.shortLabel ?? "Browser"}
                    )
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseReceiptModal}
                    className="h-12 w-full rounded-xl bg-[#1F3D2B]/10 text-sm font-bold tracking-wide text-[#1F3D2B] uppercase transition hover:bg-[#1F3D2B]/20 active:scale-[0.98]"
                  >
                    {isReprintModal ? "Tutup" : "➕ Pesanan Baru"}
                  </button>
                </div>
              </>
            ) : (
              <>
                {/* Modal Header */}
                <div className="sticky top-0 bg-[#1F3D2B] text-white px-5 py-4 rounded-t-2xl">
                  <div className="flex items-center justify-between">
                    <h3 className="text-lg font-bold">Pembayaran</h3>
                    <button
                      onClick={handleCloseReceiptModal}
                      className="text-white/60 hover:text-white text-2xl leading-none"
                    >
                      ×
                    </button>
                  </div>
                  <p className="text-[#E8DCC4]/80 text-xs mt-0.5">
                    {orderType} • {customerNote || "Tanpa nama"}
                  </p>
                </div>

                <div className="p-5">
                  {/* Total besar */}
                  <div className="text-center mb-5 pb-5 border-b border-gray-100">
                    <p className="text-xs text-[#1F3D2B]/60 uppercase font-bold tracking-widest mb-1">
                      Total Tagihan
                    </p>
                    <p className="text-4xl sm:text-5xl font-black text-[#D35400] tracking-tight">
                      {formatRupiah(totalPrice)}
                    </p>
                    <p className="text-xs text-[#1F3D2B]/40 mt-1">
                      {totalQty} item
                    </p>
                  </div>

                  {/* Payment Method Toggle */}
                  <div className="flex gap-2 mb-5">
                    {(["CASH", "QRIS"] as PaymentMethod[]).map((method) => (
                      <button
                        key={method}
                        onClick={() => setPaymentMethod(method)}
                        className={`flex-1 py-3 rounded-xl text-sm font-bold uppercase tracking-wide transition ${
                          paymentMethod === method
                            ? "bg-[#1F3D2B] text-white shadow-lg"
                            : "bg-gray-100 text-[#1F3D2B]/70 hover:bg-gray-200"
                        }`}
                      >
                        {method === "CASH" ? "💵 Tunai" : "📱 QRIS"}
                      </button>
                    ))}
                  </div>

                  {/* ── CASH Form ── */}
                  {paymentMethod === "CASH" && (
                    <div>
                      <label className="block text-xs font-bold text-[#1F3D2B]/70 uppercase mb-2">
                        Uang Diterima
                      </label>
                      {/* Input with Rp prefix outside the value */}
                      <div className="flex items-center rounded-xl border-2 border-[#1F3D2B]/20 focus-within:border-[#D35400] mb-3 overflow-hidden transition">
                        <span className="pl-4 pr-1 text-xl font-bold text-[#1F3D2B]/40 select-none shrink-0">Rp</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={cashReceived}
                          onChange={(e) => {
                            const raw = e.target.value.replace(/\D/g, "");
                            setCashReceived(raw);
                          }}
                          placeholder="0"
                          className="w-full py-3.5 pr-4 text-xl font-bold text-[#1F3D2B] focus:outline-none bg-transparent"
                        />
                      </div>

                      {/* Quick amount buttons with synced highlight */}
                      <div className="grid grid-cols-4 gap-2 mb-4">
                        {[
                          { label: "Uang Pas", value: totalPrice },
                          { label: "20.000", value: 20000 },
                          { label: "50.000", value: 50000 },
                          { label: "100.000", value: 100000 },
                        ].map((btn) => {
                          const isActive = cashReceivedNum === btn.value;
                          return (
                            <button
                              key={btn.label}
                              type="button"
                              onClick={() => setCashReceived(String(btn.value))}
                              className={`py-2.5 rounded-lg text-[11px] font-bold uppercase transition ${
                                isActive
                                  ? "bg-[#D35400] text-white shadow ring-2 ring-[#D35400]/30"
                                  : "bg-[#E8DCC4]/50 text-[#1F3D2B] hover:bg-[#E8DCC4]"
                              }`}
                            >
                              {btn.label}
                            </button>
                          );
                        })}
                      </div>

                      {/* Kembalian */}
                      {cashReceivedNum > 0 && (
                        <div
                          className={`rounded-xl p-4 text-center mb-4 ${
                            isCashSufficient
                              ? "bg-green-50 border border-green-200"
                              : "bg-red-50 border border-red-200"
                          }`}
                        >
                          <p className="text-xs font-bold text-[#1F3D2B]/60 uppercase mb-1">
                            Kembalian
                          </p>
                          <p
                            className={`text-3xl font-black ${
                              isCashSufficient ? "text-green-600" : "text-red-500"
                            }`}
                          >
                            {isCashSufficient
                              ? formatRupiah(kembalian)
                              : `Kurang ${formatRupiah(Math.abs(kembalian))}`}
                          </p>
                        </div>
                      )}

                      {/* Confirm Cash */}
                      <button
                        onClick={handleConfirmPayment}
                        disabled={!isCashSufficient || processing}
                        className="h-14 w-full rounded-xl bg-[#1F3D2B] text-base font-bold tracking-wide text-white uppercase shadow-lg transition hover:bg-[#152c1e] disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98]"
                      >
                        {processing ? "Memproses..." : "✅ Konfirmasi Lunas"}
                      </button>
                    </div>
                  )}

                  {/* ── QRIS Form ── */}
                  {paymentMethod === "QRIS" && (
                    <div>
                      <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 mb-4">
                        <p className="text-xs text-blue-800 font-semibold mb-1">
                          ℹ️ Validasi Manual EDC
                        </p>
                        <p className="text-[11px] text-blue-700">
                          Proses pembayaran QRIS di mesin EDC fisik, lalu konfirmasi
                          di bawah setelah berhasil.
                        </p>
                      </div>

                      {/* Total — extra large reminder */}
                      <div className="bg-[#D35400]/10 rounded-xl p-5 mb-4 text-center border-2 border-[#D35400]/30">
                        <p className="text-xs font-bold text-[#D35400] uppercase tracking-widest mb-1">
                          KETIK NOMINAL INI DI EDC
                        </p>
                        <p className="text-5xl sm:text-6xl font-black text-[#D35400]">
                          {formatRupiah(totalPrice)}
                        </p>
                      </div>

                      {/* Ref input */}
                      <label className="block text-xs font-bold text-[#1F3D2B]/70 uppercase mb-2">
                        No. Ref / Approval Code EDC (opsional)
                      </label>
                      <input
                        type="text"
                        value={edcRef}
                        onChange={(e) =>
                          setEdcRef(e.target.value.replace(/\D/g, "").slice(0, 6))
                        }
                        placeholder="4–6 digit terakhir struk EDC"
                        maxLength={6}
                        inputMode="numeric"
                        className="w-full rounded-xl border border-[#1F3D2B]/20 px-4 py-3 text-sm text-center font-mono tracking-widest focus:border-[#D35400] focus:outline-none mb-4"
                      />

                      {/* Checkbox */}
                      <label className="flex items-start gap-3 mb-5 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={edcConfirmed}
                          onChange={(e) => setEdcConfirmed(e.target.checked)}
                          className="mt-0.5 h-5 w-5 rounded border-[#1F3D2B]/30 text-[#1F3D2B] focus:ring-[#D35400] accent-[#1F3D2B]"
                        />
                        <span className="text-sm text-[#1F3D2B] font-semibold leading-tight">
                          Pembayaran di mesin EDC sudah berhasil &amp; struk keluar
                        </span>
                      </label>

                      {/* Confirm QRIS */}
                      <button
                        onClick={handleConfirmPayment}
                        disabled={!edcConfirmed || processing}
                        className="h-14 w-full rounded-xl bg-[#1F3D2B] text-base font-bold tracking-wide text-white uppercase shadow-lg transition hover:bg-[#152c1e] disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98]"
                      >
                        {processing ? "Memproses..." : "✅ Konfirmasi Lunas"}
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>

      {/* Dedicated hidden print area for 58mm browser printing */}
      {activeReceipt && (
        <div id="thermal-receipt-print" className="hidden print:block">
          <ThermalReceipt receipt={activeReceipt} />
        </div>
      )}
    </>
  );
}
