import type { Metadata } from "next";
import { exigirEquipe } from "@/lib/auth";
import { hojeBahia } from "@/lib/orcamento/textos";
import type { StatusCompra } from "@/lib/pedidos/textos";
import { criarClienteServidor } from "@/lib/supabase/server";
import { type CompraLinha, ListaTerceirizados } from "./lista";

export const metadata: Metadata = { title: "Terceirizados" };

type Bruto = Omit<CompraLinha, "fornecedor_whatsapp" | "artes" | "valor" | "conta" | "pedido_numero" | "cliente_nome"> & {
  fornecedor: { whatsapp: string | null } | null;
  pedido: { numero: string; cliente_nome: string; etapa: string; arquivos: { id: string; nome: string; prova_aprovada: boolean; tipo: string }[] } | null;
};

export default async function PaginaTerceirizados({ searchParams }: PageProps<"/terceirizados">) {
  const usuario = await exigirEquipe();
  const { compra } = await searchParams;
  const supabase = await criarClienteServidor();
  const { data } = await supabase
    .from("compras")
    .select(
      "id, pedido_id, fornecedor_nome, status, enviado_em, prometido_para, chegou_em, problema, observacoes, criado_em, " +
        "fornecedor:fornecedores(whatsapp), pedido:pedidos(numero, cliente_nome, etapa, arquivos:pedido_arquivos(id, nome, prova_aprovada, tipo)), " +
        "itens:compra_itens(id, descricao, medidas, quantidade, base, unidade, tipo)",
    )
    .order("criado_em", { ascending: false })
    .limit(500)
    .returns<(Bruto & { status: StatusCompra })[]>();

  // Valores e contas: só o dono recebe.
  const valores = new Map<string, number | null>();
  const contas = new Map<string, CompraLinha["conta"]>();
  if (usuario.perfil === "dono") {
    const ids = (data ?? []).map((c) => c.id);
    const [{ data: custos }, { data: cs }] = await Promise.all([
      supabase.from("compra_item_custos").select("compra_id, custo").in("compra_id", ids),
      supabase.from("contas_pagar").select("id, compra_id, valor, situacao, pago_em, forma").in("compra_id", ids),
    ]);
    for (const c of custos ?? []) {
      const atual = valores.get(c.compra_id);
      valores.set(c.compra_id, c.custo === null || atual === null ? null : (atual ?? 0) + Number(c.custo));
    }
    for (const c of cs ?? []) contas.set(c.compra_id, c);
  }

  const linhas: CompraLinha[] = (data ?? []).map(({ fornecedor, pedido, ...c }) => ({
    ...c,
    pedido_numero: pedido?.numero ?? "",
    cliente_nome: pedido?.cliente_nome ?? "",
    fornecedor_whatsapp: fornecedor?.whatsapp ?? null,
    artes: (pedido?.arquivos ?? []).filter((a) => a.tipo === "arte").map(({ tipo: _t, ...a }) => (void _t, a)),
    valor: usuario.perfil === "dono" ? (valores.get(c.id) ?? null) : undefined,
    conta: usuario.perfil === "dono" ? (contas.get(c.id) ?? null) : undefined,
  }));
  return <ListaTerceirizados linhas={linhas} hoje={hojeBahia()} dono={usuario.perfil === "dono"} abrir={typeof compra === "string" ? compra : null} />;
}
