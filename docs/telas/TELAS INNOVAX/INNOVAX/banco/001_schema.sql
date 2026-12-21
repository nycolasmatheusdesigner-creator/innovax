-- INNOVAX | migração inicial proposta para PostgreSQL/Supabase.
-- Executar apenas em DEV vazio, após revisão. Dependência: auth.users (Supabase).
-- Esquema de negócio não exposto à API pública. RLS deny-by-default; configurar
-- role/policies server-only antes de habilitar o backend. Não conceder acesso ao browser.
BEGIN;
CREATE SCHEMA IF NOT EXISTS innovax;
REVOKE ALL ON SCHEMA innovax FROM PUBLIC, anon, authenticated;
SET LOCAL search_path TO innovax, public, pg_catalog;

CREATE TYPE perfil AS ENUM ('dono','atendente');
CREATE TYPE unidade AS ENUM ('m2','metro_linear','unidade','milheiro');
CREATE TYPE tipo_producao AS ENUM ('feito_na_casa','terceirizado');
CREATE TYPE etapa_producao AS ENUM ('aguardando','em_producao','acabamento','pronto');
CREATE TYPE forma_pagamento AS ENUM ('pix','dinheiro','debito','credito','boleto','transferencia','outro');
CREATE TYPE status_orcamento AS ENUM ('rascunho','enviado','aprovado','recusado','expirado','cancelado');
CREATE TYPE status_venda AS ENUM ('confirmada','cancelada');
CREATE TYPE estado_recebimento AS ENUM ('pendente_liquidacao','liquidado','cancelado');
CREATE TYPE tipo_economico AS ENUM ('adicional','custo_ja_reconhecido','ajuste_custo');
CREATE TYPE etapa_terceiro AS ENUM ('aguardando','solicitado','em_execucao','recebido','cancelado');
CREATE TYPE estado_instalacao AS ENUM ('agendada','concluida','cancelada');
CREATE TYPE tipo_caixa_movimento AS ENUM ('suprimento','sangria');
CREATE TYPE origem_venda AS ENUM ('orcamento','pdv');

CREATE TABLE colaboradores (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
  nome text NOT NULL CHECK (length(btrim(nome))>0),
  perfil perfil NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE tabelas_preco (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nome text NOT NULL CHECK (length(btrim(nome))>0),
  descricao text NOT NULL DEFAULT '',
  ativa boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX tabelas_nome_unico ON tabelas_preco(lower(btrim(nome)));
CREATE TABLE configuracao_empresa (
  id integer PRIMARY KEY DEFAULT 1 CHECK(id=1),
  nome_fantasia text NOT NULL DEFAULT 'INNOVAX',
  razao_social text,
  cpf_cnpj text,
  endereco text,
  whatsapp text,
  email text,
  logo_caminho text NOT NULL DEFAULT 'assets/logo-innovax.webp',
  tabela_balcao_id uuid REFERENCES tabelas_preco,
  validade_padrao_dias integer CHECK(validade_padrao_dias>0),
  prazo_padrao_dias integer CHECK(prazo_padrao_dias>=0),
  condicoes_pagamento text,
  timezone text NOT NULL DEFAULT 'America/Bahia'
);
CREATE TABLE clientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK (length(btrim(nome))>0),
  whatsapp text,
  cpf_cnpj text,
  endereco text,
  tabela_preco_id uuid NOT NULL REFERENCES tabelas_preco,
  origem text,
  observacoes text,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX clientes_tabela_idx ON clientes(tabela_preco_id);
CREATE INDEX clientes_nome_idx ON clientes(lower(nome));
CREATE TABLE fornecedores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK(length(btrim(nome))>0),
  whatsapp text,
  categoria text,
  fornece text NOT NULL CHECK(length(btrim(fornece))>0),
  prazo_dias_uteis integer CHECK(prazo_dias_uteis>=0),
  forma_pagamento_prevista forma_pagamento,
  observacoes text,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE produtos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK(length(btrim(nome))>0),
  unidade unidade NOT NULL,
  tipo tipo_producao NOT NULL,
  venda_rapida boolean NOT NULL DEFAULT false,
  exige_producao boolean NOT NULL DEFAULT true,
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE produto_precos (
  produto_id uuid NOT NULL REFERENCES produtos,
  tabela_id uuid NOT NULL REFERENCES tabelas_preco,
  preco numeric(14,2) NOT NULL CHECK(preco>=0),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(produto_id,tabela_id)
);
-- Custo sempre privado. NULL = não informado, zero = custo confirmado zero.
CREATE TABLE produto_fontes_custo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  produto_id uuid NOT NULL REFERENCES produtos,
  fornecedor_id uuid REFERENCES fornecedores,
  custo numeric(14,2) CHECK(custo>=0),
  padrao boolean NOT NULL DEFAULT false,
  ativa boolean NOT NULL DEFAULT true,
  UNIQUE (produto_id,id),
  CHECK(NOT padrao OR ativa)
);
CREATE UNIQUE INDEX uma_fonte_padrao ON produto_fontes_custo(produto_id) WHERE padrao;
CREATE UNIQUE INDEX fonte_fornecedor_unica ON produto_fontes_custo(produto_id,fornecedor_id) WHERE fornecedor_id IS NOT NULL;
CREATE UNIQUE INDEX fonte_interna_unica ON produto_fontes_custo(produto_id) WHERE fornecedor_id IS NULL;
CREATE TABLE adicionais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  preco_m2 numeric(14,2) CHECK(preco_m2>=0),
  custo_m2 numeric(14,2) CHECK(custo_m2>=0),
  ativo boolean NOT NULL DEFAULT true
);
CREATE TABLE produto_tabela_adicional (
  produto_id uuid NOT NULL,
  tabela_id uuid NOT NULL,
  adicional_id uuid NOT NULL REFERENCES adicionais,
  incluso boolean NOT NULL DEFAULT false,
  preco_m2_override numeric(14,2) CHECK(preco_m2_override>=0),
  PRIMARY KEY(produto_id,tabela_id,adicional_id),
  FOREIGN KEY(produto_id,tabela_id) REFERENCES produto_precos(produto_id,tabela_id)
);

CREATE TABLE orcamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  cliente_id uuid NOT NULL REFERENCES clientes,
  tabela_preco_id uuid NOT NULL REFERENCES tabelas_preco,
  cliente_nome_snapshot text NOT NULL,
  cliente_whatsapp_snapshot text,
  cliente_documento_snapshot text,
  cliente_endereco_snapshot text,
  tabela_nome_snapshot text NOT NULL,
  status status_orcamento NOT NULL DEFAULT 'rascunho',
  emissao date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Bahia')::date,
  validade_ate date NOT NULL,
  prazo_dias integer CHECK(prazo_dias>=0),
  condicoes_pagamento text,
  observacoes_comerciais text,
  observacoes_internas text,
  subtotal numeric(14,2) NOT NULL DEFAULT 0 CHECK(subtotal>=0),
  desconto numeric(14,2) NOT NULL DEFAULT 0 CHECK(desconto>=0),
  total numeric(14,2) GENERATED ALWAYS AS (subtotal-desconto) STORED,
  versao integer NOT NULL DEFAULT 1 CHECK(versao>=1),
  criado_por uuid NOT NULL REFERENCES colaboradores,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK(validade_ate>=emissao),
  CHECK(desconto<=subtotal)
);
CREATE TABLE orcamento_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  orcamento_id uuid NOT NULL REFERENCES orcamentos,
  produto_id uuid NOT NULL REFERENCES produtos,
  descricao_snapshot text NOT NULL,
  unidade unidade NOT NULL,
  largura_m numeric(14,6) CHECK(largura_m>0),
  altura_m numeric(14,6) CHECK(altura_m>0),
  quantidade integer NOT NULL CHECK(quantidade>0),
  base_comercial numeric(20,6) NOT NULL CHECK(base_comercial>0),
  preco_unitario numeric(14,2) NOT NULL CHECK(preco_unitario>=0),
  total_produto numeric(14,2) NOT NULL CHECK(total_produto>=0),
  total_adicionais numeric(14,2) NOT NULL DEFAULT 0 CHECK(total_adicionais>=0),
  desconto_rateado numeric(14,2) NOT NULL DEFAULT 0 CHECK(desconto_rateado>=0),
  total numeric(14,2) GENERATED ALWAYS AS(total_produto+total_adicionais-desconto_rateado) STORED,
  exige_producao boolean NOT NULL,
  CHECK(unidade<>'m2' OR (largura_m IS NOT NULL AND altura_m IS NOT NULL)),
  CHECK(unidade<>'metro_linear' OR largura_m IS NOT NULL),
  CHECK(desconto_rateado<=total_produto+total_adicionais),
  UNIQUE(id,produto_id)
);
CREATE INDEX orcamento_itens_quote_idx ON orcamento_itens(orcamento_id);
CREATE TABLE orcamento_item_custos (
  item_id uuid PRIMARY KEY,
  produto_id uuid NOT NULL,
  fonte_id uuid,
  fornecedor_nome_snapshot text,
  custo_unitario numeric(14,2) CHECK(custo_unitario>=0),
  custo_produto numeric(14,2) CHECK(custo_produto>=0),
  custo_adicionais numeric(14,2) CHECK(custo_adicionais>=0),
  FOREIGN KEY(item_id,produto_id) REFERENCES orcamento_itens(id,produto_id),
  FOREIGN KEY(produto_id,fonte_id) REFERENCES produto_fontes_custo(produto_id,id)
);
CREATE TABLE orcamento_item_adicionais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES orcamento_itens,
  adicional_id uuid REFERENCES adicionais,
  nome_snapshot text NOT NULL,
  base_m2 numeric(20,6) NOT NULL CHECK(base_m2>0),
  incluso boolean NOT NULL DEFAULT false,
  preco_m2 numeric(14,2) NOT NULL CHECK(preco_m2>=0),
  total numeric(14,2) NOT NULL CHECK(total>=0),
  CHECK(NOT incluso OR total=0),
  UNIQUE(item_id,adicional_id)
);

CREATE TABLE caixas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  ativo boolean NOT NULL DEFAULT true
);
CREATE TABLE caixa_sessoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  caixa_id uuid NOT NULL REFERENCES caixas,
  aberto_por uuid NOT NULL REFERENCES colaboradores,
  aberto_em timestamptz NOT NULL DEFAULT now(),
  valor_abertura numeric(14,2) NOT NULL CHECK(valor_abertura>=0),
  fechado_por uuid REFERENCES colaboradores,
  fechado_em timestamptz,
  esperado_fechamento numeric(14,2),
  contado_fechamento numeric(14,2) CHECK(contado_fechamento>=0),
  justificativa text,
  CHECK((fechado_em IS NULL AND fechado_por IS NULL AND esperado_fechamento IS NULL AND contado_fechamento IS NULL)
    OR (fechado_em IS NOT NULL AND fechado_por IS NOT NULL AND esperado_fechamento IS NOT NULL AND contado_fechamento IS NOT NULL)),
  CHECK(fechado_em IS NULL OR fechado_em>=aberto_em),
  CHECK(contado_fechamento IS NULL OR contado_fechamento=esperado_fechamento OR length(btrim(coalesce(justificativa,'')))>0)
);
CREATE UNIQUE INDEX um_caixa_aberto ON caixa_sessoes(caixa_id) WHERE fechado_em IS NULL;
CREATE TABLE caixa_movimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sessao_id uuid NOT NULL REFERENCES caixa_sessoes,
  tipo tipo_caixa_movimento NOT NULL,
  valor numeric(14,2) NOT NULL CHECK(valor>0),
  motivo text NOT NULL CHECK(length(btrim(motivo))>0),
  ator_id uuid NOT NULL REFERENCES colaboradores,
  realizado_em timestamptz NOT NULL DEFAULT now(),
  chave_idempotencia uuid NOT NULL UNIQUE
);
CREATE TABLE vendas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  origem origem_venda NOT NULL,
  orcamento_id uuid UNIQUE REFERENCES orcamentos,
  cliente_id uuid REFERENCES clientes,
  cliente_nome_snapshot text NOT NULL DEFAULT 'Consumidor final',
  tabela_id uuid NOT NULL REFERENCES tabelas_preco,
  tabela_nome_snapshot text NOT NULL,
  sessao_caixa_id uuid REFERENCES caixa_sessoes,
  status status_venda NOT NULL DEFAULT 'confirmada',
  competencia date NOT NULL DEFAULT (now() AT TIME ZONE 'America/Bahia')::date,
  subtotal numeric(14,2) NOT NULL CHECK(subtotal>0),
  desconto numeric(14,2) NOT NULL DEFAULT 0 CHECK(desconto>=0),
  motivo_desconto text,
  total numeric(14,2) GENERATED ALWAYS AS(subtotal-desconto) STORED,
  prazo_entrega date,
  criado_por uuid NOT NULL REFERENCES colaboradores,
  criado_em timestamptz NOT NULL DEFAULT now(),
  chave_idempotencia uuid NOT NULL UNIQUE,
  CHECK(desconto<subtotal),
  CHECK(desconto=0 OR length(btrim(coalesce(motivo_desconto,'')))>0),
  CHECK((origem='orcamento' AND orcamento_id IS NOT NULL AND cliente_id IS NOT NULL)
      OR (origem='pdv' AND orcamento_id IS NULL AND sessao_caixa_id IS NOT NULL))
);
CREATE INDEX vendas_competencia_idx ON vendas(competencia);
CREATE TABLE venda_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venda_id uuid NOT NULL REFERENCES vendas,
  orcamento_item_id uuid UNIQUE REFERENCES orcamento_itens,
  produto_id uuid NOT NULL REFERENCES produtos,
  descricao_snapshot text NOT NULL,
  unidade unidade NOT NULL,
  largura_m numeric(14,6) CHECK(largura_m>0),
  altura_m numeric(14,6) CHECK(altura_m>0),
  quantidade integer NOT NULL CHECK(quantidade>0),
  base_comercial numeric(20,6) NOT NULL CHECK(base_comercial>0),
  preco_unitario numeric(14,2) NOT NULL CHECK(preco_unitario>=0),
  total_produto numeric(14,2) NOT NULL CHECK(total_produto>=0),
  total_adicionais numeric(14,2) NOT NULL DEFAULT 0 CHECK(total_adicionais>=0),
  desconto_rateado numeric(14,2) NOT NULL DEFAULT 0 CHECK(desconto_rateado>=0),
  total numeric(14,2) GENERATED ALWAYS AS(total_produto+total_adicionais-desconto_rateado) STORED,
  exige_producao boolean NOT NULL DEFAULT true,
  CHECK(desconto_rateado<=total_produto+total_adicionais),
  CHECK(unidade<>'m2' OR (largura_m IS NOT NULL AND altura_m IS NOT NULL)),
  CHECK(unidade<>'metro_linear' OR largura_m IS NOT NULL),
  UNIQUE(id,produto_id)
);
CREATE INDEX venda_itens_venda_idx ON venda_itens(venda_id);
CREATE TABLE venda_item_custos (
  item_id uuid PRIMARY KEY,
  produto_id uuid NOT NULL,
  fonte_id uuid,
  fornecedor_nome_snapshot text,
  custo_unitario numeric(14,2) CHECK(custo_unitario>=0),
  custo_direto numeric(14,2) CHECK(custo_direto>=0),
  FOREIGN KEY(item_id,produto_id) REFERENCES venda_itens(id,produto_id),
  FOREIGN KEY(produto_id,fonte_id) REFERENCES produto_fontes_custo(produto_id,id)
);
CREATE TABLE venda_item_adicionais (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id uuid NOT NULL REFERENCES venda_itens,
  adicional_id uuid REFERENCES adicionais,
  nome_snapshot text NOT NULL,
  base_m2 numeric(20,6) NOT NULL CHECK(base_m2>0),
  incluso boolean NOT NULL DEFAULT false,
  preco_m2 numeric(14,2) NOT NULL CHECK(preco_m2>=0),
  total numeric(14,2) NOT NULL CHECK(total>=0),
  CHECK(NOT incluso OR total=0),
  UNIQUE(item_id,adicional_id)
);
CREATE TABLE parcelas_receber (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venda_id uuid NOT NULL REFERENCES vendas,
  numero integer NOT NULL CHECK(numero>0),
  vencimento date NOT NULL,
  valor numeric(14,2) NOT NULL CHECK(valor>0),
  UNIQUE(venda_id,numero)
);
CREATE INDEX parcelas_venc_idx ON parcelas_receber(vencimento);
CREATE TABLE contas_financeiras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE,
  tipo text NOT NULL CHECK(tipo IN ('banco','caixa','carteira','outro')),
  saldo_inicial numeric(14,2) NOT NULL DEFAULT 0,
  saldo_inicial_em date NOT NULL,
  ativa boolean NOT NULL DEFAULT true
);
CREATE TABLE recebimentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parcela_id uuid NOT NULL REFERENCES parcelas_receber,
  forma forma_pagamento NOT NULL,
  valor numeric(14,2) NOT NULL CHECK(valor>0),
  estado estado_recebimento NOT NULL DEFAULT 'pendente_liquidacao',
  conta_id uuid REFERENCES contas_financeiras,
  sessao_caixa_id uuid REFERENCES caixa_sessoes,
  valor_entregue numeric(14,2),
  troco numeric(14,2) GENERATED ALWAYS AS(CASE WHEN forma='dinheiro' THEN valor_entregue-valor ELSE NULL END) STORED,
  confirmado_em timestamptz NOT NULL DEFAULT now(),
  liquidado_em timestamptz,
  registrado_por uuid NOT NULL REFERENCES colaboradores,
  referencia_externa text,
  chave_idempotencia uuid NOT NULL UNIQUE,
  CHECK((estado='liquidado' AND liquidado_em IS NOT NULL) OR (estado<>'liquidado' AND liquidado_em IS NULL)),
  CHECK(forma<>'dinheiro' OR (valor_entregue IS NOT NULL AND valor_entregue>=valor AND sessao_caixa_id IS NOT NULL)),
  CHECK(forma='dinheiro' OR valor_entregue IS NULL)
);
CREATE INDEX recebimentos_parcela_idx ON recebimentos(parcela_id);
CREATE INDEX recebimentos_liquidacao_idx ON recebimentos(liquidado_em);
CREATE TABLE estornos_recebimento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recebimento_id uuid NOT NULL REFERENCES recebimentos,
  valor numeric(14,2) NOT NULL CHECK(valor>0),
  motivo text NOT NULL CHECK(length(btrim(motivo))>0),
  devolvido_em timestamptz, -- NULL enquanto devolução não efetivada
  conta_id uuid REFERENCES contas_financeiras,
  sessao_caixa_id uuid REFERENCES caixa_sessoes,
  criado_por uuid NOT NULL REFERENCES colaboradores,
  criado_em timestamptz NOT NULL DEFAULT now(),
  chave_idempotencia uuid NOT NULL UNIQUE
);
CREATE TABLE cancelamentos_venda (
  venda_id uuid PRIMARY KEY REFERENCES vendas,
  motivo text NOT NULL CHECK(length(btrim(motivo))>0),
  competencia date NOT NULL,
  criado_por uuid NOT NULL REFERENCES colaboradores,
  criado_em timestamptz NOT NULL DEFAULT now(),
  chave_idempotencia uuid NOT NULL UNIQUE
);
-- Cancelamento integral no MVP; estornos parciais de pagamento NÃO cancelam receita por si só.
-- Descontos/devoluções parciais comerciais futuros exigem evento econômico por item.

CREATE TABLE producao_cards (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venda_item_id uuid NOT NULL UNIQUE REFERENCES venda_itens,
  etapa etapa_producao NOT NULL DEFAULT 'aguardando',
  responsavel_id uuid REFERENCES colaboradores,
  prazo date,
  urgente boolean NOT NULL DEFAULT false,
  progresso integer NOT NULL DEFAULT 0 CHECK(progresso BETWEEN 0 AND 100),
  observacoes text,
  posicao integer NOT NULL DEFAULT 0,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  CHECK(etapa<>'pronto' OR progresso=100)
);
CREATE TABLE producao_historico (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES producao_cards,
  etapa_anterior etapa_producao,
  etapa_nova etapa_producao NOT NULL,
  progresso integer NOT NULL CHECK(progresso BETWEEN 0 AND 100),
  ator_id uuid NOT NULL REFERENCES colaboradores,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE instalacoes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  card_id uuid NOT NULL REFERENCES producao_cards,
  agendada_em timestamptz NOT NULL,
  responsavel_id uuid REFERENCES colaboradores,
  endereco text,
  status estado_instalacao NOT NULL DEFAULT 'agendada',
  observacoes text
);
CREATE INDEX instalacoes_data_idx ON instalacoes(agendada_em);
CREATE TABLE terceirizados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venda_item_id uuid NOT NULL REFERENCES venda_itens,
  fornecedor_id uuid NOT NULL REFERENCES fornecedores,
  descricao text NOT NULL,
  quantidade numeric(20,6) CHECK(quantidade>0),
  prazo date,
  enviado_em timestamptz,
  recebido_em timestamptz,
  status etapa_terceiro NOT NULL DEFAULT 'aguardando',
  observacoes text
);

CREATE TABLE despesa_categorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL UNIQUE CHECK(length(btrim(nome))>0),
  ativa boolean NOT NULL DEFAULT true
);
CREATE TABLE despesas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK(length(btrim(nome))>0),
  categoria_id uuid REFERENCES despesa_categorias,
  tipo_economico tipo_economico NOT NULL DEFAULT 'adicional',
  valor numeric(14,2) NOT NULL CHECK(valor>0),
  competencia date NOT NULL,
  vencimento date NOT NULL,
  fornecedor_id uuid REFERENCES fornecedores,
  venda_item_id uuid REFERENCES venda_itens,
  terceirizado_id uuid REFERENCES terceirizados,
  forma_prevista forma_pagamento,
  observacoes text,
  criado_por uuid NOT NULL REFERENCES colaboradores,
  criado_em timestamptz NOT NULL DEFAULT now(),
  cancelado_em timestamptz,
  CHECK(tipo_economico='adicional' OR venda_item_id IS NOT NULL)
);
CREATE INDEX despesa_competencia_idx ON despesas(competencia);
CREATE TABLE despesa_pagamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  despesa_id uuid NOT NULL REFERENCES despesas,
  forma forma_pagamento NOT NULL,
  conta_id uuid REFERENCES contas_financeiras,
  sessao_caixa_id uuid REFERENCES caixa_sessoes,
  valor numeric(14,2) NOT NULL CHECK(valor>0),
  pago_em timestamptz NOT NULL,
  criado_por uuid NOT NULL REFERENCES colaboradores,
  chave_idempotencia uuid NOT NULL UNIQUE
);
CREATE TABLE estornos_despesa_pagamento (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pagamento_id uuid NOT NULL REFERENCES despesa_pagamentos,
  valor numeric(14,2) NOT NULL CHECK(valor>0),
  motivo text NOT NULL CHECK(length(btrim(motivo))>0),
  restituido_em timestamptz NOT NULL,
  conta_id uuid REFERENCES contas_financeiras,
  sessao_caixa_id uuid REFERENCES caixa_sessoes,
  criado_por uuid NOT NULL REFERENCES colaboradores,
  chave_idempotencia uuid NOT NULL UNIQUE
);
CREATE TABLE ajustes_custo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venda_item_id uuid NOT NULL REFERENCES venda_itens,
  motivo text NOT NULL CHECK(length(btrim(motivo))>0),
  delta numeric(14,2) NOT NULL CHECK(delta<>0),
  competencia date NOT NULL,
  criado_por uuid NOT NULL REFERENCES colaboradores,
  criado_em timestamptz NOT NULL DEFAULT now()
);
-- Usar ajuste_custo para delta entre custo previsto e realizado; nunca registrar
-- o mesmo delta também como despesa adicional. Despesas tipo ajuste_custo são
-- liquidações vinculadas; a fonte econômica é ajustes_custo.
CREATE TABLE leads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL CHECK(length(btrim(nome))>0),
  empresa text,
  whatsapp text,
  origem text,
  etapa text NOT NULL DEFAULT 'novo' CHECK(etapa IN ('novo','contatado','proposta','negociacao','ganho','perdido')),
  responsavel_id uuid REFERENCES colaboradores,
  proxima_acao_em timestamptz,
  observacoes text,
  cliente_id uuid REFERENCES clientes,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE auditoria (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  ator_id uuid REFERENCES colaboradores,
  acao text NOT NULL,
  recurso text NOT NULL,
  recurso_id uuid,
  motivo text,
  detalhes jsonb NOT NULL DEFAULT '{}'::jsonb,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE idempotencia (
  chave uuid NOT NULL,
  operacao text NOT NULL,
  ator_id uuid NOT NULL REFERENCES colaboradores,
  request_hash text NOT NULL,
  recurso_id uuid,
  criado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(operacao,chave)
);

-- Defesa em profundidade: clientes web não podem ler nenhuma tabela do schema.
-- Criar políticas backend específicas após escolher a conexão server-side.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT tablename FROM pg_tables WHERE schemaname='innovax'
  LOOP
    EXECUTE format('ALTER TABLE innovax.%I ENABLE ROW LEVEL SECURITY',r.tablename);
  END LOOP;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA innovax FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA innovax FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA innovax REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA innovax REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;
COMMIT;
