import type { Metadata } from "next";
import { exigirEquipe } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { TabelasView, type TabelaDTO } from "./view";

export const metadata: Metadata = { title: "Tabelas de preço" };

export default async function PaginaTabelas() {
  const usuario = await exigirEquipe();
  const supabase = await criarClienteServidor();
  const [{ data: tabelas }, { data: clientes }] = await Promise.all([
    supabase.from("tabelas_preco").select("id, nome, descricao, padrao, ativa, inclui_aplicacao").order("criado_em"),
    supabase.from("clientes").select("tabela_preco_id").eq("ativo", true),
  ]);

  const uso = new Map<string, number>();
  for (const c of clientes ?? []) uso.set(c.tabela_preco_id, (uso.get(c.tabela_preco_id) ?? 0) + 1);
  const lista: TabelaDTO[] = (tabelas ?? []).map((t) => ({ ...t, clientes: uso.get(t.id) ?? 0 }));

  return <TabelasView tabelas={lista} dono={usuario.perfil === "dono"} />;
}
