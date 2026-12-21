import type { Metadata } from "next";
import { exigirEquipe } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import type { CustoProduto, ProdutoComercial, ProdutoDono } from "./tipos";
import { ProdutosView } from "./view";

export const metadata: Metadata = { title: "Produtos" };

const COLUNAS_COMERCIAIS =
  "id, nome, categoria, unidade, tipo, papel, venda_rapida, ativo, cobrar_area_consumida, margem_corte_cm, " +
  "sobreposicao_emenda_cm, usa_laser, tempo_corte_min, forma_laser_padrao, " +
  "precos:produto_precos(tabela_id, preco), larguras:produto_larguras(fornecedor_id, largura_m), " +
  "faixas:produto_faixas(tabela_id, a_partir_de, preco)";

export default async function PaginaProdutos() {
  const usuario = await exigirEquipe();
  const dono = usuario.perfil === "dono";
  const supabase = await criarClienteServidor();

  const [{ data: produtos }, { data: tabelas }, { data: fornecedores }] = await Promise.all([
    supabase.from("produtos").select(COLUNAS_COMERCIAIS).order("nome").returns<ProdutoComercial[]>(),
    supabase.from("tabelas_preco").select("id, nome, ativa").order("criado_em"),
    supabase.from("fornecedores").select("id, nome, ativa:ativo").order("nome"),
  ]);
  const comerciais = (produtos ?? []).map((p) => ({
    ...p,
    larguras: [...p.larguras].sort((a, b) => a.largura_m - b.largura_m),
    faixas: [...(p.faixas ?? [])].sort((a, b) => a.a_partir_de - b.a_partir_de),
  }));

  if (!dono) {
    return (
      <ProdutosView
        perfil="atendente"
        produtos={comerciais}
        tabelas={tabelas ?? []}
        fornecedores={fornecedores ?? []}
      />
    );
  }

  const [{ data: custos }, { data: config }] = await Promise.all([
    supabase.from("produto_custos").select("id, produto_id, fornecedor_id, custo, padrao"),
    supabase.from("configuracoes").select("margem_minima_pct").eq("id", 1).maybeSingle(),
  ]);
  const porProduto = new Map<string, CustoProduto[]>();
  for (const { produto_id, ...c } of custos ?? []) {
    porProduto.set(produto_id, [...(porProduto.get(produto_id) ?? []), c]);
  }
  const produtosDono: ProdutoDono[] = comerciais.map((p) => ({
    ...p,
    custos: (porProduto.get(p.id) ?? []).sort((a, b) => Number(b.padrao) - Number(a.padrao)),
  }));

  return (
    <ProdutosView
      perfil="dono"
      produtos={produtosDono}
      tabelas={tabelas ?? []}
      fornecedores={fornecedores ?? []}
      margemMinima={Number(config?.margem_minima_pct ?? 30)}
    />
  );
}
