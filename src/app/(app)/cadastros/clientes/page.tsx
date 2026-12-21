import type { Metadata } from "next";
import { exigirEquipe } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { ClientesView } from "./view";

export const metadata: Metadata = { title: "Clientes" };

export default async function PaginaClientes() {
  await exigirEquipe();
  const supabase = await criarClienteServidor();
  const [{ data: clientes }, { data: tabelas }] = await Promise.all([
    supabase
      .from("clientes")
      .select("id, nome, whatsapp, cpf_cnpj, endereco, tabela_preco_id, origem, observacoes, ativo")
      .order("nome"),
    supabase.from("tabelas_preco").select("id, nome, ativa").order("criado_em"),
  ]);

  return <ClientesView clientes={clientes ?? []} tabelas={tabelas ?? []} />;
}
