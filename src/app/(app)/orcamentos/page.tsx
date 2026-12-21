import type { Metadata } from "next";
import { exigirEquipe } from "@/lib/auth";
import { type StatusOrcamento, hojeBahia, situacao } from "@/lib/orcamento/textos";
import { criarClienteServidor } from "@/lib/supabase/server";
import { ListaOrcamentos, type LinhaLista } from "./lista";

export const metadata: Metadata = { title: "Orçamentos" };

export default async function PaginaOrcamentos() {
  await exigirEquipe();
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("orcamentos")
    .select("id, numero, cliente_nome, tabela_nome, status, emissao, validade_ate, total, desconto_pendente")
    .order("criado_em", { ascending: false })
    .limit(500)
    .returns<(Omit<LinhaLista, "situacao"> & { status: StatusOrcamento })[]>();
  const hoje = hojeBahia();
  const linhas: LinhaLista[] = (data ?? []).map((o) => ({ ...o, situacao: situacao(o.status, o.validade_ate, hoje) }));
  return <ListaOrcamentos linhas={linhas} mesAtual={hoje.slice(0, 7)} />;
}
