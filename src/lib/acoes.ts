import "server-only";
import type { PostgrestError } from "@supabase/supabase-js";
import { z } from "zod";
import { normalizarDecimal } from "@/lib/dinheiro";

export type EstadoForm = {
  ok?: boolean;
  erro?: string;
  campos?: Record<string, string>;
  envio?: number;
};

export function falhaValidacao(erro: z.ZodError): EstadoForm {
  const campos: Record<string, string> = {};
  for (const issue of erro.issues) {
    const campo = issue.path.join(".");
    if (!campos[campo]) campos[campo] = issue.message;
  }
  return { erro: "Revise os campos destacados.", campos, envio: Date.now() };
}

// Mensagens do banco traduzidas; detalhes técnicos não vão para a tela.
export function falhaBanco(erro: PostgrestError): EstadoForm {
  const mensagens: Record<string, string> = {
    "23505": "Já existe um registro com esses dados (nome ou item repetido).",
    "42501": "Seu perfil não tem permissão para essa alteração.",
    P0002: "Registro não encontrado.",
    "23503": "Um item vinculado não existe mais. Atualize a página.",
  };
  const mensagem =
    mensagens[erro.code] ??
    (erro.code === "23514" && erro.message.includes("inativa") ? erro.message : undefined) ??
    "Não foi possível salvar. Confira os dados e tente novamente.";
  return { erro: mensagem, envio: Date.now() };
}

export const semPermissao: EstadoForm = { erro: "Seu perfil não tem permissão para essa alteração." };

export const textoOpcional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use no máximo ${max} caracteres.`)
    .transform((v) => (v === "" ? null : v));

export const textoObrigatorio = (max: number) =>
  z.string().trim().min(1, "Campo obrigatório.").max(max, `Use no máximo ${max} caracteres.`);

/** Decimal digitado em formato brasileiro; vazio vira null. */
export const decimalOpcional = (casas: number, maximo?: number) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const normalizado = normalizarDecimal(v, casas);
      if (normalizado === null || (maximo !== undefined && Number(normalizado) > maximo)) {
        ctx.addIssue({ code: "custom", message: "Valor inválido." });
        return z.NEVER;
      }
      return normalizado;
    });

export const decimalObrigatorio = (casas: number, maximo?: number) =>
  decimalOpcional(casas, maximo).refine((v) => v !== null, "Informe um valor.");

export const idOpcional = z
  .string()
  .trim()
  .transform((v) => (v === "" ? null : v))
  .pipe(z.uuid().nullable());
