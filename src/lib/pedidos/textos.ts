// Textos de pedidos e terceirizados (tela e WhatsApp). Nada aqui recebe custo.
import { dataBR } from "@/lib/orcamento/textos";

export type EtapaPedido = "aguardando_arte" | "arte_em_aprovacao" | "producao" | "pronto" | "instalacao" | "entregue" | "cancelado";
export type FormaPagamentoPedido = "metade" | "cartao" | "antecipado";
export type MeioRecebimento = "pix" | "dinheiro" | "debito" | "credito" | "transferencia" | "boleto" | "outro";
export type StatusCompra = "a_enviar" | "enviado" | "chegou" | "problema" | "cancelado";
export type TipoMensagem = "arte" | "pronto_retirada" | "pronto_instalacao" | "instalacao" | "entregue";

export const ETAPAS: EtapaPedido[] = ["aguardando_arte", "arte_em_aprovacao", "producao", "pronto", "instalacao", "entregue"];

export const ROTULO_ETAPA: Record<EtapaPedido, string> = {
  aguardando_arte: "Aguardando arte",
  arte_em_aprovacao: "Arte em aprovação",
  producao: "Em produção / No terceirizado",
  pronto: "Pronto",
  instalacao: "Instalação",
  entregue: "Entregue",
  cancelado: "Cancelado",
};

export const FORMAS_PAGAMENTO: { valor: FormaPagamentoPedido; rotulo: string; detalhe: string }[] = [
  { valor: "metade", rotulo: "50% agora + 50% na entrega", detalhe: "Entrada na aprovação e o restante na entrega." },
  { valor: "cartao", rotulo: "Total no cartão antes", detalhe: "Valor total no cartão antes da produção." },
  { valor: "antecipado", rotulo: "Total antecipado no Pix/dinheiro", detalhe: "Valor total pago antes da produção." },
];

export const ROTULO_FORMA_PAGAMENTO: Record<FormaPagamentoPedido, string> = {
  metade: "50% + 50% na entrega",
  cartao: "Total no cartão antes",
  antecipado: "Total antecipado (Pix/dinheiro)",
};

export const MEIOS: { valor: MeioRecebimento; rotulo: string }[] = [
  { valor: "pix", rotulo: "Pix" },
  { valor: "dinheiro", rotulo: "Dinheiro" },
  { valor: "debito", rotulo: "Cartão de débito" },
  { valor: "credito", rotulo: "Cartão de crédito" },
  { valor: "transferencia", rotulo: "Transferência" },
  { valor: "boleto", rotulo: "Boleto" },
  { valor: "outro", rotulo: "Outro" },
];
export const ROTULO_MEIO = Object.fromEntries(MEIOS.map((m) => [m.valor, m.rotulo])) as Record<MeioRecebimento, string>;

export const ROTULO_STATUS_COMPRA: Record<StatusCompra, string> = {
  a_enviar: "A enviar",
  enviado: "Enviado ao fornecedor",
  chegou: "Chegou",
  problema: "Com problema",
  cancelado: "Cancelado",
};

export const FORMAS_CONTA: { valor: string; rotulo: string }[] = [
  { valor: "pix", rotulo: "Pix" },
  { valor: "transferencia", rotulo: "Transferência" },
  { valor: "boleto", rotulo: "Boleto" },
  { valor: "dinheiro", rotulo: "Dinheiro" },
  { valor: "cartao", rotulo: "Cartão" },
  { valor: "a_combinar", rotulo: "Outra" },
];

/** Etapas possíveis do pedido (sem Instalação quando não há aplicação). */
export function etapasDo(temInstalacao: boolean): EtapaPedido[] {
  return ETAPAS.filter((e) => temInstalacao || e !== "instalacao");
}

export function proximaEtapa(atual: EtapaPedido, temInstalacao: boolean): EtapaPedido | null {
  const lista = etapasDo(temInstalacao);
  const i = lista.indexOf(atual);
  return i >= 0 && i < lista.length - 1 ? lista[i + 1] : null;
}

/** Atrasado: data prevista antes de hoje e pedido ainda não entregue nem cancelado. */
export function pedidoAtrasado(etapa: EtapaPedido, dataPrevista: string | null, hoje: string): boolean {
  return Boolean(dataPrevista && dataPrevista < hoje && etapa !== "entregue" && etapa !== "cancelado");
}

export function compraAtrasada(status: StatusCompra, prometido: string | null, hoje: string): boolean {
  return Boolean(prometido && prometido < hoje && (status === "enviado" || status === "problema"));
}

export function mensagemSugerida(etapa: EtapaPedido, temInstalacao: boolean): TipoMensagem | null {
  if (etapa === "arte_em_aprovacao") return "arte";
  if (etapa === "pronto") return temInstalacao ? "pronto_instalacao" : "pronto_retirada";
  if (etapa === "instalacao") return "instalacao";
  if (etapa === "entregue") return "entregue";
  return null;
}

export const ROTULO_MENSAGEM: Record<TipoMensagem, string> = {
  arte: "Arte para aprovação",
  pronto_retirada: "Pronto para retirada",
  pronto_instalacao: "Pronto · combinar instalação",
  instalacao: "Instalação marcada",
  entregue: "Entregue · pedir avaliação",
};

export function dataHoraBR(iso: string): string {
  const d = new Date(iso);
  const data = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Bahia", day: "2-digit", month: "2-digit", year: "numeric" }).format(d);
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Bahia", hour: "2-digit", minute: "2-digit" }).format(d);
  return `${data} às ${hora}`;
}

/** Preenche {cliente} (primeiro nome), {numero}, {data} e {valor} no modelo de mensagem. */
export function preencherMensagem(modelo: string, dados: { cliente: string; numero: string; data?: string | null; valor?: string }): string {
  const primeiroNome = dados.cliente.trim().split(/\s+/)[0] ?? "";
  return modelo
    .replaceAll("{cliente}", primeiroNome)
    .replaceAll("{numero}", dados.numero)
    .replaceAll("{data}", dados.data ?? "data a combinar")
    .replaceAll("{valor}", dados.valor ?? "");
}

export type ItemFornecedor = { descricao: string; medidas: string | null; quantidade: number; base: string | null };

/** Mensagem ao fornecedor: medidas e quantidades, sem valores. */
export function mensagemFornecedor(d: {
  fornecedor: string;
  pedido: string;
  itens: ItemFornecedor[];
  links: { nome: string; url: string }[];
  validadeLinks: string | null;
}): string {
  const linhas = [
    `Olá, ${d.fornecedor.trim().split(/\s+/)[0]}! Pedido da INNOVAX (ref. ${d.pedido}):`,
    "",
    ...d.itens.map((i) => {
      const partes = [i.medidas, `${i.quantidade} ${i.quantidade > 1 ? "peças" : "peça"}`, i.base].filter(Boolean);
      return `• ${i.descricao}: ${partes.join(" · ")}`;
    }),
  ];
  if (d.links.length) {
    linhas.push("", d.links.length > 1 ? "Arquivos:" : "Arquivo:", ...d.links.map((l) => `${l.nome}: ${l.url}`));
    if (d.validadeLinks) linhas.push(`(link válido até ${dataBR(d.validadeLinks)})`);
  }
  linhas.push("", "Pode me confirmar o prazo de entrega? Obrigado!");
  return linhas.join("\n");
}

export function tamanhoArquivo(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} GB`;
}

// Arquivos aceitos (artes e nota). SVG/HTML ficam de fora: abririam como página no navegador.
export const EXTENSOES_ARQUIVO = ["pdf", "jpg", "jpeg", "png", "webp", "gif", "tif", "tiff", "ai", "cdr", "eps", "psd", "zip", "rar", "7z", "xml"];
export const TAMANHO_MAXIMO = 50 * 1024 * 1024;

export function extensao(nome: string): string {
  const i = nome.lastIndexOf(".");
  return i >= 0 ? nome.slice(i + 1).toLowerCase() : "";
}
