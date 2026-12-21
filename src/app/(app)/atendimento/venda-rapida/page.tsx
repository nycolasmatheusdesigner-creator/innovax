import type { Metadata } from "next";
import { exigirEquipe } from "@/lib/auth";
import type { Servico } from "@/lib/pdv/carrinho";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";
import { TelaVendaRapida, type CaixaFechado, type Situacao, type VendaLista } from "./tela";

export const metadata: Metadata = { title: "Venda rápida" };

type ProdutoLido = {
  id: string;
  nome: string;
  categoria: string | null;
  precos: { tabela_id: string; preco: number }[];
  faixas: { tabela_id: string; a_partir_de: number; preco: number }[];
};

export default async function PaginaVendaRapida() {
  const usuario = await exigirEquipe();
  const supabase = await criarClienteServidor();
  const admin = criarClienteAdmin();

  // Situação do caixa e nomes de quem operou vêm pelo servidor (a atendente não lê a lista de usuários).
  const [{ data: situacao }, { data: produtos }, { data: config }, { data: clientes }, { data: tabelas }, { data: usuarios }] =
    await Promise.all([
      admin.rpc("caixa_situacao"),
      supabase
        .from("produtos")
        .select("id, nome, categoria, precos:produto_precos(tabela_id, preco), faixas:produto_faixas(tabela_id, a_partir_de, preco)")
        .eq("venda_rapida", true)
        .eq("ativo", true)
        .eq("unidade", "unidade")
        .order("nome")
        .returns<ProdutoLido[]>(),
      supabase.from("configuracoes").select("tabela_balcao_id").eq("id", 1).maybeSingle(),
      supabase.from("clientes").select("id, nome, tabela_preco_id").eq("ativo", true).order("nome"),
      supabase.from("tabelas_preco").select("id, nome"),
      admin.from("usuarios").select("id, nome"),
    ]);

  const sit = (situacao ?? { sessao: null, ultimo: null }) as Situacao;
  const nomes = new Map((usuarios ?? []).map((u) => [u.id as string, u.nome as string]));

  // Vendas: da sessão aberta; com o caixa fechado, as da última sessão.
  const { data: ultimaSessao } = sit.sessao
    ? { data: { id: sit.sessao.id } }
    : await admin.from("caixa_sessoes").select("id").order("aberto_em", { ascending: false }).limit(1).maybeSingle();
  const [{ data: vendas }, { data: fechados }] = await Promise.all([
    ultimaSessao
      ? admin
          .from("vendas_balcao")
          .select(
            "id, numero, cliente_nome, total, desconto, troco, dinheiro_recebido, criado_em, cancelada_em, cancelada_motivo, registrado_por, " +
              "itens:venda_itens(descricao, quantidade, preco_unitario, total, ordem), pagamentos:venda_pagamentos(meio, valor, parcelas)",
          )
          .eq("sessao_id", ultimaSessao.id)
          .order("numero", { ascending: false })
          .limit(60)
      : Promise.resolve({ data: [] }),
    admin
      .from("caixa_sessoes")
      .select("id, numero, aberto_em, aberto_por, fundo, fechado_em, fechado_por, esperado, contado, diferenca, justificativa")
      .not("fechado_em", "is", null)
      .order("fechado_em", { ascending: false })
      .limit(8),
  ]);

  const servicos: Servico[] = (produtos ?? []).map((p) => {
    const precos: Servico["precos"] = {};
    for (const x of p.precos) precos[x.tabela_id] = { base: Number(x.preco), faixas: [] };
    for (const f of p.faixas) {
      precos[f.tabela_id] ??= { base: null, faixas: [] };
      precos[f.tabela_id].faixas.push({ a_partir_de: f.a_partir_de, preco: Number(f.preco) });
    }
    return { id: p.id, nome: p.nome, categoria: p.categoria, precos };
  });

  const lista: VendaLista[] = ((vendas ?? []) as unknown as (Omit<VendaLista, "quem"> & { registrado_por: string })[]).map((v) => ({
    ...v,
    itens: [...v.itens].sort((a, b) => a.ordem - b.ordem),
    quem: nomes.get(v.registrado_por) ?? "—",
  }));
  const historico: CaixaFechado[] = (fechados ?? []).map((s) => ({
    id: s.id,
    numero: s.numero,
    aberto_em: s.aberto_em,
    fechado_em: s.fechado_em as string,
    aberto_por: nomes.get(s.aberto_por) ?? "—",
    fechado_por: nomes.get(s.fechado_por ?? "") ?? "—",
    fundo: Number(s.fundo),
    esperado: Number(s.esperado),
    contado: Number(s.contado),
    diferenca: Number(s.diferenca),
    justificativa: s.justificativa,
  }));

  return (
    <TelaVendaRapida
      perfil={usuario.perfil === "dono" ? "dono" : "atendente"}
      situacao={sit}
      servicos={servicos}
      tabelaBalcao={config?.tabela_balcao_id ?? null}
      tabelas={Object.fromEntries((tabelas ?? []).map((t) => [t.id, t.nome]))}
      clientes={(clientes ?? []).map((c) => ({ id: c.id, nome: c.nome, tabela: c.tabela_preco_id }))}
      vendas={lista}
      historico={historico}
      sessaoAberta={Boolean(sit.sessao)}
    />
  );
}
