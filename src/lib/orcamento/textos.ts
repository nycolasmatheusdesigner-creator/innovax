// Textos comerciais do orçamento (tela, PDF e WhatsApp). Nada aqui recebe custo.
import { dividir, numeroBase, reais } from "./numeros";

export type StatusOrcamento = "rascunho" | "enviado" | "aprovado" | "recusado" | "cancelado";
export type Situacao = StatusOrcamento | "vencido";
export type Condicao = "padrao" | "metade" | "cartao" | "outra";

export const ROTULO_SITUACAO: Record<Situacao, string> = {
  rascunho: "Rascunho",
  enviado: "Enviado",
  aprovado: "Aprovado",
  recusado: "Recusado",
  cancelado: "Cancelado",
  vencido: "Vencido",
};

export const CONDICOES: { valor: Condicao; rotulo: string }[] = [
  { valor: "padrao", rotulo: "50% na aprovação + 50% na entrega, ou total no cartão" },
  { valor: "metade", rotulo: "50% na aprovação + 50% na entrega" },
  { valor: "cartao", rotulo: "Valor total no cartão antes da produção" },
  { valor: "outra", rotulo: "Outra condição (escrever)" },
];

export const ROTULO_UNIDADE: Record<string, string> = { m2: "m²", metro_linear: "m", unidade: "un.", milheiro: "milheiro" };

/** Vencido é calculado: rascunho ou enviado com validade antes de hoje (America/Bahia). */
export function situacao(status: StatusOrcamento, validadeAte: string, hoje: string): Situacao {
  return (status === "rascunho" || status === "enviado") && validadeAte < hoje ? "vencido" : status;
}

export function hojeBahia(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Bahia", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

export function dataBR(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

export function diasEntre(inicio: string, fim: string): number {
  return Math.round((Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`)) / 86400000);
}

/** "Até {dias} dias úteis..." com o número do orçamento; sem número → a combinar. */
export function textoPrazo(modelo: string, dias: number | null): string {
  if (modelo.includes("{dias}")) return dias === null ? "Prazo a combinar." : modelo.replaceAll("{dias}", String(dias));
  return modelo;
}

export function linhasPagamento(condicao: Condicao, texto: string | null, total: bigint): string[] {
  const entrada = dividir(total, 2n);
  const metade = [`50% na aprovação: ${reais(entrada)}`, `50% na entrega: ${reais(total - entrada)}`];
  if (condicao === "metade") return metade;
  if (condicao === "cartao") return [`Valor total no cartão antes da produção: ${reais(total)}`];
  if (condicao === "outra") return [texto?.trim() || "A combinar."];
  return [...metade, `ou ${reais(total)} no cartão antes da produção`];
}

/** Medidas comerciais do item: "2,40 × 0,80 m por peça". Medidas em metros como decimal. */
export function textoMedidas(unidade: string, largura: number | null, altura: number | null, quantidade: number): string {
  const m = (v: number) => v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });
  if (largura && altura) return `${m(largura)} × ${m(altura)} m${quantidade > 1 ? " por peça" : ""}`;
  if (unidade === "metro_linear" && largura) return `${m(largura)} m${quantidade > 1 ? " por peça" : ""}`;
  return "";
}

/** Base comercial (texto decimal do banco) → "2,40 m²". */
export function textoBase(base: string | number, unidade: string): string {
  const valor = BigInt(Math.round(Number(base) * 1e8));
  if (unidade === "unidade") return `${numeroBase(valor, 0)} un.`;
  if (unidade === "milheiro") return `${numeroBase(valor, 3)} mil`;
  return `${numeroBase(valor)} ${ROTULO_UNIDADE[unidade]}`;
}

export const centavos = (valor: string | number) => BigInt(Math.round(Number(valor) * 100));

/** Telefone para wa.me: 55 + DDD + número. Inválido → null. */
export function telefoneWhatsApp(telefone: string | null | undefined): string | null {
  const digitos = (telefone ?? "").replace(/\D/g, "");
  if (digitos.length === 10 || digitos.length === 11) return `55${digitos}`;
  if ((digitos.length === 12 || digitos.length === 13) && digitos.startsWith("55")) return digitos;
  return null;
}

export type ResumoWhatsApp = {
  numero: string;
  cliente: string;
  itens: { descricao: string; medidas: string; quantidade: number; total: string | number; adicionais: string[] }[];
  subtotal: string | number;
  desconto: string | number;
  total: string | number;
  validade: string;
  prazo: string;
  pagamento: string[];
};

export function textoWhatsApp(r: ResumoWhatsApp): string {
  const primeiroNome = r.cliente.trim().split(/\s+/)[0] ?? "";
  const linhas = [
    `Olá, ${primeiroNome}! Segue o orçamento nº ${r.numero} da INNOVAX:`,
    "",
    ...r.itens.map((i) => {
      const detalhes = [i.medidas, `${i.quantidade} ${i.quantidade > 1 ? "peças" : "peça"}`].filter(Boolean).join(", ");
      const extras = i.adicionais.length ? ` + ${i.adicionais.join(", ")}` : "";
      return `• ${i.descricao} (${detalhes})${extras}: ${reais(centavos(i.total))}`;
    }),
    "",
  ];
  if (centavos(r.desconto) > 0n) {
    linhas.push(`Subtotal: ${reais(centavos(r.subtotal))}`, `Desconto: ${reais(-centavos(r.desconto))}`);
  }
  linhas.push(
    `*Total: ${reais(centavos(r.total))}*`,
    `Validade: até ${dataBR(r.validade)}`,
    `Prazo: ${r.prazo}`,
    `Pagamento: ${r.pagamento.join("; ")}`,
    "",
    "Envio em seguida o PDF com todos os detalhes. Qualquer dúvida, estou à disposição!",
  );
  return linhas.join("\n");
}

