import { computeAging, type AgingRow } from "./aging";

const pesos = (centavos: number) => `₱${(centavos / 100).toFixed(2)}`;

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatOwedStatement(rows: AgingRow[], asOf?: string): string | null {
  const aging = computeAging(rows, asOf);
  if (!aging.totalCentavos) return null;
  return [
    "Purchase date | Item | Original amount − Payments = Amount owed",
    ...aging.openLots.map(({ row, date, originalCentavos, openCentavos }) =>
      `${date} | ${row.item.replace(/\s+/g, " ")} | ${pesos(originalCentavos)} − ${pesos(originalCentavos - openCentavos)} = ${pesos(openCentavos)}`),
    "",
    `Total owed: ${pesos(aging.totalCentavos)}`,
  ].join("\n");
}

export interface ReceiptEmailItem {
  date: string;
  item: string;
  originalFormatted: string;
  paidFormatted: string;
  owedFormatted: string;
}

export interface OwedReceiptEmail {
  subject: string;
  text: string;
  html: string;
  storeName: string;
  customerName: string;
  issuedDate: string;
  totalCentavos: number;
  totalFormatted: string;
  items: ReceiptEmailItem[];
}

/**
 * Formats an HTML receipt-style balance statement + plain-text fallback
 * from deterministic FIFO aging lots. Returns null when balance is settled.
 */
export function formatOwedReceiptEmail({
  storeName,
  customerName,
  rows,
  asOf,
}: {
  storeName: string;
  customerName: string;
  rows: AgingRow[];
  asOf?: string;
}): OwedReceiptEmail | null {
  const aging = computeAging(rows, asOf);
  if (!aging.totalCentavos) return null;

  const cleanStore = storeName.trim() || "Talaan Store";
  const cleanCustomer = customerName.trim() || "Suki";
  const issuedDate = asOf ?? new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
  const totalFormatted = pesos(aging.totalCentavos);

  const items: ReceiptEmailItem[] = aging.openLots.map(({ row, date, originalCentavos, openCentavos }) => ({
    date,
    item: row.item.replace(/\s+/g, " ").trim(),
    originalFormatted: pesos(originalCentavos),
    paidFormatted: pesos(originalCentavos - openCentavos),
    owedFormatted: pesos(openCentavos),
  }));

  const text = [
    `[${cleanStore}] E-RESIBO / BALANCE STATEMENT`,
    `Customer: ${cleanCustomer}`,
    `Date: ${issuedDate}`,
    "--------------------------------",
    ...items.map((it) => `${it.date} | ${it.item} | ${it.originalFormatted} − ${it.paidFormatted} = ${it.owedFormatted}`),
    "--------------------------------",
    `Total owed: ${totalFormatted}`,
    "Maraming salamat po!",
  ].join("\n");

  const rowsHtml = items.map((it) => `
    <tr>
      <td style="padding:8px 6px;border-bottom:1px dashed #D5DEC6;font-size:12px;color:#5B6457;white-space:nowrap;">${escapeHtml(it.date)}</td>
      <td style="padding:8px 6px;border-bottom:1px dashed #D5DEC6;font-size:13px;color:#23262B;font-weight:600;">${escapeHtml(it.item)}</td>
      <td style="padding:8px 6px;border-bottom:1px dashed #D5DEC6;font-size:12px;color:#5B6457;text-align:right;white-space:nowrap;">${escapeHtml(it.originalFormatted)}</td>
      <td style="padding:8px 6px;border-bottom:1px dashed #D5DEC6;font-size:12px;color:#1F7A4D;text-align:right;white-space:nowrap;">−${escapeHtml(it.paidFormatted)}</td>
      <td style="padding:8px 6px;border-bottom:1px dashed #D5DEC6;font-size:13px;color:#23262B;font-weight:700;text-align:right;white-space:nowrap;">${escapeHtml(it.owedFormatted)}</td>
    </tr>`).join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:24px 12px;background-color:#F2F5EC;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#23262B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background-color:#FFFFFF;border:1px solid #D5DEC6;border-top:4px solid #1E3FAE;border-radius:8px;overflow:hidden;">
    <tr>
      <td style="padding:20px 22px 14px;border-bottom:2px dashed #D5DEC6;text-align:center;">
        <div style="font-size:11px;font-weight:700;letter-spacing:1.4px;color:#1E3FAE;text-transform:uppercase;">E-RESIBO &bull; BALANCE STATEMENT</div>
        <div style="font-size:20px;font-weight:800;color:#23262B;margin-top:6px;">${escapeHtml(cleanStore)}</div>
        <div style="font-size:13px;color:#5B6457;margin-top:4px;">Issued ${escapeHtml(issuedDate)} &bull; Customer: <strong style="color:#23262B;">${escapeHtml(cleanCustomer)}</strong></div>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 18px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
          <thead>
            <tr>
              <th align="left" style="padding:6px;border-bottom:1px solid #D5DEC6;font-size:11px;color:#5B6457;text-transform:uppercase;">Date</th>
              <th align="left" style="padding:6px;border-bottom:1px solid #D5DEC6;font-size:11px;color:#5B6457;text-transform:uppercase;">Item</th>
              <th align="right" style="padding:6px;border-bottom:1px solid #D5DEC6;font-size:11px;color:#5B6457;text-transform:uppercase;">Orig</th>
              <th align="right" style="padding:6px;border-bottom:1px solid #D5DEC6;font-size:11px;color:#5B6457;text-transform:uppercase;">Paid</th>
              <th align="right" style="padding:6px;border-bottom:1px solid #D5DEC6;font-size:11px;color:#5B6457;text-transform:uppercase;">Owed</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 22px;background-color:#F2F5EC;border-top:2px dashed #D5DEC6;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
          <tr>
            <td style="font-size:13px;font-weight:700;color:#5B6457;text-transform:uppercase;">Total Balance Owed</td>
            <td align="right" style="font-size:22px;font-weight:800;color:#C8302F;">${escapeHtml(totalFormatted)}</td>
          </tr>
        </table>
      </td>
    </tr>
    <tr>
      <td style="padding:14px 22px 18px;text-align:center;font-size:12px;color:#5B6457;line-height:1.5;">
        Magandang araw po! Ito po ang paalala sa inyong natitirang balanse sa tindahan.<br/>
        <strong style="color:#23262B;">Maraming salamat po sa inyong patuloy na pagtangkilik!</strong>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return {
    subject: `${cleanStore} — Balance Receipt (${totalFormatted})`,
    text,
    html,
    storeName: cleanStore,
    customerName: cleanCustomer,
    issuedDate,
    totalCentavos: aging.totalCentavos,
    totalFormatted,
    items,
  };
}
