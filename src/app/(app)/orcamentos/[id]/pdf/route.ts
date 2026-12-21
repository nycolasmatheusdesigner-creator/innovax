import type { NextRequest } from "next/server";
import { z } from "zod";
import { obterUsuario } from "@/lib/auth";
import { type OrcamentoPdf, gerarPdfOrcamento } from "@/lib/orcamento/pdf";
import { criarClienteServidor } from "@/lib/supabase/server";

// PDF lido com a sessão do usuário (RLS: equipe). Só colunas comerciais são consultadas.
export async function GET(_req: NextRequest, ctx: RouteContext<"/orcamentos/[id]/pdf">) {
  const usuario = await obterUsuario();
  if (!usuario || usuario.perfil === "producao") return new Response("Sem permissão.", { status: 403 });
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return new Response("Orçamento inválido.", { status: 404 });

  const supabase = await criarClienteServidor();
  const [{ data: o }, { data: config }] = await Promise.all([
    supabase
      .from("orcamentos")
      .select(
        "numero, emissao, validade_ate, cliente_nome, cliente_endereco, prazo_texto, condicao, condicao_texto, observacoes, subtotal, desconto, total, desconto_pendente, " +
          "itens:orcamento_itens(ordem, descricao, unidade, largura_m, altura_m, quantidade, base, preco_unitario, total_produto, " +
          "adicionais:orcamento_item_adicionais(descricao, unidade, base, preco_unitario, total, incluso))",
      )
      .eq("id", id)
      .maybeSingle<Omit<OrcamentoPdf, "rodape" | "itens"> & { desconto_pendente: boolean; itens: (OrcamentoPdf["itens"][number] & { ordem: number })[] }>(),
    supabase.from("configuracoes").select("pdf_rodape").eq("id", 1).maybeSingle(),
  ]);
  if (!o) return new Response("Orçamento não encontrado.", { status: 404 });
  if (o.desconto_pendente) {
    return new Response("O desconto deste orçamento precisa de liberação do dono antes de gerar o PDF.", {
      status: 409,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const { desconto_pendente: _pendente, itens, ...resto } = o;
  void _pendente;
  const pdf = await gerarPdfOrcamento({
    ...resto,
    rodape: config?.pdf_rodape ?? "INNOVAX",
    itens: [...itens].sort((a, b) => a.ordem - b.ordem),
  });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="INNOVAX-ORC-${o.numero}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
