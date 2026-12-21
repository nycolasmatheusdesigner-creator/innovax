import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { criarClienteServidor } from "@/lib/supabase/server";

export type Perfil = "dono" | "atendente" | "producao";

export type Usuario = {
  id: string;
  nome: string;
  perfil: Perfil;
};

// O perfil vem sempre da tabela usuarios, nunca da sessão ou da tela.
export const obterUsuario = cache(async (): Promise<Usuario | null> => {
  const supabase = await criarClienteServidor();
  const { data } = await supabase.auth.getClaims();
  const id = data?.claims?.sub;
  if (!id) return null;

  const { data: linha } = await supabase
    .from("usuarios")
    .select("id, nome, perfil, ativo")
    .eq("id", id)
    .maybeSingle();
  if (!linha || !linha.ativo) return null;
  return { id: linha.id, nome: linha.nome, perfil: linha.perfil as Perfil };
});

export async function exigirUsuario(): Promise<Usuario> {
  const usuario = await obterUsuario();
  if (!usuario) redirect("/auth/sair?motivo=sem-acesso");
  return usuario;
}

export async function exigirEquipe(): Promise<Usuario> {
  const usuario = await exigirUsuario();
  if (usuario.perfil === "producao") redirect("/painel?acesso=negado");
  return usuario;
}

export async function exigirDono(): Promise<Usuario> {
  const usuario = await exigirUsuario();
  if (usuario.perfil !== "dono") redirect("/painel?acesso=negado");
  return usuario;
}

export const ROTULO_PERFIL: Record<Perfil, string> = {
  dono: "Dono",
  atendente: "Atendente",
  producao: "Produção",
};
