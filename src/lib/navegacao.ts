import type { NomeIcone } from "@/components/icones";

export type ItemMenu = { nome: NomeIcone; href: string; grupo: "OPERAÇÃO" | "GESTÃO" | "ADMINISTRAÇÃO"; somenteDono?: boolean };

export const MENU: ItemMenu[] = [
  { nome: "Painel", href: "/painel", grupo: "OPERAÇÃO" },
  { nome: "Atendimento", href: "/atendimento", grupo: "OPERAÇÃO" },
  { nome: "Orçamentos", href: "/orcamentos", grupo: "OPERAÇÃO" },
  { nome: "Pedidos", href: "/pedidos", grupo: "OPERAÇÃO" },
  { nome: "Produção", href: "/producao", grupo: "OPERAÇÃO" },
  { nome: "Terceirizados", href: "/terceirizados", grupo: "OPERAÇÃO" },
  { nome: "Financeiro", href: "/financeiro", grupo: "GESTÃO", somenteDono: true },
  { nome: "Prospecção", href: "/prospeccao", grupo: "GESTÃO" },
];

export const SUBMENU_CADASTROS: { nome: string; href: string; somenteDono?: boolean }[] = [
  { nome: "Clientes", href: "/cadastros/clientes" },
  { nome: "Fornecedores", href: "/cadastros/fornecedores" },
  { nome: "Produtos", href: "/cadastros/produtos" },
  { nome: "Tabelas de preço", href: "/cadastros/tabelas" },
  { nome: "Configurações", href: "/cadastros/configuracoes", somenteDono: true },
];

// Módulos que aparecem no menu mas pertencem a etapas futuras.
export const MODULOS_FUTUROS: Record<string, { nome: NomeIcone; descricao: string; etapa: number; somenteDono?: boolean }> = {
  atendimento: { nome: "Atendimento", descricao: "Organize conversas e solicitações.", etapa: 7 },
  producao: { nome: "Produção", descricao: "Acompanhe etapas e prazos.", etapa: 5 },
  prospeccao: { nome: "Prospecção", descricao: "Organize oportunidades comerciais.", etapa: 6 },
};

export function tituloDaRota(pathname: string): string {
  const sub = SUBMENU_CADASTROS.find((s) => pathname.startsWith(s.href));
  if (sub) return sub.nome;
  if (pathname.startsWith("/cadastros")) return "Cadastros";
  return MENU.find((m) => pathname.startsWith(m.href))?.nome ?? "Painel";
}
