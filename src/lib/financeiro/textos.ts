// Textos e contas simples do financeiro (usados no navegador e no servidor; sem dados sigilosos).

export type Resumo = {
  pedidos: number;
  /** Vendas do balcão (venda rápida) no período; já somadas em vendido, custo, taxas e lucro. */
  vendas_balcao: number;
  vendido_balcao: number;
  vendido: number;
  custo_itens: number;
  frete: number;
  taxas: number;
  despesas_pedidos: number;
  lucro_pedidos: number;
  custo_incompleto: number;
  taxa_pendente: number;
  despesas_operacionais: number;
  despesas_a_definir: number;
  lucro: number;
  recebido: number;
  taxas_recebidas: number;
  entradas: number;
  saidas_fornecedores: number;
  saidas_despesas: number;
  retiradas: number;
  saidas: number;
};

export type FinanceiroMes = {
  mes: string;
  atual: Resumo;
  anterior: Resumo;
  receber: { total: number; titulos: number; atrasado: number; atrasados: number };
  pagar: { vencidas: number; qtd_vencidas: number; semana: number; qtd_semana: number; a_definir: number };
  fluxo: { mes: string; entradas: number; saidas: number }[];
  formas: { forma: string; valor: number; taxa: number }[];
  produtos: { produto_id: string; nome: string; itens: number; vendido: number; custo: number | null; lucro: number | null; incompleto: boolean }[];
  origem: { origem: "casa" | "terceirizado"; vendido: number; lucro: number | null }[];
  tabelas: { nome: string; pedidos: number; balcao: number; vendido: number; lucro: number }[];
  clientes: { cliente_id: string | null; nome: string; pedidos: number; balcao: number; vendido: number; lucro: number }[];
  retiradas: { socio: string; valor: number }[];
  mei: { ano: number; limite: number; vendido: number };
  equilibrio: number | null;
};

export const ROTULO_FORMA: Record<string, string> = {
  pix: "Pix",
  dinheiro: "Dinheiro",
  debito: "Cartão de débito",
  credito: "Cartão de crédito",
  transferencia: "Transferência",
  boleto: "Boleto",
  cartao: "Cartão",
  a_combinar: "Outra",
  outro: "Outro",
};

export const ROTULO_MOVIMENTO: Record<string, string> = {
  recebimento: "Recebimento",
  fornecedor: "Fornecedor",
  despesa: "Despesa",
  retirada: "Retirada dos sócios",
};

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MESES_CURTOS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** "2026-12" ou "2026-12-01" → "dezembro de 2026". */
export function nomeMes(iso: string): string {
  const [a, m] = iso.split("-").map(Number);
  return `${MESES[m - 1]} de ${a}`;
}

export function mesCurto(iso: string): string {
  const [a, m] = iso.split("-").map(Number);
  return `${MESES_CURTOS[m - 1]}/${String(a).slice(2)}`;
}

/** Valida "AAAA-MM"; inválido → mês de `hoje`. Devolve o primeiro dia ("AAAA-MM-01"). */
export function mesDoParametro(valor: string | string[] | undefined, hoje: string): string {
  const v = typeof valor === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(valor) ? valor : hoje.slice(0, 7);
  return `${v}-01`;
}

/** Mês anterior/seguinte de "AAAA-MM-01" → "AAAA-MM". */
export function somarMeses(iso: string, n: number): string {
  const [a, m] = iso.split("-").map(Number);
  const total = a * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

/** Variação contra o mês anterior: "+12%", "−5%", "novo" (anterior zero) ou null (os dois zero). */
export function variacao(atual: number, anterior: number): string | null {
  if (anterior === 0) return atual === 0 ? null : "novo";
  const pct = Math.round(((atual - anterior) / Math.abs(anterior)) * 100);
  return `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct)}%`;
}

/** Valor em reais (número) → "R$ 1.234,56", com sinal de menos tipográfico. */
export function brl(valor: number | string | null | undefined): string {
  const n = Number(valor ?? 0);
  const texto = Math.abs(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");
  return n < 0 ? `− ${texto}` : texto;
}

export function pct(valor: number | null): string {
  if (valor === null || !Number.isFinite(valor)) return "—";
  return `${valor.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

/** Margem (%) = lucro ÷ vendido; sem venda → null. */
export function margem(lucro: number, vendido: number): number | null {
  return vendido > 0 ? (lucro / vendido) * 100 : null;
}

/** Situação do limite do MEI. */
export function situacaoMei(vendido: number, limite: number): { pct: number; alerta: boolean; passou: boolean } {
  const p = limite > 0 ? (vendido / limite) * 100 : 0;
  return { pct: p, alerta: p >= 80, passou: p >= 100 };
}

/** "3 pedido(s) e 2 venda(s) no balcão" (só mostra o que existe). */
export function contagem(pedidos: number, balcao: number): string {
  const partes = [Number(pedidos) > 0 ? `${pedidos} pedido(s)` : null, Number(balcao) > 0 ? `${balcao} venda(s) no balcão` : null].filter(Boolean);
  return partes.length ? partes.join(" e ") : "0 pedido(s)";
}

/** Taxas do crédito parcelado: {"2": 4.5} ↔ lista de 2 a 12. */
export const PARCELAS_CREDITO = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
