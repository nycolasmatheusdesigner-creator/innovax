import "server-only";
import type { FormaLaser } from "@/lib/calculo/laser";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import type { Contexto, CustoOrc, DadosCusto, FornecedorOrc, Papel, ProdutoOrc, Unidade } from "./calculo";

// Carrega o catálogo do orçamento com a chave secreta (inclui custos). Quem chama decide o
// que pode sair do servidor: `paraAtendente` remove tudo que é custo.

type LinhaProduto = {
  id: string;
  nome: string;
  unidade: Unidade;
  papel: Papel;
  ativo: boolean;
  cobrar_area_consumida: boolean;
  margem_corte_cm: number;
  sobreposicao_emenda_cm: number;
  usa_laser: boolean;
  tempo_corte_min: number | null;
  forma_laser_padrao: FormaLaser | null;
  precos: { tabela_id: string; preco: number }[];
  larguras: { fornecedor_id: string | null; largura_m: number }[];
  custos: { id: string; fornecedor_id: string | null; custo: number | null; padrao: boolean; ativo: boolean }[];
};

export type TabelaOrc = { id: string; nome: string; ativa: boolean; inclui_aplicacao: boolean };
export type ClienteOrc = { id: string; nome: string; whatsapp: string | null; endereco: string | null; tabela_preco_id: string; ativo: boolean };
export type ConfigOrc = {
  laser_largura_max_cm: string;
  laser_altura_max_cm: string;
  margem_minima_pct: string;
  validade_padrao_dias: number;
  prazo_padrao_texto: string;
  observacoes_padrao: string;
  pdf_rodape: string;
};

export type Catalogo = {
  produtos: Record<string, ProdutoOrc & { ativo: boolean }>;
  tabelas: TabelaOrc[];
  clientes: ClienteOrc[];
  config: ConfigOrc;
  custo: DadosCusto;
};

const dec = (v: number | null | undefined, casas: number) => (v === null || v === undefined ? null : Number(v).toFixed(casas));

export async function carregarCatalogo(): Promise<Catalogo> {
  const admin = criarClienteAdmin();
  const [produtos, fornecedores, tabelas, clientes, config] = await Promise.all([
    admin
      .from("produtos")
      .select(
        "id, nome, unidade, papel, ativo, cobrar_area_consumida, margem_corte_cm, sobreposicao_emenda_cm, usa_laser, " +
          "tempo_corte_min, forma_laser_padrao, precos:produto_precos(tabela_id, preco), " +
          "larguras:produto_larguras(fornecedor_id, largura_m), custos:produto_custos(id, fornecedor_id, custo, padrao, ativo)",
      )
      .order("nome")
      .returns<LinhaProduto[]>(),
    admin
      .from("fornecedores")
      .select("id, nome, categoria, ativo, custos:fornecedor_custos(preco_minuto_corte, frete_padrao)")
      .returns<{ id: string; nome: string; categoria: string; ativo: boolean; custos: { preco_minuto_corte: number | null; frete_padrao: number | null } | null }[]>(),
    admin.from("tabelas_preco").select("id, nome, ativa, inclui_aplicacao").order("criado_em").returns<TabelaOrc[]>(),
    admin.from("clientes").select("id, nome, whatsapp, endereco, tabela_preco_id, ativo").order("nome").returns<ClienteOrc[]>(),
    admin
      .from("configuracoes")
      .select("laser_largura_max_cm, laser_altura_max_cm, margem_minima_pct, validade_padrao_dias, prazo_padrao_texto, observacoes_padrao, pdf_rodape")
      .eq("id", 1)
      .single(),
  ]);
  for (const r of [produtos, fornecedores, tabelas, clientes, config]) {
    if (r.error) throw new Error(`Falha ao carregar catálogo: ${r.error.message}`);
  }

  const forn: Record<string, FornecedorOrc> = {};
  for (const f of fornecedores.data ?? []) {
    forn[f.id] = {
      nome: f.nome,
      categoria: f.categoria,
      preco_minuto_corte: dec(f.custos?.preco_minuto_corte, 4),
      frete_padrao: dec(f.custos?.frete_padrao, 2),
    };
  }

  const mapa: Catalogo["produtos"] = {};
  const custo: DadosCusto = { custos: {}, larguras: {}, fornecedores: forn };
  for (const p of produtos.data ?? []) {
    const custos: CustoOrc[] = p.custos
      .filter((c) => c.ativo)
      .map((c) => ({ id: c.id, fornecedor_id: c.fornecedor_id, custo: dec(c.custo, 4), padrao: c.padrao }));
    const larguras = p.larguras.map((l) => ({ fornecedor_id: l.fornecedor_id, largura_m: Number(l.largura_m).toFixed(3) }));
    const padrao = custos.find((c) => c.padrao);
    custo.custos[p.id] = custos;
    custo.larguras[p.id] = larguras;
    mapa[p.id] = {
      id: p.id,
      nome: p.nome,
      unidade: p.unidade,
      papel: p.papel,
      ativo: p.ativo,
      cobrar_area_consumida: p.cobrar_area_consumida,
      margem_corte_cm: Number(p.margem_corte_cm).toFixed(2),
      sobreposicao_emenda_cm: Number(p.sobreposicao_emenda_cm).toFixed(2),
      usa_laser: p.usa_laser,
      tempo_corte_min: dec(p.tempo_corte_min, 2),
      forma_laser_padrao: p.forma_laser_padrao,
      precos: Object.fromEntries(p.precos.map((x) => [x.tabela_id, Number(x.preco).toFixed(2)])),
      larguras_padrao: larguras
        .filter((l) => l.fornecedor_id === null || l.fornecedor_id === (padrao?.fornecedor_id ?? null))
        .map((l) => l.largura_m),
    };
  }

  const c = config.data!;
  return {
    produtos: mapa,
    tabelas: tabelas.data ?? [],
    clientes: clientes.data ?? [],
    config: {
      laser_largura_max_cm: Number(c.laser_largura_max_cm).toFixed(2),
      laser_altura_max_cm: Number(c.laser_altura_max_cm).toFixed(2),
      margem_minima_pct: Number(c.margem_minima_pct).toFixed(2),
      validade_padrao_dias: c.validade_padrao_dias,
      prazo_padrao_texto: c.prazo_padrao_texto,
      observacoes_padrao: c.observacoes_padrao,
      pdf_rodape: c.pdf_rodape,
    },
    custo,
  };
}

/** Contexto de cálculo para uma tabela. Produtos inativos só entram se `incluirIds` pedir (orçamento antigo). */
export function montarContexto(cat: Catalogo, tabelaId: string, comCustos: boolean, incluirIds: string[] = []): Contexto | null {
  const tabela = cat.tabelas.find((t) => t.id === tabelaId);
  if (!tabela) return null;
  const produtos: Record<string, ProdutoOrc> = {};
  for (const p of Object.values(cat.produtos)) {
    if (p.ativo || incluirIds.includes(p.id)) produtos[p.id] = semAtivo(p);
  }
  return {
    produtos,
    tabela: { id: tabela.id, nome: tabela.nome, inclui_aplicacao: tabela.inclui_aplicacao },
    laser: { largura_cm: cat.config.laser_largura_max_cm, altura_cm: cat.config.laser_altura_max_cm },
    custo: comCustos ? cat.custo : undefined,
  };
}

function semAtivo(p: ProdutoOrc & { ativo: boolean }): ProdutoOrc {
  const { ativo: _ativo, ...resto } = p;
  void _ativo;
  return resto;
}
