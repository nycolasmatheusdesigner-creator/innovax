import "server-only";
import type { Usuario } from "@/lib/auth";
import { carregarCatalogo } from "@/lib/orcamento/carregar";
import { hojeBahia, situacao } from "@/lib/orcamento/textos";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { DadosEditor, ItemInicial, OrcamentoInicial } from "./tipos";

/** Catálogo para a tela. Para a atendente, nenhum custo, fornecedor ou margem sai do servidor. */
export async function dadosEditor(usuario: Usuario, manter: { clienteId?: string; tabelaId?: string; produtoIds?: string[] } = {}): Promise<DadosEditor> {
  const cat = await carregarCatalogo();
  const dono = usuario.perfil === "dono";
  const produtoIds = new Set(manter.produtoIds ?? []);
  const base: DadosEditor = {
    perfil: dono ? "dono" : "atendente",
    produtos: Object.values(cat.produtos).filter((p) => p.ativo || produtoIds.has(p.id)),
    tabelas: cat.tabelas.filter((t) => t.ativa || t.id === manter.tabelaId),
    clientes: cat.clientes
      .filter((c) => c.ativo || c.id === manter.clienteId)
      .map((c) => ({ id: c.id, nome: c.nome, whatsapp: c.whatsapp, tabela_preco_id: c.tabela_preco_id })),
    config: {
      laser_largura_max_cm: cat.config.laser_largura_max_cm,
      laser_altura_max_cm: cat.config.laser_altura_max_cm,
      validade_padrao_dias: cat.config.validade_padrao_dias,
      prazo_padrao_texto: cat.config.prazo_padrao_texto,
      observacoes_padrao: cat.config.observacoes_padrao,
    },
  };
  if (!dono) return base;
  return { ...base, custo: cat.custo, margem_minima_pct: cat.config.margem_minima_pct };
}

type LinhaOrcamento = Omit<OrcamentoInicial, "situacao" | "tabela_id" | "itens" | "criado_por_nome" | "pedido"> & {
  tabela_preco_id: string;
  autor: { nome: string } | null;
  pedido: { id: string; numero: string } | { id: string; numero: string }[] | null;
  itens: (Omit<ItemInicial, "escolhas"> & { ordem: number })[];
};

/** Orçamento salvo, lido com a sessão do usuário (RLS). Escolhas de custo só para o dono. */
export async function carregarOrcamento(id: string, usuario: Usuario): Promise<OrcamentoInicial | null> {
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("orcamentos")
    .select(
      "id, numero, versao, status, emissao, validade_ate, cliente_id, cliente_nome, tabela_preco_id, tabela_nome, prazo_dias, prazo_texto, " +
        "condicao, condicao_texto, observacoes, subtotal, desconto, desconto_motivo, desconto_pendente, total, " +
        "autor:usuarios!orcamentos_criado_por_fkey(nome), pedido:pedidos(id, numero), " +
        "itens:orcamento_itens(id, ordem, produto_id, descricao, unidade, largura_m, altura_m, quantidade, preco_unitario, com_aplicacao, cobrou_area_consumida, total, " +
        "adicionais:orcamento_item_adicionais(produto_id, descricao, unidade, base, preco_unitario, total, incluso))",
    )
    .eq("id", id)
    .maybeSingle<LinhaOrcamento>();
  if (!data) return null;

  const escolhas = new Map<string, ItemInicial["escolhas"]>();
  if (usuario.perfil === "dono") {
    const { data: custos } = await supabase.from("orcamento_item_custos").select("item_id, escolhas").eq("orcamento_id", id);
    for (const c of custos ?? []) escolhas.set(c.item_id, c.escolhas as ItemInicial["escolhas"]);
  }

  const { tabela_preco_id, autor, itens, pedido, ...resto } = data;
  return {
    ...resto,
    pedido: (Array.isArray(pedido) ? pedido[0] : pedido) ?? null,
    tabela_id: tabela_preco_id,
    situacao: situacao(data.status, data.validade_ate, hojeBahia()),
    criado_por_nome: autor?.nome ?? null,
    itens: [...itens]
      .sort((a, b) => a.ordem - b.ordem)
      .map(({ ordem: _ordem, ...i }) => {
        void _ordem;
        return { ...i, escolhas: escolhas.get(i.id) };
      }),
  };
}
