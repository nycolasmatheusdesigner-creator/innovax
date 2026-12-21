// DTOs separados: ProdutoComercial vai para qualquer perfil; ProdutoDono só é montado para o dono.
export type ProdutoComercial = {
  id: string;
  nome: string;
  categoria: string | null;
  unidade: string;
  tipo: string;
  papel: string;
  venda_rapida: boolean;
  ativo: boolean;
  cobrar_area_consumida: boolean;
  margem_corte_cm: number;
  sobreposicao_emenda_cm: number;
  usa_laser: boolean;
  tempo_corte_min: number | null;
  forma_laser_padrao: string | null;
  precos: { tabela_id: string; preco: number }[];
  larguras: { fornecedor_id: string | null; largura_m: number }[];
  /** Preço por faixa de quantidade (produtos por unidade, usado na venda rápida). */
  faixas: { tabela_id: string; a_partir_de: number; preco: number }[];
};

export type CustoProduto = { id: string; fornecedor_id: string | null; custo: number | null; padrao: boolean };

export type ProdutoDono = ProdutoComercial & { custos: CustoProduto[] };

export type Referencia = { id: string; nome: string; ativa: boolean };
