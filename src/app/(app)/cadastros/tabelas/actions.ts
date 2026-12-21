"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { obterUsuario } from "@/lib/auth";
import { type EstadoForm, falhaBanco, falhaValidacao, idOpcional, semPermissao, textoObrigatorio } from "@/lib/acoes";
import { criarClienteServidor } from "@/lib/supabase/server";

const esquema = z.object({
  id: idOpcional,
  nome: textoObrigatorio(100),
  descricao: z.string().trim().max(500, "Use no máximo 500 caracteres."),
  ativa: z.enum(["true", "false"]).transform((v) => v === "true"),
  inclui_aplicacao: z
    .literal("true")
    .optional()
    .transform((v) => v === "true"),
});

export async function salvarTabela(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const usuario = await obterUsuario();
  if (usuario?.perfil !== "dono") return semPermissao;

  const dados = esquema.safeParse(Object.fromEntries(formData));
  if (!dados.success) return falhaValidacao(dados.error);
  const { id, ...valores } = dados.data;

  const supabase = await criarClienteServidor();
  const { error } = id
    ? await supabase.from("tabelas_preco").update(valores).eq("id", id)
    : await supabase.from("tabelas_preco").insert(valores);
  if (error) return falhaBanco(error);

  revalidatePath("/cadastros", "layout");
  return { ok: true, envio: Date.now() };
}
