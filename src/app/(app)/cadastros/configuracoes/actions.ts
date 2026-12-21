"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { obterUsuario } from "@/lib/auth";
import { type EstadoForm, decimalObrigatorio, decimalOpcional, falhaBanco, falhaValidacao, semPermissao } from "@/lib/acoes";
import { PARCELAS_CREDITO } from "@/lib/financeiro/textos";
import { criarClienteServidor } from "@/lib/supabase/server";

const esquema = z.object({
  margem_minima_pct: decimalObrigatorio(2, 100),
  laser_largura_max_cm: decimalObrigatorio(2, 10000),
  laser_altura_max_cm: decimalObrigatorio(2, 10000),
  validade_padrao_dias: z.coerce.number().int("Use um número inteiro.").min(1, "Mínimo 1 dia.").max(365, "Máximo 365 dias."),
  prazo_padrao_texto: z.string().trim().min(1, "Campo obrigatório.").max(300, "Use no máximo 300 caracteres."),
  observacoes_padrao: z.string().trim().max(2000, "Use no máximo 2000 caracteres."),
  pdf_rodape: z.string().trim().min(1, "Campo obrigatório.").max(200, "Use no máximo 200 caracteres."),
  msg_arte: z.string().trim().min(1, "Campo obrigatório.").max(1000, "Use no máximo 1000 caracteres."),
  msg_pronto_retirada: z.string().trim().min(1, "Campo obrigatório.").max(1000, "Use no máximo 1000 caracteres."),
  msg_pronto_instalacao: z.string().trim().min(1, "Campo obrigatório.").max(1000, "Use no máximo 1000 caracteres."),
  msg_instalacao: z.string().trim().min(1, "Campo obrigatório.").max(1000, "Use no máximo 1000 caracteres."),
  msg_entregue: z.string().trim().min(1, "Campo obrigatório.").max(1000, "Use no máximo 1000 caracteres."),
  armazenamento_limite_mb: z.coerce.number().int("Use um número inteiro.").min(1, "Mínimo 1 MB.").max(10000000),
  msg_cobranca: z.string().trim().min(1, "Campo obrigatório.").max(1000, "Use no máximo 1000 caracteres."),
  limite_mei: decimalObrigatorio(2, 999999999),
  tabela_balcao_id: z.uuid("Escolha a tabela de preço do balcão."),
  socios: z
    .string()
    .transform((v) => [...new Set(v.split(",").map((x) => x.trim()).filter(Boolean))])
    .pipe(z.array(z.string().max(60, "Nome de sócio com no máximo 60 letras.")).min(1, "Informe ao menos um sócio.").max(10, "No máximo 10 sócios.")),
});

const taxa = decimalOpcional(3, 100);
const esquemaTaxas = z.object({
  debito_pct: taxa,
  credito_vista_pct: taxa,
  ...Object.fromEntries(PARCELAS_CREDITO.map((n) => [`credito_${n}`, taxa])),
});

export async function salvarConfiguracoes(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const usuario = await obterUsuario();
  if (usuario?.perfil !== "dono") return semPermissao;
  const bruto = Object.fromEntries(formData);
  const dados = esquema.safeParse(bruto);
  if (!dados.success) return falhaValidacao(dados.error);
  const taxas = esquemaTaxas.safeParse(bruto);
  if (!taxas.success) return falhaValidacao(taxas.error);
  if (Number(dados.data.limite_mei) <= 0) return { erro: "O limite do MEI precisa ser maior que zero.", envio: Date.now() };
  if (Number(dados.data.laser_largura_max_cm) <= 0 || Number(dados.data.laser_altura_max_cm) <= 0) {
    return { erro: "A área da laser precisa ser maior que zero.", envio: Date.now() };
  }
  const supabase = await criarClienteServidor();
  const { error } = await supabase.from("configuracoes").update(dados.data).eq("id", 1);
  if (error) return falhaBanco(error);
  const t = taxas.data as Record<string, string | null>;
  const parcelado = Object.fromEntries(PARCELAS_CREDITO.filter((n) => t[`credito_${n}`] !== null).map((n) => [String(n), Number(t[`credito_${n}`])]));
  const { error: erroTaxas } = await supabase
    .from("taxas_maquininha")
    .update({ debito_pct: t.debito_pct, credito_vista_pct: t.credito_vista_pct, credito_parcelado: parcelado })
    .eq("id", 1);
  if (erroTaxas) return falhaBanco(erroTaxas);
  revalidatePath("/", "layout");
  return { ok: true, envio: Date.now() };
}
