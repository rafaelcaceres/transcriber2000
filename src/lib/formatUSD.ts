export const usd = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "USD" });

export function formatUSD(value: number | undefined) {
  if (value === undefined) return "Indisponível";
  return value > 0 && value < 0.01 ? "< US$ 0,01" : usd.format(value);
}
