// Contas do carrinho da venda rápida, em centavos (inteiros) para não errar arredondamento.
// O servidor refaz tudo no banco (finalizar_venda); aqui é só para mostrar na tela antes de finalizar.
import { normalizarDecimal } from "@/lib/dinheiro";

export type Faixa = { a_partir_de: number; preco: number };
/** Preço de um serviço numa tabela: preço da tabela (de 1 unidade) e faixas por quantidade. */
export type PrecoTabela = { base: number | null; faixas: Faixa[] };
export type Servico = { id: string; nome: string; categoria: string | null; precos: Record<string, PrecoTabela> };

export const MEIOS_PDV = ["pix", "dinheiro", "debito", "credito"] as const;
export type MeioPdv = (typeof MEIOS_PDV)[number];
export const ROTULO_MEIO_PDV: Record<MeioPdv, string> = { pix: "Pix", dinheiro: "Dinheiro", debito: "Débito", credito: "Crédito" };

export const QTD_MAXIMA = 100000;

export const centavosDe = (reais: number) => Math.round(reais * 100);
export const reaisDe = (centavos: number) => centavos / 100;

/** Valor digitado ("12,50", "1.000") → centavos; vazio → 0; inválido → null. */
export function centavosDigitados(texto: string): number | null {
  const t = texto.trim();
  if (!t) return 0;
  const n = normalizarDecimal(t, 2);
  return n === null ? null : Math.round(Number(n) * 100);
}

/** Quantidade digitada → inteiro entre 1 e o máximo; inválida → null. */
export function quantidadeDigitada(texto: string): number | null {
  const t = texto.trim();
  if (!/^\d{1,6}$/.test(t)) return null;
  const n = Number(t);
  return n >= 1 && n <= QTD_MAXIMA ? n : null;
}

/** Preço unitário (centavos) para a quantidade: faixa mais alta alcançada; senão o preço da tabela. */
export function precoUnitario(p: PrecoTabela | undefined, qtd: number): number | null {
  if (!p) return null;
  const faixa = [...p.faixas].sort((a, b) => b.a_partir_de - a.a_partir_de).find((f) => f.a_partir_de <= qtd);
  if (faixa) return centavosDe(faixa.preco);
  return p.base === null ? null : centavosDe(p.base);
}

/** Cliente cadastrado: tabela dele quando há preço; senão a tabela do balcão. */
export function precoDoServico(s: Servico, tabelaCliente: string | null, tabelaBalcao: string, qtd: number): { preco: number; tabela: string } | null {
  if (tabelaCliente) {
    const p = precoUnitario(s.precos[tabelaCliente], qtd);
    if (p !== null) return { preco: p, tabela: tabelaCliente };
  }
  const p = precoUnitario(s.precos[tabelaBalcao], qtd);
  return p === null ? null : { preco: p, tabela: tabelaBalcao };
}

/** Próxima faixa (para avisar "a partir de 100 un.: R$ 0,35"). */
export function proximaFaixa(p: PrecoTabela | undefined, qtd: number): Faixa | null {
  if (!p) return null;
  return [...p.faixas].sort((a, b) => a.a_partir_de - b.a_partir_de).find((f) => f.a_partir_de > qtd) ?? null;
}

export type LinhaCarrinho = { servico: Servico; quantidade: number };
export type LinhaCalculada = LinhaCarrinho & { preco: number | null; total: number; tabela: string | null };

export function calcularLinhas(linhas: LinhaCarrinho[], tabelaCliente: string | null, tabelaBalcao: string): LinhaCalculada[] {
  return linhas.map((l) => {
    const r = precoDoServico(l.servico, tabelaCliente, tabelaBalcao, l.quantidade);
    return { ...l, preco: r?.preco ?? null, tabela: r?.tabela ?? null, total: r ? r.preco * l.quantidade : 0 };
  });
}

export type Pagamento = { meio: MeioPdv; valor: number; parcelas: number };

export type Conferencia = {
  subtotal: number;
  desconto: number;
  total: number;
  pago: number;
  falta: number;
  dinheiro: number;
  troco: number;
  erro: string | null;
};

/** Confere o carrinho e os pagamentos (tudo em centavos). */
export function conferir(linhas: LinhaCalculada[], desconto: number | null, pagamentos: Pagamento[], recebido: number | null): Conferencia {
  const subtotal = linhas.reduce((s, l) => s + l.total, 0);
  const d = desconto ?? 0;
  const total = subtotal - d;
  const pago = pagamentos.reduce((s, p) => s + p.valor, 0);
  const dinheiro = pagamentos.find((p) => p.meio === "dinheiro")?.valor ?? 0;
  const troco = dinheiro > 0 && recebido !== null && recebido >= dinheiro ? recebido - dinheiro : 0;
  let erro: string | null = null;
  if (linhas.length === 0) erro = "Adicione um serviço.";
  else if (linhas.some((l) => l.preco === null)) erro = "Há serviço sem preço no carrinho.";
  else if (desconto === null || d < 0) erro = "Desconto inválido.";
  else if (d >= subtotal) erro = "O desconto precisa ser menor que o subtotal.";
  else if (pagamentos.some((p) => p.valor < 0)) erro = "Valor de pagamento inválido.";
  else if (pago !== total) erro = pago < total ? "Falta informar parte do pagamento." : "Os pagamentos passam do total.";
  else if (dinheiro > 0 && (recebido === null || recebido < dinheiro)) erro = "Informe o dinheiro recebido (igual ou maior que a parte em dinheiro).";
  return { subtotal, desconto: d, total, pago, falta: total - pago, dinheiro, troco, erro };
}
