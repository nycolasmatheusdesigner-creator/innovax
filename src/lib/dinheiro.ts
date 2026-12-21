// Valores trafegam como texto decimal ("30.00") e são comparados em inteiros de 1/10000,
// para não depender de float binário em decisões de preço e margem.

const ESCALA = 4;
const FATOR = 10 ** ESCALA;

/** Converte entrada digitada ("1.234,56", "30", "30.5") em decimal normalizado ou null se inválida. */
export function normalizarDecimal(entrada: string, casas: number): string | null {
  let texto = entrada.trim().replace(/\s/g, "").replace(/^R\$/i, "");
  if (texto === "") return null;
  if (texto.includes(",")) texto = texto.replace(/\./g, "").replace(",", ".");
  const padrao = new RegExp(`^\\d{1,10}(\\.\\d{1,${casas}})?$`);
  if (!padrao.test(texto)) return null;
  const [inteiro, fracao = ""] = texto.split(".");
  return `${BigInt(inteiro).toString()}.${fracao.padEnd(casas, "0")}`;
}

/** Converte decimal (texto ou número vindo do banco) em inteiro na escala 1/10000. */
export function paraUnidades(valor: string | number): number {
  const texto = typeof valor === "number" ? numeroParaTexto(valor) : valor.trim();
  const negativo = texto.startsWith("-");
  const [inteiro, fracao = ""] = texto.replace("-", "").split(".");
  const unidades = Number(inteiro) * FATOR + Number(fracao.slice(0, ESCALA).padEnd(ESCALA, "0"));
  return negativo ? -unidades : unidades;
}

function numeroParaTexto(valor: number): string {
  return valor.toFixed(ESCALA);
}

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const BRL_4 = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
});

export function formatarReais(valor: string | number, casasExtras = false): string {
  const numero = paraUnidades(valor) / FATOR;
  return (casasExtras ? BRL_4 : BRL).format(numero);
}

/** Valor para campos de formulário no padrão brasileiro ("30,00"); mostra até `casas` decimais, mínimo 2. */
export function paraCampo(valor: string | number | null | undefined, casas = 2): string {
  if (valor === null || valor === undefined || valor === "") return "";
  const unidades = paraUnidades(valor);
  const [inteiro, fracao] = (unidades / FATOR).toFixed(casas).split(".");
  const decimais = (fracao ?? "").replace(/0+$/, "").padEnd(Math.min(2, casas), "0");
  return decimais ? `${inteiro},${decimais}` : inteiro;
}

export type Margem = {
  lucroUnidades: number;
  percentual: number | null;
  abaixoDoMinimo: boolean;
};

/** Margem = (preço − custo) ÷ preço. Preço zero → margem indefinida. Comparação com o mínimo é exata. */
export function calcularMargem(preco: string | number, custo: string | number, minimoPct: number): Margem {
  const p = paraUnidades(preco);
  const c = paraUnidades(custo);
  const lucro = p - c;
  if (p <= 0) return { lucroUnidades: lucro, percentual: null, abaixoDoMinimo: lucro < 0 };
  const minimoCentesimos = Math.round(minimoPct * 100);
  return {
    lucroUnidades: lucro,
    percentual: (lucro / p) * 100,
    abaixoDoMinimo: lucro * 10000 < minimoCentesimos * p,
  };
}

export function unidadesParaReais(unidades: number): string {
  return BRL.format(unidades / FATOR);
}

export function formatarPercentual(percentual: number | null): string {
  if (percentual === null) return "—";
  return `${percentual.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`;
}
