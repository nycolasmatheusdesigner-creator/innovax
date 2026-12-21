// Ícones do menu V4 (referencias/html/innovax-02-menu-lateral-v4.html).
const props = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.65,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export type NomeIcone =
  | "Painel"
  | "Atendimento"
  | "Orçamentos"
  | "Pedidos"
  | "Produção"
  | "Terceirizados"
  | "Financeiro"
  | "Prospecção"
  | "Cadastros";

export function Icone({ nome }: { nome: NomeIcone }) {
  switch (nome) {
    case "Painel":
      return (
        <svg {...props}>
          <rect x="3" y="3" width="7" height="7" rx="1" />
          <rect x="14" y="3" width="7" height="7" rx="1" />
          <rect x="3" y="14" width="7" height="7" rx="1" />
          <rect x="14" y="14" width="7" height="7" rx="1" />
        </svg>
      );
    case "Atendimento":
      return (
        <svg {...props}>
          <path d="M21 11a8 8 0 0 1-8 8H4l2-4a8 8 0 1 1 15-4Z" />
        </svg>
      );
    case "Orçamentos":
      return (
        <svg {...props}>
          <rect x="5" y="3" width="14" height="18" rx="2" />
          <path d="M8 7h8M8 11h8M8 15h4" />
        </svg>
      );
    case "Pedidos":
      return (
        <svg {...props}>
          <path d="M4 7h16l-1 14H5L4 7ZM8 7V5a4 4 0 0 1 8 0v2" />
        </svg>
      );
    case "Produção":
      return (
        <svg {...props}>
          <rect x="3" y="4" width="18" height="16" rx="2" />
          <path d="M9 4v16M15 4v16M5 8h2M11 8h2M17 8h2" />
        </svg>
      );
    case "Terceirizados":
      return (
        <svg {...props}>
          <path d="m3 7 9-4 9 4v10l-9 4-9-4V7Zm0 0 9 4 9-4M12 11v10" />
        </svg>
      );
    case "Financeiro":
      return (
        <svg {...props}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case "Prospecção":
      return (
        <svg {...props}>
          <circle cx="10" cy="8" r="4" />
          <path d="M3 21v-3a7 7 0 0 1 14 0v3M19 7v6M16 10h6" />
        </svg>
      );
    case "Cadastros":
      return (
        <svg {...props}>
          <rect x="4" y="3" width="16" height="18" rx="2" />
          <circle cx="12" cy="9" r="2" />
          <path d="M8 16a4 4 0 0 1 8 0" />
        </svg>
      );
  }
}
