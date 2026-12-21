import type { Metadata } from "next";
import { exigirEquipe } from "@/lib/auth";
import { hojeBahia } from "@/lib/orcamento/textos";
import { listarPedidos } from "./dados";
import { ListaPedidos } from "./lista";

export const metadata: Metadata = { title: "Pedidos" };

export default async function PaginaPedidos() {
  await exigirEquipe();
  return <ListaPedidos linhas={await listarPedidos()} hoje={hojeBahia()} />;
}
