// Aritmética exata do orçamento (bigint), usada igual no navegador e no servidor.
// Escalas: dinheiro em centavos; custo unitário em 1/10000 de real; base comercial em 1e-8
// (m², metro ou unidade). Medidas vêm de src/lib/calculo/bobina.ts em décimos de mm.

export const ESCALA_BASE = 100_000_000n;

/** "80", "80.5", "80.50" → inteiro na escala de `casas` (80.50 com 2 casas → 8050n). Inválido → null. */
export function decimalParaInt(valor: string | number | null | undefined, casas: number): bigint | null {
  if (valor === null || valor === undefined || valor === "") return null;
  const texto = typeof valor === "number" ? valor.toFixed(casas) : valor.trim().replace(",", ".");
  if (!new RegExp(`^\\d{1,12}(\\.\\d+)?$`).test(texto)) return null;
  const [inteiro, fracao = ""] = texto.split(".");
  if (fracao.length > casas && /[1-9]/.test(fracao.slice(casas))) return null;
  return BigInt(inteiro) * 10n ** BigInt(casas) + BigInt(fracao.slice(0, casas).padEnd(casas, "0") || "0");
}

/** Inteiro na escala de `casas` → texto decimal para o banco ("8050", 2 → "80.50"). */
export function intParaDecimal(valor: bigint, casas: number): string {
  const negativo = valor < 0n;
  const abs = negativo ? -valor : valor;
  const fator = 10n ** BigInt(casas);
  const inteiro = abs / fator;
  const fracao = (abs % fator).toString().padStart(casas, "0");
  return `${negativo ? "-" : ""}${inteiro}${casas ? `.${fracao}` : ""}`;
}

/** Divisão arredondando meio para cima (valores não negativos). */
export function dividir(numerador: bigint, divisor: bigint): bigint {
  return (numerador * 2n + divisor) / (2n * divisor);
}

function agrupar(inteiro: string) {
  return inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/** Centavos → "R$ 1.234,56". */
export function reais(centavos: bigint): string {
  const negativo = centavos < 0n;
  const abs = negativo ? -centavos : centavos;
  const texto = `R$ ${agrupar((abs / 100n).toString())},${(abs % 100n).toString().padStart(2, "0")}`;
  return negativo ? `− ${texto}` : texto;
}

/** Base 1e-8 → "2,40" (arredondada para exibir; o cálculo usa o valor exato). */
export function numeroBase(base: bigint, casas = 2): string {
  const fator = 10n ** BigInt(8 - casas);
  const arredondado = dividir(base, fator);
  const unidade = 10n ** BigInt(casas);
  const inteiro = agrupar((arredondado / unidade).toString());
  if (!casas) return inteiro;
  return `${inteiro},${(arredondado % unidade).toString().padStart(casas, "0")}`;
}

/** Medida em décimos de mm → "2,40". */
export function numeroMedida(medida: number): string {
  return numeroBase(BigInt(medida) * 10_000n);
}

/** Percentual com 1 casa a partir de lucro/total (centavos). Total zero → null. */
export function percentual(lucro: bigint, total: bigint): number | null {
  if (total <= 0n) return null;
  return Number((lucro * 10000n) / total) / 100;
}

export function textoPercentual(valor: number | null): string {
  if (valor === null) return "—";
  return `${valor.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}
