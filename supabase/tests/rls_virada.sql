-- Testes do dia da virada: pedido lançado depois com a data real da aprovação.
-- Roda dentro de uma transação que NUNCA é confirmada: nada fica gravado.
begin;

-- ------------------------------------------------------------ preparação (administrador)
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000d1', 'dono@teste.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000a1', 'atendente@teste.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000b1', 'producao@teste.invalid', 'authenticated', 'authenticated');
insert into public.usuarios (id, nome, perfil, ativo) values
  ('00000000-0000-4000-8000-0000000000d1', 'Dono Teste', 'dono', true),
  ('00000000-0000-4000-8000-0000000000a1', 'Atendente Teste', 'atendente', true),
  ('00000000-0000-4000-8000-0000000000b1', 'Produção Teste', 'producao', true);

insert into public.fornecedores (id, nome, categoria, fornece, prazo_dias_uteis) values
  ('00000000-0000-4000-8000-00000000f001', 'Inovar Teste', 'Impressão terceirizada', 'Adesivo', 2),
  ('00000000-0000-4000-8000-00000000f002', 'Expresso Teste', 'Impressão terceirizada', 'Adesivo', 3);
insert into public.produtos (id, nome, unidade, tipo) values
  ('00000000-0000-4000-8000-00000000e001', 'Adesivo Teste', 'm2', 'terceirizado');
insert into public.produto_custos (id, produto_id, fornecedor_id, custo, padrao) values
  ('00000000-0000-4000-8000-00000000a001', '00000000-0000-4000-8000-00000000e001', '00000000-0000-4000-8000-00000000f001', 30, true),
  ('00000000-0000-4000-8000-00000000a002', '00000000-0000-4000-8000-00000000e001', '00000000-0000-4000-8000-00000000f002', 55, false);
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

-- Orçamento como o servidor envia (adesivo 2,40 × 0,80 = R$ 192,00; custo Inovar R$ 72,00).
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

create function pg_temp.linha(p_fornecedor uuid, p_custo numeric) returns jsonb language sql as $$
  select jsonb_build_object('tipo', 'produto', 'produto_id', '00000000-0000-4000-8000-00000000e001', 'descricao', 'Adesivo Teste',
    'fornecedor_id', p_fornecedor, 'base', 2.4, 'unidade', 'm2', 'custo', p_custo)
$$;
grant execute on function pg_temp.linha(uuid, numeric) to service_role;

create function pg_temp.aprovacao(p_orc uuid, p_forma text) returns jsonb language sql as $$
  select jsonb_build_object(
    'versao', (select versao from public.orcamentos where id = p_orc),
    'forma_pagamento', p_forma,
    'itens', (select jsonb_agg(jsonb_build_object(
      'orcamento_item_id', i.id, 'medidas_texto', '2,40 × 0,80 m · 1 peça',
      'fornecedor_id', '00000000-0000-4000-8000-00000000f001', 'fornecedor_nome', 'Inovar Teste',
      'custo', jsonb_build_object('produto_custo_id', '00000000-0000-4000-8000-00000000a001', 'fornecedor_nome', 'Inovar Teste',
        'custo_unitario', 30, 'base_custo', 2.4, 'custo_produto', 72.00, 'custo_adicionais', 0, 'custo_total', 72.00,
        'linhas', jsonb_build_array(pg_temp.linha('00000000-0000-4000-8000-00000000f001', 72.00),
                                    pg_temp.linha(null, 5.00)))))
      from public.orcamento_itens i where i.orcamento_id = p_orc))
$$;
grant execute on function pg_temp.aprovacao(uuid, text) to service_role;

-- ------------------------------------------------------------ SERVIDOR (chave secreta)
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

insert into guardado select 'o1', public.salvar_orcamento(pg_temp.orcamento(), '00000000-0000-4000-8000-0000000000a1') ->> 'id';
insert into guardado select 'o2', public.salvar_orcamento(pg_temp.orcamento(), '00000000-0000-4000-8000-0000000000a1') ->> 'id';
insert into guardado select 'o3', public.salvar_orcamento(pg_temp.orcamento(), '00000000-0000-4000-8000-0000000000a1') ->> 'id';

do $$ begin
  begin
    perform public.aprovar_orcamento(pg_temp.g('o1'), pg_temp.aprovacao(pg_temp.g('o1'), 'metade')
      || jsonb_build_object('aprovado_em', public.hoje_bahia() - 10), '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('atendente NÃO lança pedido com data anterior', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente NÃO lança pedido com data anterior', true);
  end;
  begin
    perform public.aprovar_orcamento(pg_temp.g('o1'), pg_temp.aprovacao(pg_temp.g('o1'), 'metade')
      || jsonb_build_object('aprovado_em', public.hoje_bahia() + 1), '00000000-0000-4000-8000-0000000000d1');
    insert into resultado (teste, ok) values ('data de aprovação no futuro é recusada', false);
  exception when check_violation then
    insert into resultado (teste, ok) values ('data de aprovação no futuro é recusada', true);
  end;
  begin
    perform public.aprovar_orcamento(pg_temp.g('o1'), pg_temp.aprovacao(pg_temp.g('o1'), 'metade')
      || jsonb_build_object('aprovado_em', public.hoje_bahia() - 400), '00000000-0000-4000-8000-0000000000d1');
    insert into resultado (teste, ok) values ('data de aprovação com mais de 1 ano é recusada', false);
  exception when check_violation then
    insert into resultado (teste, ok) values ('data de aprovação com mais de 1 ano é recusada', true);
  end;
end $$;
insert into resultado (teste, ok) select 'recusas não criam pedido', (select count(*) from public.pedidos) = 0;

-- Dono lança pedido aprovado há 40 dias.
insert into guardado select 'p1', public.aprovar_orcamento(pg_temp.g('o1'), pg_temp.aprovacao(pg_temp.g('o1'), 'metade')
  || jsonb_build_object('aprovado_em', public.hoje_bahia() - 40), '00000000-0000-4000-8000-0000000000d1') ->> 'id';
insert into resultado (teste, ok) select 'pedido conta no dia real da aprovação',
  public.dia_bahia(criado_em) = public.hoje_bahia() - 40 and ano = extract(year from public.hoje_bahia() - 40)
  from public.pedidos where id = pg_temp.g('p1');
insert into resultado (teste, ok) select 'histórico registra que foi lançado depois',
  exists (select 1 from public.pedido_historico where pedido_id = pg_temp.g('p1')
          and descricao like '%Cliente aprovou em ' || to_char(public.hoje_bahia() - 40, 'DD/MM/YYYY') || ' (lançado depois).');
insert into resultado (teste, ok) select 'venda NÃO entra no lucro de hoje',
  (select count(*) from public.lucros_pedidos(public.hoje_bahia(), public.hoje_bahia())) = 0
  and (select count(*) from public.lucros_pedidos(public.hoje_bahia() - 40, public.hoje_bahia() - 40)) = 1;

-- Sem data (ou data de hoje): como antes, agora mesmo. Atendente pode.
insert into guardado select 'p2', public.aprovar_orcamento(pg_temp.g('o2'), pg_temp.aprovacao(pg_temp.g('o2'), 'cartao'),
  '00000000-0000-4000-8000-0000000000a1') ->> 'id';
insert into guardado select 'p3', public.aprovar_orcamento(pg_temp.g('o3'), pg_temp.aprovacao(pg_temp.g('o3'), 'metade')
  || jsonb_build_object('aprovado_em', public.hoje_bahia()), '00000000-0000-4000-8000-0000000000a1') ->> 'id';
insert into resultado (teste, ok) select 'sem data, o pedido conta hoje (atendente)',
  count(*) = 2 and bool_and(public.dia_bahia(criado_em) = public.hoje_bahia())
  from public.pedidos where id in (pg_temp.g('p2'), pg_temp.g('p3'));
insert into resultado (teste, ok) select 'histórico normal quando é hoje',
  not exists (select 1 from public.pedido_historico where pedido_id in (pg_temp.g('p2'), pg_temp.g('p3')) and descricao like '%lançado depois%');

reset role;
select n, case when ok then 'OK' else 'FALHOU' end as resultado, teste from resultado order by n;
