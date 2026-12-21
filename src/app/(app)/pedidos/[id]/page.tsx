import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { exigirEquipe } from "@/lib/auth";
import { hojeBahia } from "@/lib/orcamento/textos";
import { carregarPedido } from "../dados";
import { DetalhePedido } from "../detalhe";

export const metadata: Metadata = { title: "Pedido" };

export default async function PaginaPedido({ params }: PageProps<"/pedidos/[id]">) {
  const usuario = await exigirEquipe();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const pedido = await carregarPedido(id, usuario);
  if (!pedido) notFound();
  return <DetalhePedido pedido={pedido} dono={usuario.perfil === "dono"} hoje={hojeBahia()} />;
}
