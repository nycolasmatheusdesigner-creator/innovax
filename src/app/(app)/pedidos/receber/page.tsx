import type { Metadata } from "next";
import { exigirEquipe } from "@/lib/auth";
import { hojeBahia } from "@/lib/orcamento/textos";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { AbasFinanceiro } from "../../financeiro/abas";
import { type Parcela, ListaReceber } from "./lista";

export const metadata: Metadata = { title: "A receber" };

export default async function PaginaReceber({ searchParams }: PageProps<"/pedidos/receber">) {
  const usuario = await exigirEquipe();
  const { filtro } = await searchParams;
  const hoje = hojeBahia();
  // Só dados de cobrança (cliente, valor, vencimento): nada de custo ou lucro.
  const { data } = await criarClienteAdmin().rpc("contas_receber", { p_ref: hoje });
  const parcelas: Parcela[] = ((data ?? []) as Parcela[]).map((p) => ({
    parcela_id: p.parcela_id,
    pedido_id: p.pedido_id,
    numero: p.numero,
    cliente_nome: p.cliente_nome,
    cliente_whatsapp: p.cliente_whatsapp,
    etapa: p.etapa,
    descricao: p.descricao,
    valor: p.valor,
    saldo: p.saldo,
    vence_em: p.vence_em,
    vencimento_manual: p.vencimento_manual,
    atrasado: p.atrasado,
    dias_atraso: p.dias_atraso,
  }));
  const dono = usuario.perfil === "dono";
  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">{dono ? "FINANCEIRO" : "PEDIDOS"} / CONTAS A RECEBER</span>
          <h1>A receber</h1>
          <p>Quem ainda deve, quanto e quando vence. Cobre pelo WhatsApp com a mensagem pronta.</p>
        </div>
      </div>
      {dono && <AbasFinanceiro />}
      <ListaReceber parcelas={parcelas} dono={dono} hoje={hoje} filtroInicial={filtro === "atrasados" ? "atrasados" : "todos"} />
    </>
  );
}
