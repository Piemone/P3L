import {
  RECEIPT_FOOTER,
  STORE_ADDRESS,
  STORE_NAME,
  formatNumberId,
  formatRp,
  type ReceiptData,
} from "@/lib/receiptPrinter";

interface ThermalReceiptProps {
  receipt: ReceiptData;
  className?: string;
}

/**
 * Monochrome 58mm thermal paper receipt view for both on-screen preview and browser printing.
 */
export function ThermalReceipt({
  receipt,
  className = "",
}: ThermalReceiptProps) {
  const note = receipt.customerNote?.trim();
  const edcRef = receipt.edcRef?.trim();

  return (
    <div
      className={`font-mono text-[11px] leading-tight text-black bg-white select-text ${className}`}
    >
      {/* Header */}
      <div className="text-center font-bold">
        <p className="break-words">{STORE_NAME}</p>
        <p className="break-words">{STORE_ADDRESS}</p>
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />

      {/* Transaction Info */}
      <div className="space-y-0.5">
        <div className="flex justify-between gap-2">
          <span>Tanggal</span>
          <span className="text-right">{receipt.createdAt}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>No. Struk</span>
          <span className="text-right">#{receipt.id}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Kasir</span>
          <span className="text-right break-all">
            {receipt.kasirName || "Kasir"}
          </span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Pesanan</span>
          <span className="text-right">{receipt.orderType}</span>
        </div>
        {note && (
          <div className="flex justify-between gap-2">
            <span className="shrink-0">Nama/Meja</span>
            <span className="text-right break-words">{note}</span>
          </div>
        )}
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />

      {/* Item List */}
      <div className="space-y-1">
        {receipt.items.map((item, idx) => (
          <div key={`${item.name}-${idx}`}>
            <p className="break-words">{item.name}</p>
            {item.catatan?.trim() && (
              <p className="pl-2 text-[10px] break-words">
                * {item.catatan.trim()}
              </p>
            )}
            <div className="flex justify-between gap-2">
              <span>
                {item.qty} x {formatNumberId(item.price)}
              </span>
              <span className="text-right">{formatRp(item.subtotal)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />

      {/* Summary */}
      <div className="space-y-0.5">
        <div className="flex justify-between gap-2 font-bold">
          <span>TOTAL</span>
          <span className="text-right">{formatRp(receipt.totalAmount)}</span>
        </div>
        <div className="flex justify-between gap-2">
          <span>Metode</span>
          <span className="text-right">{receipt.paymentMethod}</span>
        </div>
        {receipt.paymentMethod === "CASH" && (
          <>
            {typeof receipt.cashReceived === "number" && (
              <div className="flex justify-between gap-2">
                <span>Tunai</span>
                <span className="text-right">
                  {formatRp(receipt.cashReceived)}
                </span>
              </div>
            )}
            {typeof receipt.changeAmount === "number" && (
              <div className="flex justify-between gap-2">
                <span>Kembalian</span>
                <span className="text-right">
                  {formatRp(receipt.changeAmount)}
                </span>
              </div>
            )}
          </>
        )}
        {receipt.paymentMethod === "QRIS" && edcRef && (
          <div className="flex justify-between gap-2">
            <span>Ref EDC</span>
            <span className="text-right">{edcRef}</span>
          </div>
        )}
      </div>

      <div className="my-1.5 border-t border-dashed border-black" />

      {/* Footer */}
      <div className="text-center pb-3">
        <p className="break-words">{RECEIPT_FOOTER}</p>
      </div>
    </div>
  );
}
