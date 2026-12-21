import type { Metadata } from "next";
import { exigirDono } from "@/lib/auth";
import { mesDoParametro } from "@/lib/financeiro/textos";
import { hojeBahia } from "@/lib/orcamento/textos";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { criarClienteServidor } from "@/lib/supabase/server";
import { AbasFinanceiro } from "../abas";
import { type ContaAPagar, type DespesaAberta, type Fixa, type Movimento, TelaContas } from "./tela";

export const metadata: Metadata = { title: "Contas a pagar" };

export default async function PaginaContas({ searchParams }: PageProps<"/financeiro/contas">) {
  await exigirDono();
  const { mes, aba } = await searchParams;
  const hoje = hojeBahia();
  const inicio = mesDoParametro(mes, hoje);
  const [a, m] = inicio.split("-").map(Number);
  const fim = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  const admin = criarClienteAdmin();
  await admin.rpc("gerar_despesas_fixas", { p_competencia: hoje });
  const supabase = await criarClienteServidor();
  const { data: caixa } = await admin.from("caixa_sessoes").select("id").is("fechado_em", null).maybeSingle();
  const [contas, despesas, categorias, fixas, movimentos, conf] = await Promise.all([
    admin.rpc("contas_a_pagar"),
    supabase
      .from("despesas")
      .select("id, descricao, categoria_id, tipo, valor, competencia, vence_em, forma_prevista, observacao, fixa_id, pedido:pedidos(numero)")
      .is("cancelada_em", null)
      .order("competencia", { ascending: false })
      .limit(1000),
    supabase.from("categorias_despesa").select("id, nome").order("nome"),
    supabase.from("despesas_fixas").select("id, descricao, categoria_id, valor, dia_vencimento, forma, ativa, categoria:categorias_despesa(nome)").order("descricao"),
    admin.rpc("movimentos_caixa", { p_inicio: inicio, p_fim: fim }),
    supabase.from("configuracoes").select("socios").eq("id", 1).single(),
  ]);

  const despesasAbertas: DespesaAberta[] = (despesas.data ?? []).map(({ pedido, ...d }) => ({
    ...d,
    pedido_numero: (Array.isArray(pedido) ? pedido[0]?.numero : (pedido as { numero: string } | null)?.numero) ?? "",
  }));
  const listaFixas: Fixa[] = (fixas.data ?? []).map(({ categoria, ...f }) => ({
    ...f,
    categoria_nome: (Array.isArray(categoria) ? categoria[0]?.nome : (categoria as { nome: string } | null)?.nome) ?? "",
  }));

  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">FINANCEIRO / SOMENTE DONOS</span>
          <h1>Contas a pagar e despesas</h1>
          <p>Fornecedores, aluguel, energia, DAS e tudo o que sai. Pagamento parcial fica registrado.</p>
        </div>
      </div>
      <AbasFinanceiro />
      <TelaContas
        key={`${inicio}-${typeof aba === "string" ? aba : ""}`}
        contas={(contas.data ?? []) as ContaAPagar[]}
        despesas={despesasAbertas}
        categorias={categorias.data ?? []}
        fixas={listaFixas}
        movimentos={((movimentos.data ?? []) as Movimento[]).filter((x) => x.tipo !== "recebimento")}
        socios={conf.data?.socios ?? []}
        hoje={hoje}
        caixaAberto={Boolean(caixa)}
        mes={inicio}
        abaInicial={typeof aba === "string" ? aba : "pagar"}
      />
    </>
  );
}
