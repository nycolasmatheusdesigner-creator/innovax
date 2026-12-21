"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { obterUsuario } from "@/lib/auth";
import {
  type EstadoForm,
  falhaBanco,
  falhaValidacao,
  idOpcional,
  semPermissao,
  textoObrigatorio,
  textoOpcional,
} from "@/lib/acoes";
import { criarClienteServidor } from "@/lib/supabase/server";
import { ORIGENS } from "./origens";

const esquema = z.object({
  id: idOpcional,
  nome: textoObrigatorio(200),
  whatsapp: textoOpcional(30),
  cpf_cnpj: textoOpcional(30),
  endereco: textoOpcional(300),
  tabela_preco_id: z.uuid("Selecione a tabela de preço."),
  origem: z
    .union([z.enum(ORIGENS), z.literal("")])
    .transform((v) => (v === "" ? null : v)),
  observacoes: textoOpcional(2000),
  ativo: z.enum(["true", "false"]).transform((v) => v === "true"),
});

export async function salvarCliente(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const usuario = await obterUsuario();
  if (!usuario || usuario.perfil === "producao") return semPermissao;

  const dados = esquema.safeParse(Object.fromEntries(formData));
  if (!dados.success) return falhaValidacao(dados.error);
  const { id, ...valores } = dados.data;

  const supabase = await criarClienteServidor();
  const { error } = id
    ? await supabase.from("clientes").update(valores).eq("id", id)
    : await supabase.from("clientes").insert(valores);
  if (error) return falhaBanco(error);

  revalidatePath("/cadastros", "layout");
  return { ok: true, envio: Date.now() };
}
