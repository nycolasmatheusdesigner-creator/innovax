"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ABAS = [
  { href: "/financeiro", nome: "Painel" },
  { href: "/financeiro/contas", nome: "Contas a pagar e despesas" },
  { href: "/financeiro/caixa", nome: "Caixa do dia" },
  { href: "/pedidos/receber", nome: "A receber" },
];

export function AbasFinanceiro() {
  const rota = usePathname();
  return (
    <nav className="fabas" aria-label="Seções do financeiro">
      {ABAS.map((a) => (
        <Link key={a.href} href={a.href} aria-current={rota === a.href ? "page" : undefined}>
          {a.nome}
        </Link>
      ))}
    </nav>
  );
}
