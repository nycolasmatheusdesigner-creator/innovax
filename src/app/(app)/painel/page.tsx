import type { Metadata } from "next";
import Link from "next/link";
import { Icone, type NomeIcone } from "@/components/icones";
import { exigirUsuario } from "@/lib/auth";
import { type FinanceiroMes, type Resumo, brl, margem, pct, situacaoMei } from "@/lib/financeiro/textos";
import { hojeBahia } from "@/lib/orcamento/textos";
import { tamanhoArquivo } from "@/lib/pedidos/textos";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Painel" };

async function contar(tabela: "clientes" | "fornecedores" | "produtos" | "tabelas_preco", coluna: string) {
  const supabase = await criarClienteServidor();
  const { count } = await supabase.from(tabela).select("id", { count: "exact", head: true }).eq(coluna, true);
  return count ?? 0;
}

/** Espaço usado no Storage do Supabase (só o dono vê). */
async function armazenamento() {
  const admin = criarClienteAdmin();
  const [{ data: usado }, { data: conf }] = await Promise.all([
    admin.rpc("armazenamento_usado"),
    admin.from("configuracoes").select("armazenamento_limite_mb").eq("id", 1).single(),
  ]);
  const limite = Number(conf?.armazenamento_limite_mb ?? 1024) * 1024 * 1024;
  const bytes = Number(usado ?? 0);
  return { bytes, limite, pct: limite > 0 ? Math.min(100, (bytes / limite) * 100) : 0 };
}

/** Vendido, lucro e margem de hoje, da semana e do mês; contas atrasadas e da semana (só o dono). */
async function resumoDono() {
  const admin = criarClienteAdmin();
  const hoje = hojeBahia();
  const d = new Date(`${hoje}T12:00:00Z`);
  const segunda = new Date(d);
  segunda.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  await admin.rpc("gerar_despesas_fixas", { p_competencia: hoje });
  const [dia, semana, mes] = await Promise.all([
    admin.rpc("resumo_periodo", { p_inicio: hoje, p_fim: hoje, p_com_despesas: false }),
    admin.rpc("resumo_periodo", { p_inicio: segunda.toISOString().slice(0, 10), p_fim: hoje, p_com_despesas: false }),
    admin.rpc("financeiro_mes", { p_mes: `${hoje.slice(0, 7)}-01` }),
  ]);
  if (!dia.data || !semana.data || !mes.data) return null;
  return { dia: dia.data as Resumo, semana: semana.data as Resumo, mes: mes.data as FinanceiroMes };
}

export default async function Painel({ searchParams }: PageProps<"/painel">) {
  const usuario = await exigirUsuario();
  const { acesso } = await searchParams;
  const equipe = usuario.perfil !== "producao";
  const [clientes, fornecedores, produtos, tabelas] = equipe
    ? await Promise.all([
        contar("clientes", "ativo"),
        contar("fornecedores", "ativo"),
        contar("produtos", "ativo"),
        contar("tabelas_preco", "ativa"),
      ])
    : [0, 0, 0, 0];
  const espaco = usuario.perfil === "dono" ? await armazenamento() : null;
  const fin = usuario.perfil === "dono" ? await resumoDono() : null;

  const metricas: [string, number, string, NomeIcone, string, string, string][] = [
    ["Clientes", clientes, "Clientes ativos", "Cadastros", "#f9e2ee", "#b91d60", "/cadastros/clientes"],
    ["Produtos", produtos, "Catálogo ativo", "Pedidos", "#e9e4fa", "#7050aa", "/cadastros/produtos"],
    ["Fornecedores", fornecedores, "Rede de parceiros", "Terceirizados", "#fff0df", "#a65b13", "/cadastros/fornecedores"],
    ["Tabelas de preço", tabelas, "Condições ativas", "Financeiro", "#e1f2ec", "#24734d", "/cadastros/tabelas"],
  ];
  const atalhos: [string, NomeIcone, string, string][] = [
    ["Venda rápida", "Atendimento", "Balcão: xerox, impressão, plastificação, troco e caixa.", "/atendimento/venda-rapida"],
    ["Clientes", "Cadastros", "Carteira e tabela de preço de cada cliente.", "/cadastros/clientes"],
    ["Fornecedores", "Terceirizados", "Terceirizados, prazos e condições.", "/cadastros/fornecedores"],
    ["Produtos", "Pedidos", "Catálogo, unidades e preços por tabela.", "/cadastros/produtos"],
    ["Tabelas de preço", "Financeiro", "Condições comerciais por tipo de cliente.", "/cadastros/tabelas"],
    ["Orçamentos", "Orçamentos", "Propostas com preço automático, PDF e WhatsApp.", "/orcamentos"],
    ["Pedidos", "Pedidos", "Etapas, artes, pagamentos e prazos de cada pedido.", "/pedidos"],
    ["Terceirizados", "Terceirizados", "O que foi pedido a cada fornecedor e o que está atrasado.", "/terceirizados"],
    ["Produção", "Produção", "Disponível na etapa 6.", "/producao"],
    ...(usuario.perfil === "dono"
      ? ([["Financeiro", "Financeiro", "Vendas, lucro, contas a pagar e a receber, caixa do dia.", "/financeiro"]] as [string, NomeIcone, string, string][])
      : ([["A receber", "Financeiro", "Quem está devendo, com cobrança pelo WhatsApp.", "/pedidos/receber"]] as [string, NomeIcone, string, string][])),
  ];

  return (
    <>
      {acesso === "negado" && (
        <p className="alert" role="alert">
          Seu perfil não tem acesso a essa área.
        </p>
      )}
      <div className="intro">
        <div>
          <span className="eyebrow">INNOVAX / CENTRAL DE OPERAÇÕES</span>
          <h1>Olá, {usuario.nome}!</h1>
          <p>Uma visão da rotina da gráfica, dos primeiros atendimentos aos serviços prontos para entrega.</p>
        </div>
        {equipe && (
          <div className="hero-actions">
            <Link className="primary" href="/orcamentos/novo">
              + Novo orçamento
            </Link>
            <Link className="ghost" href="/atendimento/venda-rapida">
              Venda rápida →
            </Link>
          </div>
        )}
      </div>
      {equipe && (
        <>
          <div className="dash-heading">
            <h2>Resumo dos cadastros</h2>
            <small>Hoje</small>
          </div>
          <div className="metrics">
            {metricas.map(([titulo, valor, descricao, icone, tint, tone, href]) => (
              <Link
                key={titulo}
                className="metric"
                href={href}
                style={{ "--tint": tint, "--tone": tone } as React.CSSProperties}
              >
                <Icone nome={icone} />
                <small>{titulo}</small>
                <strong>{valor}</strong>
                <span>{descricao}</span>
              </Link>
            ))}
          </div>
          <div className="dash-heading">
            <h2>Acesso rápido</h2>
            <small>Ferramentas de trabalho</small>
          </div>
          <div className="grid">
            {atalhos.map(([titulo, icone, descricao, href]) => (
              <Link key={titulo} className="tile" href={href}>
                <Icone nome={icone} />
                <strong>{titulo}</strong>
                <small>{descricao}</small>
              </Link>
            ))}
          </div>
        </>
      )}
      {fin && (
        <>
          <div className="dash-heading">
            <h2>Vendas e lucro</h2>
            <small>Só os donos veem</small>
          </div>
          <div className="metrics">
            {(
              [
                ["Hoje", fin.dia.vendido, fin.dia.lucro_pedidos, "lucro das vendas"],
                ["Nesta semana", fin.semana.vendido, fin.semana.lucro_pedidos, "lucro das vendas"],
                ["Neste mês", fin.mes.atual.vendido, fin.mes.atual.lucro, "lucro após despesas"],
              ] as const
            ).map(([titulo, vendido, lucro, rotulo]) => (
              <Link key={titulo} className="metric" href="/financeiro" style={{ "--tint": "#f9e2ee", "--tone": "#b91d60" } as React.CSSProperties}>
                <Icone nome="Financeiro" />
                <small>{titulo}</small>
                <strong style={{ fontSize: 22 }}>{brl(vendido)}</strong>
                <span>
                  {brl(lucro)} de {rotulo} · margem {pct(margem(Number(lucro), Number(vendido)))}
                </span>
              </Link>
            ))}
            <Link className="metric" href="/pedidos/receber?filtro=atrasados" style={{ "--tint": "#ffe4e6", "--tone": "#b42335" } as React.CSSProperties}>
              <Icone nome="Atendimento" />
              <small>Atrasados · a pagar na semana</small>
              <strong style={{ fontSize: 22 }}>{brl(fin.mes.receber.atrasado)}</strong>
              <span>
                {fin.mes.receber.atrasados} parcela(s) atrasada(s) · {brl(fin.mes.pagar.semana)} a pagar até domingo
                {Number(fin.mes.pagar.qtd_vencidas) > 0 ? ` · ${fin.mes.pagar.qtd_vencidas} conta(s) vencida(s)` : ""}
              </span>
            </Link>
          </div>
          {situacaoMei(Number(fin.mes.mei.vendido), Number(fin.mes.mei.limite)).alerta && (
            <p className="alert" role="alert">
              Faturamento de {fin.mes.mei.ano}: {brl(fin.mes.mei.vendido)} de {brl(fin.mes.mei.limite)} do limite do MEI (
              {pct(situacaoMei(Number(fin.mes.mei.vendido), Number(fin.mes.mei.limite)).pct)}). Fale com o contador.
            </p>
          )}
        </>
      )}
      {espaco && (
        <div className="panel">
          <h2>Armazenamento de arquivos</h2>
          <p>
            {tamanhoArquivo(espaco.bytes)} usados de {tamanhoArquivo(espaco.limite)} ({espaco.pct.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%). Artes de CorelDRAW e AI
            ocupam bastante: apague as que não forem mais necessárias.
          </p>
          <div className="pstorage" role="progressbar" aria-valuenow={Math.round(espaco.pct)} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${espaco.pct}%`, background: espaco.pct >= 85 ? "#b42335" : undefined }} />
          </div>
          {espaco.pct >= 85 && <p className="hint danger">Espaço quase no limite. Libere arquivos antigos ou aumente o plano.</p>}
        </div>
      )}
      <div className="panel">
        <h2>Seu acesso</h2>
        <p>
          {usuario.perfil === "dono"
            ? "Perfil Dono — acesso administrativo, incluindo custos e lucros."
            : usuario.perfil === "atendente"
              ? "Perfil Atendente — acesso operacional, sem custos ou lucros."
              : "Perfil Produção — acesso à fila de serviços (disponível na etapa 6)."}
        </p>
      </div>
    </>
  );
}
