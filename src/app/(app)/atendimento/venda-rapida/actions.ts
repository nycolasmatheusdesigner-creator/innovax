"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { obterUsuario } from "@/lib/auth";
import { MEIOS_PDV, QTD_MAXIMA } from "@/lib/pdv/carrinho";
import { criarClienteAdmin } from "@/lib/supabase/admin";

export type Resposta<T = undefined> = { ok: true; dados?: T } | { ok: false; erro: string };

const SEM_ACESSO = { ok: false as const, erro: "Seu perfil não opera o caixa." };
const INVALIDO = { ok: false as const, erro: "Confira os dados digitados." };

// Dono e atendente operam o caixa; produção não.
async function equipe() {
  const u = await obterUsuario();
  return u && u.perfil !== "producao" ? u : null;
}

function erroBanco(e: { code?: string; message: string }): { ok: false; erro: string } {
  if (["55000", "23514", "23505"].includes(e.code ?? "")) return { ok: false, erro: e.message };
  if (e.code === "42501" && /dono|caixa/i.test(e.message)) return { ok: false, erro: e.message };
  if (e.code === "P0002") return { ok: false, erro: "Registro não encontrado. Atualize a página." };
  if (e.code === "42501") return { ok: false, erro: "Seu perfil não tem permissão para essa ação." };
  return { ok: false, erro: "Não foi possível concluir. Tente novamente." };
}

function revalidar() {
  revalidatePath("/atendimento", "layout");
  revalidatePath("/financeiro", "layout");
  revalidatePath("/painel");
}

const centavos = z.number().int().min(0).max(99_999_999_99);
const reais = (c: number) => (c / 100).toFixed(2);

export async function abrirCaixa(fundoCentavos: number): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_ACESSO;
  const lido = centavos.safeParse(fundoCentavos);
  if (!lido.success) return { ok: false, erro: "Fundo de troco inválido." };
  const { error } = await criarClienteAdmin().rpc("abrir_caixa", { p_fundo: reais(lido.data), p_ator: u.id });
  if (error) return erroBanco(error);
  revalidar();
  return { ok: true };
}

const esquemaMov = z.object({
  tipo: z.enum(["suprimento", "sangria"]),
  valor: centavos.min(1, "Informe um valor maior que zero."),
  motivo: z.string().trim().min(1, "Informe o motivo.").max(300),
});

export async function movimentarCaixa(campos: z.input<typeof esquemaMov>): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_ACESSO;
  const lido = esquemaMov.safeParse(campos);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? INVALIDO.erro };
  const { error } = await criarClienteAdmin().rpc("movimentar_caixa", {
    p: { tipo: lido.data.tipo, valor: reais(lido.data.valor), motivo: lido.data.motivo },
    p_ator: u.id,
  });
  if (error) return erroBanco(error);
  revalidar();
  return { ok: true };
}

const esquemaVenda = z.object({
  chave: z.uuid(),
  cliente_id: z.union([z.uuid(), z.literal("")]),
  desconto: centavos,
  total: centavos.min(1),
  dinheiro_recebido: centavos.nullable(),
  itens: z
    .array(z.object({ produto_id: z.uuid(), quantidade: z.number().int().min(1).max(QTD_MAXIMA) }))
    .min(1, "Adicione um serviço.")
    .max(50),
  pagamentos: z
    .array(z.object({ meio: z.enum(MEIOS_PDV), valor: centavos.min(1), parcelas: z.number().int().min(1).max(12) }))
    .min(1, "Informe a forma de pagamento.")
    .max(4),
});

export type VendaFeita = { numero: number; total: number; troco: number; repetida: boolean };

export async function finalizarVenda(campos: z.input<typeof esquemaVenda>): Promise<Resposta<VendaFeita>> {
  const u = await equipe();
  if (!u) return SEM_ACESSO;
  const lido = esquemaVenda.safeParse(campos);
  if (!lido.success) return { ok: false, erro: lido.error.issues[0]?.message ?? INVALIDO.erro };
  const v = lido.data;
  const { data, error } = await criarClienteAdmin().rpc("finalizar_venda", {
    p: {
      chave: v.chave,
      cliente_id: v.cliente_id || null,
      desconto: reais(v.desconto),
      total: reais(v.total),
      dinheiro_recebido: v.dinheiro_recebido === null ? null : reais(v.dinheiro_recebido),
      itens: v.itens,
      pagamentos: v.pagamentos.map((p) => ({ meio: p.meio, valor: reais(p.valor), parcelas: p.meio === "credito" ? p.parcelas : 1 })),
    },
    p_ator: u.id,
  });
  if (error) return erroBanco(error);
  revalidar();
  const r = data as { numero: number; total: number; troco: number; repetida: boolean };
  return { ok: true, dados: { numero: r.numero, total: Number(r.total), troco: Number(r.troco), repetida: r.repetida } };
}

export async function cancelarVenda(id: string, motivo: string): Promise<Resposta> {
  const u = await equipe();
  if (!u) return SEM_ACESSO;
  if (!z.uuid().safeParse(id).success) return INVALIDO;
  const m = motivo.trim();
  if (!m) return { ok: false, erro: "Informe o motivo do cancelamento." };
  const { error } = await criarClienteAdmin().rpc("cancelar_venda", { p_id: id, p_motivo: m.slice(0, 300), p_ator: u.id });
  if (error) return erroBanco(error);
  revalidar();
  return { ok: true };
}

export type Fechamento = { esperado: number; contado: number; diferenca: number };

export async function fecharCaixa(contadoCentavos: number, justificativa: string): Promise<Resposta<Fechamento>> {
  const u = await equipe();
  if (!u) return SEM_ACESSO;
  const lido = centavos.safeParse(contadoCentavos);
  if (!lido.success) return { ok: false, erro: "Informe o dinheiro contado." };
  const { data, error } = await criarClienteAdmin().rpc("fechar_caixa", {
    p: { contado: reais(lido.data), justificativa: justificativa.trim().slice(0, 500) },
    p_ator: u.id,
  });
  if (error) return erroBanco(error);
  revalidar();
  const r = data as Fechamento;
  return { ok: true, dados: { esperado: Number(r.esperado), contado: Number(r.contado), diferenca: Number(r.diferenca) } };
}

