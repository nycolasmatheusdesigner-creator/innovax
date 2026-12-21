import type { FormaLaser } from "@/lib/calculo/laser";
import type { DadosCusto, ProdutoOrc } from "@/lib/orcamento/calculo";
import type { Condicao, Situacao, StatusOrcamento } from "@/lib/orcamento/textos";

// O que a tela de orçamento recebe. `custo` e `margem_minima_pct` só existem para o dono.
export type DadosEditor = {
  perfil: "dono" | "atendente";
  produtos: (ProdutoOrc & { ativo: boolean })[];
  tabelas: { id: string; nome: string; ativa: boolean; inclui_aplicacao: boolean }[];
  clientes: { id: string; nome: string; whatsapp: string | null; tabela_preco_id: string }[];
  config: { laser_largura_max_cm: string; laser_altura_max_cm: string; validade_padrao_dias: number; prazo_padrao_texto: string; observacoes_padrao: string };
  custo?: DadosCusto;
  margem_minima_pct?: string;
};

export type ItemInicial = {
  id: string;
  produto_id: string;
  descricao: string;
  unidade: string;
  largura_m: number | null;
  altura_m: number | null;
  quantidade: number;
  preco_unitario: number;
  com_aplicacao: boolean;
  cobrou_area_consumida: boolean | null;
  total: number;
  adicionais: { produto_id: string; descricao: string; unidade: string; base: number; preco_unitario: number; total: number; incluso: boolean }[];
  escolhas?: {
    so_area_peca?: boolean;
    custo_id?: string | null;
    aplicacao_custo_id?: string | null;
    forma_laser?: FormaLaser | null;
    minutos_corte?: string;
  };
};

export type OrcamentoInicial = {
  id: string;
  numero: string;
  versao: number;
  status: StatusOrcamento;
  situacao: Situacao;
  emissao: string;
  validade_ate: string;
  cliente_id: string;
  cliente_nome: string;
  tabela_id: string;
  tabela_nome: string;
  prazo_dias: number | null;
  prazo_texto: string;
  condicao: Condicao;
  condicao_texto: string | null;
  observacoes: string | null;
  subtotal: number;
  desconto: number;
  desconto_motivo: string | null;
  desconto_pendente: boolean;
  total: number;
  criado_por_nome: string | null;
  pedido: { id: string; numero: string } | null;
  itens: ItemInicial[];
};
