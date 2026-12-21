import type { Metadata } from "next";
import { exigirEquipe } from "@/lib/auth";
import { criarClienteServidor } from "@/lib/supabase/server";
import { FornecedoresView, type FornecedorDTO } from "./view";

export const metadata: Metadata = { title: "Fornecedores" };

export default async function PaginaFornecedores() {
  const usuario = await exigirEquipe();
  const dono = usuario.perfil === "dono";
  const supabase = await criarClienteServidor();

  const { data: fornecedores } = await supabase
    .from("fornecedores")
    .select("id, nome, whatsapp, categoria, fornece, prazo_dias_uteis, forma_pagamento, observacoes, ativo")
    .order("nome");

  // Custos só são consultados para o dono; a atendente nunca recebe esses campos.
  const custos = new Map<string, { preco_minuto_corte: number | null; frete_padrao: number | null }>();
  if (dono) {
    const { data } = await supabase.from("fornecedor_custos").select("fornecedor_id, preco_minuto_corte, frete_padrao");
    for (const c of data ?? []) custos.set(c.fornecedor_id, c);
  }

  const lista: FornecedorDTO[] = (fornecedores ?? []).map((f) => ({
    ...f,
    ...(dono ? { custos: custos.get(f.id) ?? { preco_minuto_corte: null, frete_padrao: null } } : {}),
  }));

  return <FornecedoresView fornecedores={lista} dono={dono} />;
}
