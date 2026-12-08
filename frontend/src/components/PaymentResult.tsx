import { Link, useSearchParams } from "react-router-dom";
import { formatMoney } from "../utils/money";

export function PaymentResult() {
  const [searchParams] = useSearchParams();
  const responseCode = searchParams.get("vnp_ResponseCode");
  const transactionStatus = searchParams.get("vnp_TransactionStatus");
  const transactionRef = searchParams.get("vnp_TxnRef");
  const rawAmount = searchParams.get("vnp_Amount");
  const amount = rawAmount && /^\d+$/.test(rawAmount) ? Number(rawAmount) : NaN;
  const formattedAmount = Number.isSafeInteger(amount)
    ? formatMoney(amount / 100, "VND")
    : null;

  const hasResult = Boolean(responseCode && transactionRef && (responseCode !== "00" || transactionStatus));
  const isSuccess = hasResult && responseCode === "00" && transactionStatus === "00";
  let iconClass = "payment-result-icon";
  let iconPath = "M12 8v4m0 4h.01";
  let title = "Thiếu thông tin giao dịch";
  let description = "Mở trang này từ VNPay sau khi thanh toán để xem kết quả.";

  if (isSuccess) {
    iconClass += " ok";
    iconPath = "m5 12 4 4L19 6";
    title = "Thanh toán thành công";
    description = "VNPay đã báo thanh toán thành công. Bạn có thể xem cập nhật về gói hoặc add-on ở trang Hạn mức.";
  } else if (hasResult) {
    iconClass += " failed";
    iconPath = "m7 7 10 10M17 7 7 17";
    title = "Thanh toán chưa thành công";
    description = "Giao dịch VNPay không hoàn tất. Bạn có thể quay lại bảng giá để thử lại.";
  }

  return (
    <section className="card payment-result" aria-labelledby="payment-result-title">
      <div className={iconClass} aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d={iconPath} />
        </svg>
      </div>
      <h1 id="payment-result-title">{title}</h1>
      <p className="muted page-sub">{description}</p>

      {hasResult && (
        <dl className="payment-result-details">
          <div><dt>Mã đơn hàng</dt><dd>{transactionRef}</dd></div>
          {formattedAmount && <div><dt>Số tiền</dt><dd>{formattedAmount}</dd></div>}
          {!isSuccess && <div><dt>Mã phản hồi</dt><dd>{responseCode === "00" ? transactionStatus : responseCode}</dd></div>}
        </dl>
      )}

      <div className="btn-row">
        {isSuccess ? (
          <>
            <Link className="btn" to="/quota">Xem hạn mức</Link>
            <Link className="btn secondary" to="/pricing">Về bảng giá</Link>
          </>
        ) : (
          <Link className="btn" to="/pricing">Về bảng giá</Link>
        )}
      </div>
    </section>
  );
}
