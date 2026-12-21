-- Testes do financeiro (etapa 4): contas, lucro, caixa e permissões.
-- Roda dentro de uma transação que NUNCA é confirmada: nada fica gravado.
begin;

-- ------------------------------------------------------------ preparação (administrador)
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000d1', 'dono@teste.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000a1', 'atendente@teste.invalid', 'authenticated', 'authenticated');
insert into public.usuarios (id, nome, perfil, ativo) values
  ('00000000-0000-4000-8000-0000000000d1', 'Dono Teste', 'dono', true),
  ('00000000-0000-4000-8000-0000000000a1', 'Atendente Teste', 'atendente', true);

insert into public.fornecedores (id, nome, categoria, fornece, prazo_dias_uteis) values
  ('00000000-0000-4000-8000-00000000f001', 'Inovar Teste', 'Impressão terceirizada', 'Adesivo', 2);
insert into public.produtos (id, nome, unidade, tipo) values
  ('00000000-0000-4000-8000-00000000e001', 'Adesivo Teste', 'm2', 'terceirizado');
insert into public.produto_custos (id, produto_id, fornecedor_id, custo, padrao) values
  ('00000000-0000-4000-8000-00000000a001', '00000000-0000-4000-8000-00000000e001', '00000000-0000-4000-8000-00000000f001', 30, true);
insert into public.clientes (id, nome, tabela_preco_id, criado_por)
  select '00000000-0000-4000-8000-00000000c001', 'Cliente Teste', id, '00000000-0000-4000-8000-0000000000a1'
  from public.tabelas_preco where nome = 'Cliente final sem aplicação';

create temp table resultado (n serial, teste text, ok boolean);
grant all on resultado to authenticated, anon, service_role;
grant usage on sequence resultado_n_seq to authenticated, anon, service_role;
create temp table guardado (chave text primary key, valor text);
grant all on guardado to authenticated, anon, service_role;

create function pg_temp.g(p text) returns uuid language sql as $$ select valor::uuid from guardado where chave = p $$;
grant execute on function pg_temp.g(text) to service_role, authenticated, anon;
-- Executa um comando e diz se ele falhou com o código esperado.
create function pg_temp.falha(p_sql text, p_estado text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return sqlstate = p_estado;
end $$;
grant execute on function pg_temp.falha(text, text) to service_role, authenticated, anon;
create function pg_temp.n(p jsonb, p_chave text) returns numeric language sql as $$ select (p ->> p_chave)::numeric $$;
grant execute on function pg_temp.n(jsonb, text) to service_role;

-- Adesivo 2,40 × 0,80 = R$ 192,00; custo Inovar R$ 72,00.
create function pg_temp.orcamento() returns jsonb language sql as $$
  select jsonb_build_object(
    'cliente_id', '00000000-0000-4000-8000-00000000c001', 'cliente_nome', 'Cliente Teste',
    'tabela_id', (select id from public.tabelas_preco where nome = 'Cliente final sem aplicação'),
    'tabela_nome', 'Cliente final sem aplicação',
    'validade_dias', 7, 'prazo_dias', 5, 'prazo_texto', 'Até 5 dias úteis.', 'condicao', 'padrao',
    'subtotal', 192.00, 'desconto', 0, 'desconto_pendente', false,
    'itens', jsonb_build_array(jsonb_build_object(
      'produto_id', '00000000-0000-4000-8000-00000000e001', 'descricao', 'Adesivo Teste', 'unidade', 'm2',
      'largura_m', 2.4, 'altura_m', 0.8, 'quantidade', 1, 'base', 2.4, 'area_pecas', 1.92, 'area_consumida', 2.4,
      'bobina_m', 1.0, 'faixas', 1, 'cobrou_area_consumida', true,
      'preco_unitario', 80.00, 'total_produto', 192.00, 'total_adicionais', 0, 'desconto_rateado', 0,
      'custo', jsonb_build_object('custo_total', 72.00))))
$$;
grant execute on function pg_temp.orcamento() to service_role;

create function pg_temp.aprovacao(p_orc uuid) returns jsonb language sql as $$
  select jsonb_build_object(
    'versao', (select versao from public.orcamentos where id = p_orc),
    'forma_pagamento', 'metade',
    'itens', (select jsonb_agg(jsonb_build_object(
      'orcamento_item_id', i.id, 'medidas_texto', '2,40 × 0,80 m · 1 peça',
      'fornecedor_id', '00000000-0000-4000-8000-00000000f001', 'fornecedor_nome', 'Inovar Teste',
      'custo', jsonb_build_object('produto_custo_id', '00000000-0000-4000-8000-00000000a001', 'fornecedor_nome', 'Inovar Teste',
        'custo_unitario', 30, 'base_custo', 2.4, 'custo_produto', 72.00, 'custo_adicionais', 0, 'custo_total', 72.00,
        'linhas', jsonb_build_array(jsonb_build_object('tipo', 'produto', 'produto_id', '00000000-0000-4000-8000-00000000e001',
          'descricao', 'Adesivo Teste', 'fornecedor_id', '00000000-0000-4000-8000-00000000f001', 'base', 2.4, 'unidade', 'm2', 'custo', 72.00)))))
      from public.orcamento_itens i where i.orcamento_id = p_orc))
$$;
grant execute on function pg_temp.aprovacao(uuid) to service_role;

-- ------------------------------------------------------------ SERVIDOR (chave secreta)
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

insert into guardado select 'o1', public.salvar_orcamento(pg_temp.orcamento(), '00000000-0000-4000-8000-0000000000a1') ->> 'id';
insert into guardado select 'o2', public.salvar_orcamento(pg_temp.orcamento(), '00000000-0000-4000-8000-0000000000a1') ->> 'id';
insert into guardado select 'p1', public.aprovar_orcamento(pg_temp.g('o1'), pg_temp.aprovacao(pg_temp.g('o1')), '00000000-0000-4000-8000-0000000000a1') ->> 'id';
insert into guardado select 'p2', public.aprovar_orcamento(pg_temp.g('o2'), pg_temp.aprovacao(pg_temp.g('o2')), '00000000-0000-4000-8000-0000000000a1') ->> 'id';

-- Configuração inicial
insert into resultado (teste, ok) select 'limite do MEI começa em R$ 81.000 e sócios Álvaro e Nycolas',
  limite_mei = 81000 and socios = array['Álvaro', 'Nycolas'] from public.configuracoes;
insert into resultado (teste, ok) select 'taxas da maquininha começam vazias',
  debito_pct is null and credito_vista_pct is null and credito_parcelado = '{}' from public.taxas_maquininha;
insert into resultado (teste, ok) select 'DAS MEI já vem como despesa fixa, valor em branco, todo dia 20',
  count(*) = 1 and bool_and(valor is null and dia_vencimento = 20 and ativa) from public.despesas_fixas where descricao = 'DAS MEI';

-- Lucro do pedido sem pagamentos: 192 − 72 = 120
insert into resultado (teste, ok) select 'lucro do pedido = vendido − custo (192 − 72 = 120)',
  pg_temp.n(public.lucro_pedido(pg_temp.g('p1')), 'lucro') = 120 and pg_temp.n(public.lucro_pedido(pg_temp.g('p1')), 'custo_itens') = 72;

-- Taxas: crédito 3x = 5%; débito sem taxa cadastrada.
update public.taxas_maquininha set credito_vista_pct = 3.5, credito_parcelado = '{"2": 4.5, "3": 5}';
select public.registrar_recebimento(pg_temp.g('p1'), '{"valor": 96, "meio": "pix"}', '00000000-0000-4000-8000-0000000000a1');
insert into guardado select 'rc', public.registrar_recebimento(pg_temp.g('p2'), '{"valor": 96, "meio": "credito", "parcelas": 3}',
  '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'crédito 3x guarda taxa de 5% (R$ 4,80) só para o dono',
  taxa_pct = 5 and taxa_valor = 4.80 from public.recebimento_taxas where recebimento_id = pg_temp.g('rc');
insert into resultado (teste, ok) select 'taxa do cartão desconta do lucro do pedido (120 − 4,80)',
  pg_temp.n(public.lucro_pedido(pg_temp.g('p2')), 'lucro') = 115.20;
insert into resultado (teste, ok) select 'Pix não gera taxa',
  not exists (select 1 from public.recebimento_taxas where pedido_id = pg_temp.g('p1'));
insert into resultado (teste, ok) select 'parcelas só no crédito (Pix fica 1x)',
  pg_temp.falha($$insert into public.pedido_recebimentos (pedido_id, valor, meio, parcelas, recebido_em, registrado_por)
    values ('$$ || pg_temp.g('p1') || $$', 1, 'pix', 3, current_date, '00000000-0000-4000-8000-0000000000a1')$$, '23514');

-- Débito sem taxa cadastrada: recebe, mas avisa.
select public.registrar_recebimento(pg_temp.g('p2'), '{"valor": 10, "meio": "debito"}', '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'débito sem taxa cadastrada fica marcado como pendente',
  (public.lucro_pedido(pg_temp.g('p2')) ->> 'taxa_pendente')::boolean;

-- FIN-02: parcela de R$ 96 vencida ontem e outra (R$ 86) a vencer amanhã.
select public.definir_vencimento_parcela((select id from public.pedido_parcelas where pedido_id = pg_temp.g('p1') and ordem = 2),
  public.hoje_bahia() - 1, '00000000-0000-4000-8000-0000000000d1');
select public.definir_vencimento_parcela((select id from public.pedido_parcelas where pedido_id = pg_temp.g('p2') and ordem = 2),
  public.hoje_bahia() + 1, '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'contas a receber: a receber 96 + 86 = 182; atrasado 96 (sem somar de novo)',
  sum(saldo) = 182 and sum(saldo) filter (where atrasado) = 96 and count(*) = 2
  from public.contas_receber(public.hoje_bahia());
insert into resultado (teste, ok) select 'saldo da parcela desconta o que já foi pago (96 − 10 = 86)',
  saldo = 86 and valor = 96 from public.contas_receber(public.hoje_bahia()) where pedido_id = pg_temp.g('p2');
insert into resultado (teste, ok) select 'entrada vence no dia da aprovação',
  public.parcela_vencimento('aprovacao', null, now(), null, null) = public.hoje_bahia();
insert into resultado (teste, ok) select 'restante vence na entrega ou na data prevista',
  public.parcela_vencimento('entrega', null, now(), null, date '2027-01-10') = date '2027-01-10'
  and public.parcela_vencimento('entrega', null, now(), now(), date '2027-01-10') = public.hoje_bahia();
insert into resultado (teste, ok) select 'atendente não muda vencimento',
  pg_temp.falha($$select public.definir_vencimento_parcela('$$ || (select id from public.pedido_parcelas where pedido_id = pg_temp.g('p1') and ordem = 2)
    || $$', null, '00000000-0000-4000-8000-0000000000a1')$$, '42501');

-- FIN-04: conta do fornecedor paga não desconta o lucro de novo; frete e ajuste sim.
insert into guardado select 'conta1', c.id from public.contas_pagar c join public.compras co on co.id = c.compra_id where co.pedido_id = pg_temp.g('p1');
select public.ajustar_conta_compra(pg_temp.g('conta1'), '{"frete": 15}', '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'frete soma na conta (72 + 15 = 87) e desconta o lucro (120 − 15 = 105)',
  (select valor from public.contas_pagar where id = pg_temp.g('conta1')) = 87
  and pg_temp.n(public.lucro_pedido(pg_temp.g('p1')), 'lucro') = 105;
insert into resultado (teste, ok) select 'ajuste sem motivo é recusado',
  pg_temp.falha($$select public.ajustar_conta_compra('$$ || pg_temp.g('conta1') || $$', '{"ajuste": 20}', '00000000-0000-4000-8000-0000000000d1')$$, '23514');
select public.ajustar_conta_compra(pg_temp.g('conta1'), '{"ajuste": 20, "ajuste_motivo": "Fornecedor cobrou R$ 92"}', '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'fornecedor cobrou +20: custo econômico vira 72 + 20 (só a diferença)',
  (select valor from public.contas_pagar where id = pg_temp.g('conta1')) = 107
  and pg_temp.n(public.lucro_pedido(pg_temp.g('p1')), 'lucro') = 85;
insert into resultado (teste, ok) select 'atendente não ajusta conta do fornecedor',
  pg_temp.falha($$select public.ajustar_conta_compra('$$ || pg_temp.g('conta1') || $$', '{"frete": 0}', '00000000-0000-4000-8000-0000000000a1')$$, '42501');
select public.marcar_conta_paga(pg_temp.g('conta1'), public.hoje_bahia(), 'pix', '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'pagar a conta do fornecedor não muda o lucro do pedido',
  pg_temp.n(public.lucro_pedido(pg_temp.g('p1')), 'lucro') = 85;
insert into resultado (teste, ok) select 'conta paga não aceita ajuste',
  pg_temp.falha($$select public.ajustar_conta_compra('$$ || pg_temp.g('conta1') || $$', '{"frete": 1}', '00000000-0000-4000-8000-0000000000d1')$$, '55000');

-- FIN-03: despesa com nome livre e categoria nova; pagamento parcial.
insert into guardado select 'd1', public.salvar_despesa(jsonb_build_object(
  'descricao', 'Manutenção da guilhotina — troca de lâmina', 'nova_categoria', 'Ferramentas', 'valor', 80,
  'competencia', public.hoje_bahia(), 'vence_em', public.hoje_bahia()), '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'despesa guarda o nome livre e cria a categoria nova',
  d.descricao = 'Manutenção da guilhotina — troca de lâmina' and c.nome = 'Ferramentas'
  from public.despesas d join public.categorias_despesa c on c.id = d.categoria_id where d.id = pg_temp.g('d1');
insert into guardado select 'pg1', public.pagar_despesa(pg_temp.g('d1'), '{"valor": 30, "forma": "dinheiro"}', '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'pagamento parcial: pagou 30 de 80, falta 50',
  pago = 30 and saldo = 50 from public.contas_a_pagar() where id = pg_temp.g('d1');
insert into resultado (teste, ok) select 'pagamento acima do que falta é recusado',
  pg_temp.falha($$select public.pagar_despesa('$$ || pg_temp.g('d1') || $$', '{"valor": 60}', '00000000-0000-4000-8000-0000000000d1')$$, '23514');
insert into resultado (teste, ok) select 'despesa com pagamento não é cancelada sem desfazer antes',
  pg_temp.falha($$select public.cancelar_despesa('$$ || pg_temp.g('d1') || $$', 'erro', '00000000-0000-4000-8000-0000000000d1')$$, '55000');
insert into resultado (teste, ok) select 'categoria repetida não duplica (ferramentas = Ferramentas)',
  public.categoria_despesa(null, ' ferramentas ') = (select categoria_id from public.despesas where id = pg_temp.g('d1'));
insert into resultado (teste, ok) select 'atendente não lança despesa',
  pg_temp.falha($$select public.salvar_despesa('{"descricao":"x","nova_categoria":"x","valor":1}', '00000000-0000-4000-8000-0000000000a1')$$, '42501');
insert into resultado (teste, ok) select 'custo ligado ao pedido exige o pedido',
  pg_temp.falha($$select public.salvar_despesa('{"descricao":"Frete extra","nova_categoria":"Frete","valor":10,"tipo":"custo_pedido"}', '00000000-0000-4000-8000-0000000000d1')$$, '23514');
select public.salvar_despesa(jsonb_build_object('descricao', 'Motoboy da entrega', 'nova_categoria', 'Frete', 'valor', 5,
  'tipo', 'custo_pedido', 'pedido_id', pg_temp.g('p1')), '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'custo extra ligado ao pedido desconta o lucro dele (85 − 5 = 80)',
  pg_temp.n(public.lucro_pedido(pg_temp.g('p1')), 'lucro') = 80;

-- Despesas fixas: DAS MEI sem valor e despesa que repete todo mês.
insert into resultado (teste, ok) select 'gerar despesas do mês cria o DAS MEI uma vez só',
  public.gerar_despesas_fixas(public.hoje_bahia()) = 1 and public.gerar_despesas_fixas(public.hoje_bahia()) = 0;
insert into guardado select 'das', id from public.despesas where descricao = 'DAS MEI';
insert into resultado (teste, ok) select 'DAS MEI do mês vence dia 20 e fica "a definir"',
  valor is null and extract(day from vence_em) = 20 from public.despesas where id = pg_temp.g('das');
insert into resultado (teste, ok) select 'despesa sem valor não pode ser paga',
  pg_temp.falha($$select public.pagar_despesa('$$ || pg_temp.g('das') || $$', '{"valor": 76}', '00000000-0000-4000-8000-0000000000d1')$$, '55000');
select public.salvar_despesa(jsonb_build_object('descricao', 'Aluguel da loja', 'nova_categoria', 'Aluguel', 'valor', 1200,
  'competencia', public.hoje_bahia(), 'repete', true, 'dia_vencimento', 5), '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select '"repete todo mês" cria a despesa fixa e a do mês',
  (select count(*) from public.despesas_fixas where descricao = 'Aluguel da loja' and valor = 1200 and dia_vencimento = 5) = 1
  and (select count(*) from public.despesas where descricao = 'Aluguel da loja') = 1;
insert into resultado (teste, ok) select 'no mês seguinte nasce o aluguel de novo (e o DAS)',
  public.gerar_despesas_fixas((date_trunc('month', public.hoje_bahia()) + interval '1 month')::date) = 2;

-- Retirada dos sócios
select public.registrar_retirada(jsonb_build_object('socio', 'Nycolas', 'valor', 500), '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'retirada só para sócio cadastrado',
  pg_temp.falha($$select public.registrar_retirada('{"socio":"Fulano","valor":10}', '00000000-0000-4000-8000-0000000000d1')$$, '23514');
insert into resultado (teste, ok) select 'atendente não registra retirada',
  pg_temp.falha($$select public.registrar_retirada('{"socio":"Nycolas","valor":10}', '00000000-0000-4000-8000-0000000000a1')$$, '42501');

-- Resumo do mês (FIN-01 com os números deste teste)
insert into guardado select 'fin', public.financeiro_mes(public.hoje_bahia())::text;
create function pg_temp.f() returns jsonb language sql as $$ select valor::jsonb from guardado where chave = 'fin' $$;
grant execute on function pg_temp.f() to service_role;
insert into resultado (teste, ok) select 'vendido no mês = 192 + 192 = 384', pg_temp.n(pg_temp.f() -> 'atual', 'vendido') = 384;
insert into resultado (teste, ok) select 'lucro dos pedidos = 80 + 115,20 = 195,20 (frete, ajuste, taxa e custo extra descontados)',
  pg_temp.n(pg_temp.f() -> 'atual', 'lucro_pedidos') = 195.20;
insert into resultado (teste, ok) select 'lucro do mês = lucro dos pedidos − despesas operacionais (195,20 − 80 − 1.200)',
  pg_temp.n(pg_temp.f() -> 'atual', 'despesas_operacionais') = 1280
  and pg_temp.n(pg_temp.f() -> 'atual', 'lucro') = 195.20 - 1280
  and pg_temp.n(pg_temp.f() -> 'atual', 'despesas_a_definir') = 1;
insert into resultado (teste, ok) select 'retirada não é despesa nem desconta lucro, mas sai do caixa',
  pg_temp.n(pg_temp.f() -> 'atual', 'retiradas') = 500 and pg_temp.n(pg_temp.f() -> 'atual', 'despesas_operacionais') = 1280;
insert into resultado (teste, ok) select 'recebido 96 + 96 + 10 = 202; entradas líquidas 202 − 4,80 de taxa',
  pg_temp.n(pg_temp.f() -> 'atual', 'recebido') = 202 and pg_temp.n(pg_temp.f() -> 'atual', 'entradas') = 197.20;
insert into resultado (teste, ok) select 'saídas = fornecedor 107 + despesa paga 30 + retirada 500 = 637',
  pg_temp.n(pg_temp.f() -> 'atual', 'saidas_fornecedores') = 107 and pg_temp.n(pg_temp.f() -> 'atual', 'saidas_despesas') = 30
  and pg_temp.n(pg_temp.f() -> 'atual', 'saidas') = 637;
insert into resultado (teste, ok) select 'a receber 182 em 2 títulos; atrasado 96',
  pg_temp.n(pg_temp.f() -> 'receber', 'total') = 182 and pg_temp.n(pg_temp.f() -> 'receber', 'titulos') = 2
  and pg_temp.n(pg_temp.f() -> 'receber', 'atrasado') = 96;
insert into resultado (teste, ok) select 'retiradas por sócio: Álvaro 0, Nycolas 500',
  pg_temp.f() -> 'retiradas' = '[{"socio": "Álvaro", "valor": 0}, {"socio": "Nycolas", "valor": 500}]'::jsonb;
insert into resultado (teste, ok) select 'limite do MEI: vendido no ano 384 de 81.000',
  pg_temp.n(pg_temp.f() -> 'mei', 'vendido') = 384 and pg_temp.n(pg_temp.f() -> 'mei', 'limite') = 81000;
insert into resultado (teste, ok) select 'fluxo de caixa com 12 meses; mês atual entra 197,20 e sai 637',
  jsonb_array_length(pg_temp.f() -> 'fluxo') = 12
  and pg_temp.n(pg_temp.f() -> 'fluxo' -> 11, 'entradas') = 197.20 and pg_temp.n(pg_temp.f() -> 'fluxo' -> 11, 'saidas') = 637;
insert into resultado (teste, ok) select 'ranking por produto e terceirizado × casa',
  pg_temp.f() -> 'produtos' -> 0 ->> 'nome' = 'Adesivo Teste' and pg_temp.n(pg_temp.f() -> 'produtos' -> 0, 'lucro') = 240
  and pg_temp.f() -> 'origem' -> 0 ->> 'origem' = 'terceirizado';
insert into resultado (teste, ok) select 'recebido por forma: Pix 96, crédito 96, débito 10',
  (select count(*) from jsonb_array_elements(pg_temp.f() -> 'formas')) = 3;
insert into resultado (teste, ok) select 'ponto de equilíbrio = despesas ÷ margem dos pedidos',
  pg_temp.n(pg_temp.f(), 'equilibrio') = round(1280 / (195.20 / 384), 2);
insert into resultado (teste, ok) select 'caixa do dia lista recebimentos, fornecedor, despesa e retirada',
  (select count(distinct tipo) from public.movimentos_caixa(public.hoje_bahia(), public.hoje_bahia())) = 4;

-- Cancelar o recebimento no cartão tira a taxa do lucro.
select public.cancelar_recebimento(pg_temp.g('rc'), 'Estorno', '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'recebimento cancelado não conta taxa nem entrada',
  pg_temp.n(public.lucro_pedido(pg_temp.g('p2')), 'taxas') = 0
  and pg_temp.n(public.resumo_periodo(public.hoje_bahia(), public.hoje_bahia(), false), 'recebido') = 106;

-- ------------------------------------------------------------ ATENDENTE
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
insert into resultado (teste, ok) select 'atendente: NÃO lê despesas, pagamentos, retiradas, taxas',
  (select count(*) from public.despesas) = 0 and (select count(*) from public.despesa_pagamentos) = 0
  and (select count(*) from public.retiradas_socios) = 0 and (select count(*) from public.taxas_maquininha) = 0
  and (select count(*) from public.recebimento_taxas) = 0 and (select count(*) from public.despesas_fixas) = 0
  and (select count(*) from public.categorias_despesa) = 0;
insert into resultado (teste, ok) select 'atendente: NÃO altera taxas da maquininha',
  pg_temp.falha('update public.taxas_maquininha set debito_pct = 0', '42501')
  or (select count(*) from public.taxas_maquininha) = 0;
insert into resultado (teste, ok) select 'atendente: NÃO executa funções do financeiro direto',
  pg_temp.falha($$select public.financeiro_mes(current_date)$$, '42501')
  and pg_temp.falha($$select public.contas_receber(current_date)$$, '42501')
  and pg_temp.falha($$select public.salvar_despesa('{}', null)$$, '42501')
  and pg_temp.falha($$select public.lucro_pedido(null)$$, '42501');
insert into resultado (teste, ok) select 'atendente: NÃO grava despesa direto na tabela',
  pg_temp.falha($$insert into public.despesas (descricao, categoria_id, valor, competencia)
    values ('x', gen_random_uuid(), 1, date_trunc('month', current_date))$$, '42501');

-- ------------------------------------------------------------ DONO
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
insert into resultado (teste, ok) select 'dono: lê despesas, retiradas e taxas',
  (select count(*) from public.despesas) >= 4 and (select count(*) from public.retiradas_socios) = 1
  and (select count(*) from public.taxas_maquininha) = 1;
update public.taxas_maquininha set debito_pct = 1.99;
insert into resultado (teste, ok) select 'dono: altera taxas da maquininha', debito_pct = 1.99 from public.taxas_maquininha;
insert into resultado (teste, ok) select 'dono: NÃO grava despesa direto (só pelo servidor)',
  pg_temp.falha($$insert into public.despesas (descricao, categoria_id, valor, competencia)
    values ('x', gen_random_uuid(), 1, date_trunc('month', current_date))$$, '42501');

reset role;
select n, case when ok then 'OK' else 'FALHOU' end as resultado, teste from resultado order by n;
