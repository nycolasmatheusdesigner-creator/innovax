-- Testes da venda rápida (etapa 5): caixa, vendas, troco, sangria, faixas de preço, financeiro e permissões.
-- Roda dentro de uma transação que NUNCA é confirmada: nada fica gravado.
begin;

-- ------------------------------------------------------------ preparação (administrador)
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000d1', 'dono@teste.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000a1', 'atendente@teste.invalid', 'authenticated', 'authenticated');
insert into public.usuarios (id, nome, perfil, ativo) values
  ('00000000-0000-4000-8000-0000000000d1', 'Dono Teste', 'dono', true),
  ('00000000-0000-4000-8000-0000000000a1', 'Atendente Teste', 'atendente', true);

create temp table resultado (n serial, teste text, ok boolean);
grant all on resultado to authenticated, anon, service_role;
grant usage on sequence resultado_n_seq to authenticated, anon, service_role;
create temp table guardado (chave text primary key, valor text);
grant all on guardado to authenticated, anon, service_role;

create function pg_temp.g(p text) returns uuid language sql as $$ select valor::uuid from guardado where chave = p $$;
grant execute on function pg_temp.g(text) to service_role, authenticated, anon;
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

-- Tabelas: balcão = Cliente final sem aplicação (T); Revenda (R).
insert into guardado select 'T', id from public.tabelas_preco where nome = 'Cliente final sem aplicação';
insert into guardado select 'R', id from public.tabelas_preco where nome = 'Revenda';
insert into guardado select 'xerox', id from public.produtos where nome = 'Xerox P&B';
insert into guardado select 'plast', id from public.produtos where nome = 'Plastificação A4';
insert into guardado select 'encad', id from public.produtos where nome = 'Encadernação';

-- Xerox P&B: R$ 0,50; a partir de 100 cópias, R$ 0,35; custo R$ 0,10. Na Revenda: R$ 0,30.
-- Plastificação A4: R$ 5,00; custo R$ 2,00 (sem preço na Revenda).
insert into public.produto_precos (produto_id, tabela_id, preco) values
  (pg_temp.g('xerox'), pg_temp.g('T'), 0.50), (pg_temp.g('xerox'), pg_temp.g('R'), 0.30), (pg_temp.g('plast'), pg_temp.g('T'), 5.00);
insert into public.produto_faixas (produto_id, tabela_id, a_partir_de, preco) values (pg_temp.g('xerox'), pg_temp.g('T'), 100, 0.35);
update public.produto_custos set custo = 0.10 where produto_id = pg_temp.g('xerox');
update public.produto_custos set custo = 2.00 where produto_id = pg_temp.g('plast');
insert into public.clientes (id, nome, tabela_preco_id, criado_por) values
  ('00000000-0000-4000-8000-00000000c005', 'Gráfica Parceira', pg_temp.g('R'), '00000000-0000-4000-8000-0000000000a1');

-- Pedido de R$ 192 para testar recebimento em dinheiro no balcão.
insert into public.fornecedores (id, nome, categoria, fornece, prazo_dias_uteis) values
  ('00000000-0000-4000-8000-00000000f001', 'Inovar Teste', 'Impressão terceirizada', 'Adesivo', 2);
insert into public.produtos (id, nome, unidade, tipo) values
  ('00000000-0000-4000-8000-00000000e001', 'Adesivo Teste', 'm2', 'terceirizado');
insert into public.produto_custos (id, produto_id, fornecedor_id, custo, padrao) values
  ('00000000-0000-4000-8000-00000000a001', '00000000-0000-4000-8000-00000000e001', '00000000-0000-4000-8000-00000000f001', 30, true);
insert into public.clientes (id, nome, tabela_preco_id, criado_por) values
  ('00000000-0000-4000-8000-00000000c001', 'Cliente Teste', pg_temp.g('T'), '00000000-0000-4000-8000-0000000000a1');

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

-- Monta a venda: itens [[produto, qtd]], pagamentos [[meio, valor, parcelas]] e extras (desconto, cliente, dinheiro recebido).
create function pg_temp.venda(p_chave text, p_itens jsonb, p_pags jsonb, p_extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('chave', p_chave,
    'itens', (select jsonb_agg(jsonb_build_object('produto_id', pg_temp.g(x ->> 0), 'quantidade', (x ->> 1)::integer)) from jsonb_array_elements(p_itens) x),
    'pagamentos', (select jsonb_agg(jsonb_build_object('meio', x ->> 0, 'valor', (x ->> 1)::numeric, 'parcelas', coalesce((x ->> 2)::integer, 1)))
                   from jsonb_array_elements(p_pags) x)) || p_extra
$$;
grant execute on function pg_temp.venda(text, jsonb, jsonb, jsonb) to service_role;
create function pg_temp.vender(p_chave text, p_itens jsonb, p_pags jsonb, p_extra jsonb default '{}') returns jsonb language sql as $$
  select public.finalizar_venda(pg_temp.venda(p_chave, p_itens, p_pags, p_extra), '00000000-0000-4000-8000-0000000000a1')
$$;
grant execute on function pg_temp.vender(text, jsonb, jsonb, jsonb) to service_role;
create function pg_temp.esperado() returns numeric language sql as $$
  select public.caixa_esperado(id) from public.caixa_sessoes where fechado_em is null
$$;
grant execute on function pg_temp.esperado() to service_role;

-- ------------------------------------------------------------ SERVIDOR (chave secreta)
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

insert into resultado (teste, ok) select 'serviços de balcão já cadastrados, sem preço, na venda rápida (inclui encadernação e digitalização)',
  count(*) = 7 and bool_and(p.venda_rapida and p.unidade = 'unidade' and p.ativo)
  from public.produtos p where p.nome in ('Xerox P&B', 'Xerox colorida', 'Impressão P&B', 'Impressão colorida', 'Plastificação A4',
                                          'Encadernação', 'Digitalização');
insert into resultado (teste, ok) select 'encadernação começa sem preço',
  not exists (select 1 from public.produto_precos where produto_id = pg_temp.g('encad'));
insert into resultado (teste, ok) select 'tabela do balcão começa em Cliente final sem aplicação',
  tabela_balcao_id = pg_temp.g('T') from public.configuracoes;
insert into resultado (teste, ok) select 'faixa de quantidade: 99 cópias a R$ 0,50; 100 cópias a R$ 0,35',
  public.preco_balcao(pg_temp.g('xerox'), pg_temp.g('T'), 99) = 0.50 and public.preco_balcao(pg_temp.g('xerox'), pg_temp.g('T'), 100) = 0.35
  and public.preco_balcao(pg_temp.g('xerox'), pg_temp.g('T'), 1) = 0.50;

-- PDV-01: vender com o caixa fechado.
insert into resultado (teste, ok) select 'PDV-01: venda com caixa fechado é recusada, sem criar venda',
  pg_temp.falha($$select pg_temp.vender('11111111-0000-4000-8000-000000000001', '[["plast", 5]]', '[["dinheiro", 25]]', '{"dinheiro_recebido": 50}')$$, '55000')
  and not exists (select 1 from public.vendas_balcao);

select public.abrir_caixa(100, '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'abre o caixa com fundo de troco de R$ 100 (não é venda)',
  pg_temp.esperado() = 100 and (public.resumo_periodo(public.hoje_bahia(), public.hoje_bahia(), false) ->> 'vendido')::numeric = 0;
insert into resultado (teste, ok) select 'não abre um segundo caixa ao mesmo tempo',
  pg_temp.falha($$select public.abrir_caixa(50, '00000000-0000-4000-8000-0000000000d1')$$, '55000');
insert into resultado (teste, ok) select 'fundo negativo é recusado',
  pg_temp.falha($$select public.abrir_caixa(-1, '00000000-0000-4000-8000-0000000000d1')$$, '23514');

-- PDV-02: R$ 25 em dinheiro, cliente vazio, recebe R$ 50.
insert into guardado select 'v1', pg_temp.vender('11111111-0000-4000-8000-000000000001', '[["plast", 5]]', '[["dinheiro", 25]]',
  '{"dinheiro_recebido": 50, "total": 25}') ->> 'id';
insert into resultado (teste, ok) select 'PDV-02: troco R$ 25, Consumidor final, recebimento de R$ 25, esperado R$ 125',
  v.troco = 25 and v.total = 25 and v.cliente_nome = 'Consumidor final' and v.cliente_id is null
  and (select sum(valor) from public.venda_pagamentos where venda_id = v.id) = 25 and pg_temp.esperado() = 125
  from public.vendas_balcao v where v.id = pg_temp.g('v1');
insert into resultado (teste, ok) select 'mesma venda enviada de novo (duplo clique) não duplica',
  (pg_temp.vender('11111111-0000-4000-8000-000000000001', '[["plast", 5]]', '[["dinheiro", 25]]', '{"dinheiro_recebido": 50, "total": 25}')
     ->> 'repetida')::boolean
  and (select count(*) from public.vendas_balcao) = 1 and pg_temp.esperado() = 125;
insert into resultado (teste, ok) select 'PDV-04: mesma chave com dados diferentes é recusada',
  pg_temp.falha($$select pg_temp.vender('11111111-0000-4000-8000-000000000001', '[["plast", 6]]', '[["dinheiro", 30]]', '{"dinheiro_recebido": 50}')$$, '23505')
  and (select count(*) from public.vendas_balcao) = 1;

-- PDV-03: suprimento R$ 20, sangria R$ 10, Pix R$ 40.
select public.movimentar_caixa('{"tipo": "suprimento", "valor": 20, "motivo": "Troco"}', '00000000-0000-4000-8000-0000000000a1');
select public.movimentar_caixa('{"tipo": "sangria", "valor": 10, "motivo": "Cofre"}', '00000000-0000-4000-8000-0000000000a1');
insert into guardado select 'v2', pg_temp.vender('11111111-0000-4000-8000-000000000002', '[["plast", 8]]', '[["pix", 40]]') ->> 'id';
insert into resultado (teste, ok) select 'PDV-03: esperado R$ 135 (Pix fora da gaveta)', pg_temp.esperado() = 135;
insert into resultado (teste, ok) select 'PDV-03: vendido R$ 65 e recebido R$ 65; abertura, suprimento e sangria não são receita',
  pg_temp.n(r, 'vendido') = 65 and pg_temp.n(r, 'recebido') = 65 and pg_temp.n(r, 'vendas_balcao') = 2 and pg_temp.n(r, 'saidas') = 0
  from public.resumo_periodo(public.hoje_bahia(), public.hoje_bahia(), false) r;
insert into resultado (teste, ok) select 'lucro do balcão = vendido − custo (65 − 13 × 2 = 39)',
  pg_temp.n(r, 'custo_itens') = 26 and pg_temp.n(r, 'lucro_pedidos') = 39
  from public.resumo_periodo(public.hoje_bahia(), public.hoje_bahia(), false) r;
insert into resultado (teste, ok) select 'suprimento e sangria pedem motivo',
  pg_temp.falha($$select public.movimentar_caixa('{"tipo": "suprimento", "valor": 5, "motivo": " "}', '00000000-0000-4000-8000-0000000000a1')$$, '23514');

-- Faixa de quantidade: 120 cópias a R$ 0,35 = R$ 42,00.
insert into guardado select 'v3', pg_temp.vender('11111111-0000-4000-8000-000000000003', '[["xerox", 120]]', '[["pix", 42]]') ->> 'id';
insert into resultado (teste, ok) select 'faixa: 120 cópias saem a R$ 0,35 (R$ 42,00)',
  preco_unitario = 0.35 and total = 42 from public.venda_itens where venda_id = pg_temp.g('v3');

-- Cliente da Revenda: xerox no preço da Revenda; plastificação (sem preço na Revenda) no preço do balcão.
insert into guardado select 'v5', pg_temp.vender('11111111-0000-4000-8000-000000000005', '[["xerox", 10], ["plast", 1]]', '[["pix", 8]]',
  '{"cliente_id": "00000000-0000-4000-8000-00000000c005"}') ->> 'id';
insert into resultado (teste, ok) select 'cliente cadastrado usa a tabela dele quando há preço (xerox R$ 0,30) e o balcão nos outros',
  (select preco_unitario from public.venda_itens where venda_id = pg_temp.g('v5') and produto_id = pg_temp.g('xerox')) = 0.30
  and (select tabela_id from public.venda_itens where venda_id = pg_temp.g('v5') and produto_id = pg_temp.g('plast')) = pg_temp.g('T')
  and (select cliente_nome = 'Gráfica Parceira' and total = 8 from public.vendas_balcao where id = pg_temp.g('v5'));

-- Pagamento dividido: R$ 15 = Pix 10 + dinheiro 5; cliente dá R$ 20.
insert into guardado select 'v6', pg_temp.vender('11111111-0000-4000-8000-000000000006', '[["plast", 3]]', '[["pix", 10], ["dinheiro", 5]]',
  '{"dinheiro_recebido": 20}') ->> 'id';
insert into resultado (teste, ok) select 'pagamento dividido: troco sobre a parte em dinheiro (20 − 5 = 15); só R$ 5 na gaveta',
  (select troco from public.vendas_balcao where id = pg_temp.g('v6')) = 15 and pg_temp.esperado() = 140;

-- Cartão: crédito à vista 3% sobre R$ 10.
update public.taxas_maquininha set credito_vista_pct = 3;
insert into guardado select 'v7', pg_temp.vender('11111111-0000-4000-8000-000000000007', '[["plast", 2]]', '[["credito", 10]]') ->> 'id';
insert into resultado (teste, ok) select 'crédito no balcão guarda a taxa (R$ 0,30) e desconta do lucro (10 − 4 − 0,30)',
  (select taxa_valor from public.venda_pagamento_taxas where venda_id = pg_temp.g('v7')) = 0.30
  and (select lucro from public.lucros_balcao(public.hoje_bahia(), public.hoje_bahia()) where venda_id = pg_temp.g('v7')) = 5.70;
insert into guardado select 'v9', pg_temp.vender('11111111-0000-4000-8000-000000000009', '[["xerox", 2]]', '[["debito", 1]]') ->> 'id';
insert into resultado (teste, ok) select 'débito sem taxa cadastrada fica marcado como pendente',
  (select taxa_pendente from public.lucros_balcao(public.hoje_bahia(), public.hoje_bahia()) where venda_id = pg_temp.g('v9'));

-- PDV-06: erros não deixam nada gravado.
insert into guardado select 'antes', count(*)::text || '-' || (select count(*) from public.venda_itens) from public.vendas_balcao
  on conflict do nothing;
insert into resultado (teste, ok) select 'PDV-06: dinheiro recebido menor que o total é recusado',
  pg_temp.falha($$select pg_temp.vender('11111111-0000-4000-8000-000000000010', '[["plast", 5]]', '[["dinheiro", 25]]', '{"dinheiro_recebido": 10}')$$, '23514');
insert into resultado (teste, ok) select 'PDV-06: sangria acima do dinheiro na gaveta é recusada',
  pg_temp.falha($$select public.movimentar_caixa('{"tipo": "sangria", "valor": 1000, "motivo": "x"}', '00000000-0000-4000-8000-0000000000a1')$$, '23514');
insert into resultado (teste, ok) select 'PDV-06: desconto igual ao subtotal é recusado',
  pg_temp.falha($$select pg_temp.vender('11111111-0000-4000-8000-000000000011', '[["plast", 5]]', '[["pix", 0.01]]', '{"desconto": 25}')$$, '23514');
insert into resultado (teste, ok) select 'pagamentos que não somam o total são recusados',
  pg_temp.falha($$select pg_temp.vender('11111111-0000-4000-8000-000000000012', '[["plast", 5]]', '[["pix", 20]]')$$, '23514');
insert into resultado (teste, ok) select 'serviço sem preço é recusado',
  pg_temp.falha($$select pg_temp.vender('11111111-0000-4000-8000-000000000013', '[["encad", 1]]', '[["pix", 8]]')$$, '23514');
insert into resultado (teste, ok) select 'total diferente do que a tela mostrou é recusado (preço mudou)',
  pg_temp.falha($$select pg_temp.vender('11111111-0000-4000-8000-000000000014', '[["plast", 1]]', '[["pix", 5]]', '{"total": 4}')$$, '23514');
insert into resultado (teste, ok) select 'PDV-06: nenhuma venda ou item órfão depois dos erros',
  (select count(*)::text || '-' || (select count(*) from public.venda_itens) from public.vendas_balcao) = (select valor from guardado where chave = 'antes')
  and not exists (select 1 from public.venda_itens i where not exists (select 1 from public.vendas_balcao v where v.id = i.venda_id));
insert into guardado select 'v8', pg_temp.vender('11111111-0000-4000-8000-000000000008', '[["plast", 2]]', '[["pix", 9]]', '{"desconto": 1}') ->> 'id';
insert into resultado (teste, ok) select 'desconto válido: R$ 10 − R$ 1 = R$ 9',
  subtotal = 10 and desconto = 1 and total = 9 from public.vendas_balcao where id = pg_temp.g('v8');

-- Dinheiro de pedido recebido no balcão entra na gaveta; Pix não.
insert into guardado select 'o1', public.salvar_orcamento(pg_temp.orcamento(), '00000000-0000-4000-8000-0000000000a1') ->> 'id';
insert into guardado select 'p1', public.aprovar_orcamento(pg_temp.g('o1'), pg_temp.aprovacao(pg_temp.g('o1')), '00000000-0000-4000-8000-0000000000a1') ->> 'id';
select public.registrar_recebimento(pg_temp.g('p1'), '{"valor": 50, "meio": "dinheiro"}', '00000000-0000-4000-8000-0000000000a1');
select public.registrar_recebimento(pg_temp.g('p1'), '{"valor": 46, "meio": "pix"}', '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'entrada de pedido em dinheiro com o caixa aberto soma na gaveta (140 + 50); Pix não',
  pg_temp.esperado() = 190
  and (select count(*) from public.pedido_recebimentos where pedido_id = pg_temp.g('p1') and caixa_sessao_id is not null) = 1;

-- Despesa paga com dinheiro da gaveta.
insert into guardado select 'd1', public.salvar_despesa(jsonb_build_object('descricao', 'Água', 'nova_categoria', 'Outros', 'valor', 8,
  'competencia', public.hoje_bahia()), '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select '"saiu do caixa" exige forma Dinheiro',
  pg_temp.falha($$select public.pagar_despesa('$$ || pg_temp.g('d1') || $$', '{"valor": 8, "forma": "pix", "do_caixa": true}', '00000000-0000-4000-8000-0000000000d1')$$, '23514');
select public.pagar_despesa(pg_temp.g('d1'), '{"valor": 8, "forma": "dinheiro", "do_caixa": true}', '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'despesa paga com dinheiro da gaveta desconta do esperado (190 − 8) e conta uma vez só',
  pg_temp.esperado() = 182
  and (select count(*) from public.movimentos_caixa(public.hoje_bahia(), public.hoje_bahia()) where tipo = 'despesa') = 1;

-- Cancelamento pela atendente com o caixa aberto.
select public.cancelar_venda(pg_temp.g('v1'), 'Cliente desistiu', '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'atendente cancela venda do caixa aberto: sai da gaveta (182 − 25) e do vendido',
  pg_temp.esperado() = 157
  and not exists (select 1 from public.lucros_balcao(public.hoje_bahia(), public.hoje_bahia()) where venda_id = pg_temp.g('v1'))
  and not exists (select 1 from public.movimentos_caixa(public.hoje_bahia(), public.hoje_bahia()) where descricao like 'Balcão · venda ' ||
                  (select numero from public.vendas_balcao where id = pg_temp.g('v1')) || ' %');
insert into resultado (teste, ok) select 'cancelar exige motivo',
  pg_temp.falha($$select public.cancelar_venda('$$ || pg_temp.g('v2') || $$', '', '00000000-0000-4000-8000-0000000000a1')$$, '23514');

-- Situação do caixa (tela) e financeiro.
insert into resultado (teste, ok) select 'situação do caixa mostra esperado, vendas e detalhe da gaveta',
  pg_temp.n(s -> 'sessao', 'esperado') = 157 and pg_temp.n(s -> 'sessao', 'fundo') = 100
  and pg_temp.n(s -> 'sessao', 'suprimentos') = 20 and pg_temp.n(s -> 'sessao', 'sangrias') = 10
  and pg_temp.n(s -> 'sessao', 'dinheiro_pedidos') = 50 and pg_temp.n(s -> 'sessao', 'despesas') = 8
  and pg_temp.n(s -> 'sessao', 'dinheiro_vendas') = 5
  from public.caixa_situacao() s;
insert into resultado (teste, ok) select 'vendas do balcão aparecem no caixa do dia como recebimento',
  count(*) >= 6 from public.movimentos_caixa(public.hoje_bahia(), public.hoje_bahia()) where tipo = 'recebimento' and descricao like 'Balcão · venda %';
insert into resultado (teste, ok) select 'limite do MEI soma pedidos e balcão',
  pg_temp.n(f -> 'mei', 'vendido') = 192 + (select sum(total) from public.vendas_balcao where cancelada_em is null)
  from public.financeiro_mes(public.hoje_bahia()) f;
insert into resultado (teste, ok) select 'ranking de produtos inclui serviços do balcão',
  exists (select 1 from jsonb_array_elements(f -> 'produtos') x where x ->> 'nome' = 'Plastificação A4')
  from public.financeiro_mes(public.hoje_bahia()) f;

-- PDV-05: fechar com diferença de R$ 5.
insert into resultado (teste, ok) select 'PDV-05: fechamento com diferença exige justificativa',
  pg_temp.falha($$select public.fechar_caixa('{"contado": 152}', '00000000-0000-4000-8000-0000000000a1')$$, '23514');
select public.fechar_caixa('{"contado": 152, "justificativa": "Faltou troco de R$ 5"}', '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'PDV-05: fecha com esperado R$ 157, contado R$ 152 e diferença −R$ 5 registrada',
  esperado = 157 and contado = 152 and diferenca = -5 and justificativa is not null and fechado_por is not null
  from public.caixa_sessoes where numero = (select max(numero) from public.caixa_sessoes);
insert into resultado (teste, ok) select 'PDV-05: venda depois do fechamento é recusada',
  pg_temp.falha($$select pg_temp.vender('11111111-0000-4000-8000-000000000020', '[["plast", 1]]', '[["pix", 5]]')$$, '55000');
insert into resultado (teste, ok) select 'diferença do fechamento não mexe no lucro',
  pg_temp.n(public.resumo_periodo(public.hoje_bahia(), public.hoje_bahia(), false), 'lucro_pedidos')
  = (select sum(lucro) from public.lucros_balcao(public.hoje_bahia(), public.hoje_bahia()))
    + (select sum(lucro) from public.lucros_pedidos(public.hoje_bahia(), public.hoje_bahia()));
insert into resultado (teste, ok) select 'caixa fechado: atendente não cancela venda',
  pg_temp.falha($$select public.cancelar_venda('$$ || pg_temp.g('v2') || $$', 'Erro', '00000000-0000-4000-8000-0000000000a1')$$, '42501');
select public.cancelar_venda(pg_temp.g('v2'), 'Erro de lançamento', '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'caixa fechado: dono cancela a venda',
  cancelada_em is not null and cancelada_por = '00000000-0000-4000-8000-0000000000d1' from public.vendas_balcao where id = pg_temp.g('v2');
insert into resultado (teste, ok) select 'fechamento guardado não muda depois (esperado fixo)',
  esperado = 157 from public.caixa_sessoes where numero = (select max(numero) from public.caixa_sessoes);
insert into guardado select 'r3', public.registrar_recebimento(pg_temp.g('p1'), '{"valor": 10, "meio": "dinheiro"}', '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'recebimento em dinheiro com o caixa fechado não fica ligado a sessão',
  caixa_sessao_id is null from public.pedido_recebimentos where id = pg_temp.g('r3');
insert into resultado (teste, ok) select 'reabre o caixa depois de fechado',
  public.abrir_caixa(0, '00000000-0000-4000-8000-0000000000a1') is not null and pg_temp.esperado() = 0;

-- ------------------------------------------------------------ ATENDENTE (logada, sem a chave secreta)
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;
insert into resultado (teste, ok) select 'atendente: lê caixa, vendas, itens e pagamentos',
  (select count(*) from public.caixa_sessoes) = 2 and (select count(*) from public.vendas_balcao) >= 7
  and (select count(*) from public.venda_itens) >= 8 and (select count(*) from public.venda_pagamentos) >= 8
  and (select count(*) from public.caixa_movimentos) = 2 and (select count(*) from public.produto_faixas) = 1;
insert into resultado (teste, ok) select 'atendente: NÃO vê custos nem taxas das vendas',
  (select count(*) from public.venda_item_custos) = 0 and (select count(*) from public.venda_pagamento_taxas) = 0;
insert into resultado (teste, ok) select 'atendente: NÃO grava venda, caixa ou faixa direto',
  pg_temp.falha($$insert into public.caixa_sessoes (aberto_por, fundo) values ('00000000-0000-4000-8000-0000000000a1', 0)$$, '42501')
  and pg_temp.falha($$update public.vendas_balcao set total = 1$$, '42501')
  and pg_temp.falha($$insert into public.produto_faixas (produto_id, tabela_id, a_partir_de, preco)
    values ('$$ || pg_temp.g('xerox') || $$', '$$ || pg_temp.g('T') || $$', 50, 0.01)$$, '42501');
insert into resultado (teste, ok) select 'atendente: NÃO executa as funções do caixa direto',
  pg_temp.falha($$select public.finalizar_venda('{}', '00000000-0000-4000-8000-0000000000a1')$$, '42501')
  and pg_temp.falha($$select public.abrir_caixa(0, '00000000-0000-4000-8000-0000000000a1')$$, '42501')
  and pg_temp.falha($$select public.caixa_situacao()$$, '42501')
  and pg_temp.falha($$select public.lucros_balcao(current_date, current_date)$$, '42501');

-- ------------------------------------------------------------ DONO
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
insert into resultado (teste, ok) select 'dono: lê custos e taxas das vendas',
  (select count(*) from public.venda_item_custos) >= 8 and (select count(*) from public.venda_pagamento_taxas) >= 2;
select public.salvar_produto(jsonb_build_object('id', pg_temp.g('xerox'), 'nome', 'Xerox P&B', 'categoria', 'Impressos', 'unidade', 'unidade',
  'tipo', 'feito_na_casa', 'papel', 'principal', 'venda_rapida', true, 'ativo', true, 'cobrar_area_consumida', false,
  'margem_corte_cm', 0, 'sobreposicao_emenda_cm', 0, 'usa_laser', false,
  'precos', jsonb_build_array(jsonb_build_object('tabela_id', pg_temp.g('T'), 'preco', 0.50)),
  'custos', (select jsonb_agg(jsonb_build_object('id', id, 'fornecedor_id', null, 'custo', 0.10, 'padrao', true))
             from public.produto_custos where produto_id = pg_temp.g('xerox')),
  'larguras', '[]'::jsonb,
  'faixas', jsonb_build_array(jsonb_build_object('tabela_id', pg_temp.g('T'), 'a_partir_de', 100, 'preco', 0.35),
                              jsonb_build_object('tabela_id', pg_temp.g('T'), 'a_partir_de', 500, 'preco', 0.30))));
insert into resultado (teste, ok) select 'dono: cadastra faixas de quantidade em Produtos (100 → 0,35; 500 → 0,30)',
  count(*) = 2 and min(preco) = 0.30 from public.produto_faixas where produto_id = pg_temp.g('xerox');

reset role;
select n, case when ok then 'OK' else 'FALHOU' end as resultado, teste from resultado order by n;
