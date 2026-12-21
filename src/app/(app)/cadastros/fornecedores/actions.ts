"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { obterUsuario } from "@/lib/auth";
import {
  type EstadoForm,
  decimalOpcional,
  falhaBanco,
  falhaValidacao,
  idOpcional,
  semPermissao,
  textoObrigatorio,
  textoOpcional,
} from "@/lib/acoes";
import { criarClienteServidor } from "@/lib/supabase/server";
import { CATEGORIAS, PAGAMENTOS } from "./opcoes";

const esquema = z.object({
  id: idOpcional,
  nome: textoObrigatorio(200),
  whatsapp: textoOpcional(30),
  categoria: z.enum(CATEGORIAS, "Selecione a categoria."),
  fornece: textoObrigatorio(500),
  prazo_dias_uteis: z
    .string()
    .trim()
    .transform((v) => (v === "" ? null : Number(v)))
    .pipe(z.number("Use um número inteiro de dias.").int("Use um número inteiro de dias.").min(0).max(365).nullable()),
  forma_pagamento: z
    .union([z.enum(PAGAMENTOS.map((p) => p.valor) as [string, ...string[]]), z.literal("")])
    .transform((v) => (v === "" ? null : v)),
  observacoes: textoOpcional(2000),
  ativo: z.enum(["true", "false"]).transform((v) => v === "true"),
  preco_minuto_corte: decimalOpcional(4, 100000),
  frete_padrao: decimalOpcional(2, 1000000),
});

export async function salvarFornecedor(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const usuario = await obterUsuario();
  if (usuario?.perfil !== "dono") return semPermissao;

  const dados = esquema.safeParse(Object.fromEntries(formData));
  if (!dados.success) return falhaValidacao(dados.error);

  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("salvar_fornecedor", { p: dados.data });
  if (error) return falhaBanco(error);

  revalidatePath("/cadastros", "layout");
  return { ok: true, envio: Date.now() };
}
