import { computeAging, type AgingRow } from "./aging";

const pesos = (centavos: number) => `₱${(centavos / 100).toFixed(2)}`;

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
