import "../cadastros/cadastros.css";
import "../orcamentos/orcamentos.css";
import "../pedidos/pedidos.css";
import "./financeiro.css";
import { exigirDono } from "@/lib/auth";

export default async function LayoutFinanceiro({ children }: LayoutProps<"/financeiro">) {
  // Cada página também confere o perfil; o layout só evita montar a casca para quem não é dono.
  await exigirDono();
  return children;
}
