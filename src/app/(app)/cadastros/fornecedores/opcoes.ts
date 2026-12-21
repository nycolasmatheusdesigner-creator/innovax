export const CATEGORIAS = [
  "Impressão terceirizada",
  "Insumos e materiais",
  "Acabamento e instalação",
  "Corte a laser",
  "Outros",
] as const;

export const PAGAMENTOS = [
  { valor: "pix", rotulo: "Pix" },
  { valor: "boleto", rotulo: "Boleto" },
  { valor: "transferencia", rotulo: "Transferência" },
  { valor: "dinheiro", rotulo: "Dinheiro" },
  { valor: "cartao", rotulo: "Cartão" },
  { valor: "a_combinar", rotulo: "A combinar" },
] as const;

export type ValorPagamento = (typeof PAGAMENTOS)[number]["valor"];

export function rotuloPagamento(valor: string | null) {
  return PAGAMENTOS.find((p) => p.valor === valor)?.rotulo ?? "A combinar";
}
