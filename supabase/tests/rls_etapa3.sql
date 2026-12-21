-- Testes de acesso (RLS) e regras de pedidos e terceirizados (etapa 3).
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

-- Falha no meio da aprovação não deixa nada pela metade.
do $$ begin
  begin
    perform public.aprovar_orcamento(pg_temp.g('o1'), pg_temp.aprovacao(pg_temp.g('o1'), 'metade') || '{"itens": []}',
                                     '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('aprovação com dados incompletos é recusada', false);
  exception when serialization_failure then
    insert into resultado (teste, ok) values ('aprovação com dados incompletos é recusada', true);
  end;
  begin
    perform public.mudar_status_orcamento(pg_temp.g('o1'), 'aprovar', '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('aprovar só pelo caminho que cria o pedido', false);
  exception when invalid_parameter_value then
    insert into resultado (teste, ok) values ('aprovar só pelo caminho que cria o pedido', true);
  end;
end $$;
insert into resultado (teste, ok) select 'falha não cria pedido nem aprova o orçamento',
  (select count(*) from public.pedidos) = 0 and (select status from public.orcamentos where id = pg_temp.g('o1')) = 'rascunho';

insert into guardado select 'p1', public.aprovar_orcamento(pg_temp.g('o1'), pg_temp.aprovacao(pg_temp.g('o1'), 'metade'),
                                                           '00000000-0000-4000-8000-0000000000a1') ->> 'id';
insert into guardado select 'repeticao', public.aprovar_orcamento(pg_temp.g('o1'), pg_temp.aprovacao(pg_temp.g('o1'), 'metade'),
                                                                  '00000000-0000-4000-8000-0000000000d1')::text;

insert into resultado (teste, ok) select 'aprovar cria o pedido com número do ano', numero = extract(year from public.hoje_bahia())::text || '-0001'
  and etapa = 'aguardando_arte' and criado_por = '00000000-0000-4000-8000-0000000000a1'
  from public.pedidos where id = pg_temp.g('p1');
insert into resultado (teste, ok) select 'orçamento fica aprovado', status = 'aprovado' from public.orcamentos where id = pg_temp.g('o1');
insert into resultado (teste, ok) select 'aprovar de novo devolve o mesmo pedido (um só)',
  (select valor::jsonb ->> 'id' from guardado where chave = 'repeticao') = pg_temp.g('p1')::text
  and (select valor::jsonb ->> 'existente' from guardado where chave = 'repeticao') = 'true'
  and (select count(*) from public.pedidos) = 1;
insert into resultado (teste, ok) select 'itens copiados com preço do orçamento (R$ 192,00)', count(*) = 1 and sum(total) = 192.00
  and min(fornecedor_nome) = 'Inovar Teste'
  from public.pedido_itens where pedido_id = pg_temp.g('p1');
insert into resultado (teste, ok) select 'parcelas 50% + 50% somam o total', count(*) = 2 and sum(valor) = 192.00 and min(valor) = 96.00
  from public.pedido_parcelas where pedido_id = pg_temp.g('p1');
insert into resultado (teste, ok) select 'pedido ao fornecedor criado só para o terceirizado', count(*) = 1
  and min(fornecedor_nome) = 'Inovar Teste' and min(status::text) = 'a_enviar'
  from public.compras where pedido_id = pg_temp.g('p1');
insert into resultado (teste, ok) select 'conta a pagar criada com o custo (R$ 72,00)', valor = 72.00 and situacao = 'aberta'
  from public.contas_pagar where compra_id = (select id from public.compras where pedido_id = pg_temp.g('p1'));

-- Etapas e pagamento
do $$ begin
  begin
    perform public.mudar_etapa_pedido(pg_temp.g('p1'), 'producao', false, '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('produção sem entrada paga pede confirmação', false);
  exception when sqlstate 'IX001' then
    insert into resultado (teste, ok) values ('produção sem entrada paga pede confirmação', true);
  end;
  begin
    perform public.mudar_etapa_pedido(pg_temp.g('p1'), 'instalacao', true, '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('pedido sem aplicação não vai para Instalação', false);
  exception when object_not_in_prerequisite_state then
    insert into resultado (teste, ok) values ('pedido sem aplicação não vai para Instalação', true);
  end;
  begin
    perform public.registrar_recebimento(pg_temp.g('p1'), '{"valor": 200, "meio": "pix"}', '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('recebimento acima do que falta é recusado', false);
  exception when check_violation then
    insert into resultado (teste, ok) values ('recebimento acima do que falta é recusado', true);
  end;
end $$;

select public.registrar_recebimento(pg_temp.g('p1'), '{"valor": 96, "meio": "pix"}', '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'entrada paga depois do recebimento', public.pedido_entrada_paga(pg_temp.g('p1'))
  and public.pedido_pago(pg_temp.g('p1')) = 96.00;
insert into resultado (teste, ok) select 'sem arte aprovada, a data prevista ainda não é calculada', data_prevista is null
  from public.pedidos where id = pg_temp.g('p1');

do $$ begin
  begin
    perform public.registrar_arquivo(pg_temp.g('p1'), '{"tipo":"arte","caminho":"outro/arte.pdf","nome":"arte.pdf","tamanho":10}',
                                     '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('arquivo fora da pasta do pedido é recusado', false);
  exception when invalid_parameter_value then
    insert into resultado (teste, ok) values ('arquivo fora da pasta do pedido é recusado', true);
  end;
end $$;
insert into guardado select 'arte', public.registrar_arquivo(pg_temp.g('p1'),
  jsonb_build_object('tipo', 'arte', 'caminho', pg_temp.g('p1')::text || '/arte.pdf', 'nome', 'arte.pdf', 'tamanho', 1000),
  '00000000-0000-4000-8000-0000000000a1')::text;
select public.aprovar_prova(pg_temp.g('arte'), '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'prova aprovada + entrada paga calcula a entrega em dias úteis',
  arte_aprovada_em is not null and data_prevista = public.somar_dias_uteis(public.hoje_bahia(), 5)
  from public.pedidos where id = pg_temp.g('p1');
insert into resultado (teste, ok) select 'dias úteis pulam o fim de semana (sex + 1 = seg)',
  public.somar_dias_uteis('2026-12-18', 1) = '2026-12-21' and public.somar_dias_uteis('2026-12-18', 0) = '2026-12-18';

select public.mudar_etapa_pedido(pg_temp.g('p1'), 'producao', false, '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'com entrada paga vai para produção sem aviso', etapa = 'producao'
  from public.pedidos where id = pg_temp.g('p1');
insert into resultado (teste, ok) select 'histórico registra quem mudou a etapa', count(*) = 1
  from public.pedido_historico where pedido_id = pg_temp.g('p1') and etapa_para = 'producao' and ator_id = '00000000-0000-4000-8000-0000000000a1';

-- Trocar fornecedor (Inovar sem material → Expresso)
do $$ begin
  begin
    perform public.trocar_fornecedor_item((select id from public.pedido_itens where pedido_id = pg_temp.g('p1')),
      '{}'::jsonb, '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('atendente NÃO troca fornecedor', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente NÃO troca fornecedor', true);
  end;
end $$;
select public.trocar_fornecedor_item((select id from public.pedido_itens where pedido_id = pg_temp.g('p1')),
  jsonb_build_object('fornecedor_id', '00000000-0000-4000-8000-00000000f002', 'fornecedor_nome', 'Expresso Teste',
    'custo', jsonb_build_object('produto_custo_id', '00000000-0000-4000-8000-00000000a002', 'fornecedor_nome', 'Expresso Teste',
      'custo_unitario', 55, 'base_custo', 2.4, 'custo_produto', 132.00, 'custo_adicionais', 0, 'custo_total', 132.00,
      'linhas', jsonb_build_array(pg_temp.linha('00000000-0000-4000-8000-00000000f002', 132.00)))),
  '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'troca recalcula o custo e guarda o original', custo_total = 132.00 and custo_total_original = 72.00
  and trocado_por = '00000000-0000-4000-8000-0000000000d1'
  from public.pedido_item_custos where pedido_id = pg_temp.g('p1');
insert into resultado (teste, ok) select 'item mostra o fornecedor novo', fornecedor_nome = 'Expresso Teste'
  from public.pedido_itens where pedido_id = pg_temp.g('p1');
insert into resultado (teste, ok) select 'pedido à Inovar cancelado e conta cancelada',
  (select status from public.compras where pedido_id = pg_temp.g('p1') and fornecedor_nome = 'Inovar Teste') = 'cancelado'
  and (select situacao from public.contas_pagar where fornecedor_nome = 'Inovar Teste') = 'cancelada';
insert into resultado (teste, ok) select 'novo pedido à Expresso com conta de R$ 132,00', c.status = 'a_enviar' and cp.valor = 132.00
  from public.compras c join public.contas_pagar cp on cp.compra_id = c.id
  where c.pedido_id = pg_temp.g('p1') and c.fornecedor_nome = 'Expresso Teste';

-- Pedido ao fornecedor
insert into guardado select 'compra', id::text from public.compras where pedido_id = pg_temp.g('p1') and status = 'a_enviar';
do $$ begin
  begin
    perform public.mudar_status_compra(pg_temp.g('compra'), 'chegou', null, '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('não chega antes de ser enviado', false);
  exception when object_not_in_prerequisite_state then
    insert into resultado (teste, ok) values ('não chega antes de ser enviado', true);
  end;
end $$;
select public.mudar_status_compra(pg_temp.g('compra'), 'enviado', null, '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'enviado calcula a data prometida pelo prazo do fornecedor (3 dias úteis)',
  status = 'enviado' and enviado_em is not null and prometido_para = public.somar_dias_uteis(public.hoje_bahia(), 3)
  from public.compras where id = pg_temp.g('compra');
do $$ begin
  begin
    perform public.trocar_fornecedor_item((select id from public.pedido_itens where pedido_id = pg_temp.g('p1')),
      '{}'::jsonb, '00000000-0000-4000-8000-0000000000d1');
    insert into resultado (teste, ok) values ('depois de enviado, não troca o fornecedor', false);
  exception when object_not_in_prerequisite_state then
    insert into resultado (teste, ok) values ('depois de enviado, não troca o fornecedor', true);
  end;
  begin
    perform public.mudar_status_compra(pg_temp.g('compra'), 'problema', '  ', '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('"com problema" exige descrição', false);
  exception when check_violation then
    insert into resultado (teste, ok) values ('"com problema" exige descrição', true);
  end;
end $$;
select public.mudar_status_compra(pg_temp.g('compra'), 'chegou', null, '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'marca que chegou', status = 'chegou' and chegou_em is not null from public.compras where id = pg_temp.g('compra');

-- Contas a pagar e cancelamentos
do $$ begin
  begin
    perform public.marcar_conta_paga((select id from public.contas_pagar where compra_id = pg_temp.g('compra')), public.hoje_bahia(), 'pix',
                                     '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('atendente NÃO marca conta como paga', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente NÃO marca conta como paga', true);
  end;
  begin
    perform public.cancelar_pedido(pg_temp.g('p1'), 'Cliente desistiu', '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('atendente NÃO cancela pedido com pagamento', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente NÃO cancela pedido com pagamento', true);
  end;
  begin
    perform public.cancelar_recebimento((select id from public.pedido_recebimentos limit 1), 'erro', '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('atendente NÃO cancela recebimento', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente NÃO cancela recebimento', true);
  end;
  begin
    perform public.remover_arquivo(pg_temp.g('arte'), '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('atendente NÃO remove prova aprovada', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente NÃO remove prova aprovada', true);
  end;
  begin
    perform public.mudar_etapa_pedido(pg_temp.g('p1'), 'entregue', false, '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('entregar com saldo em aberto pede confirmação', false);
  exception when sqlstate 'IX002' then
    insert into resultado (teste, ok) values ('entregar com saldo em aberto pede confirmação', true);
  end;
end $$;
select public.marcar_conta_paga((select id from public.contas_pagar where compra_id = pg_temp.g('compra')), public.hoje_bahia(), 'pix',
                                '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'dono marca conta como paga', situacao = 'paga' and pago_por = '00000000-0000-4000-8000-0000000000d1'
  from public.contas_pagar where compra_id = pg_temp.g('compra');

-- Segundo pedido: total no cartão; atendente cancela (sem pagamento) e o pedido ao fornecedor é cancelado.
insert into guardado select 'p2', public.aprovar_orcamento(pg_temp.g('o2'), pg_temp.aprovacao(pg_temp.g('o2'), 'cartao'),
                                                           '00000000-0000-4000-8000-0000000000a1') ->> 'id';
insert into resultado (teste, ok) select 'pedido no cartão tem parcela única do total', count(*) = 1 and sum(valor) = 192.00
  from public.pedido_parcelas where pedido_id = pg_temp.g('p2');
insert into resultado (teste, ok) select 'segundo pedido é 0002', sequencial = 2 from public.pedidos where id = pg_temp.g('p2');
select public.cancelar_pedido(pg_temp.g('p2'), 'Cliente desistiu', '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'atendente cancela pedido sem pagamento', etapa = 'cancelado' and cancelado_motivo = 'Cliente desistiu'
  from public.pedidos where id = pg_temp.g('p2');
insert into resultado (teste, ok) select 'cancelar cancela o pedido ao fornecedor não enviado e a conta',
  (select status from public.compras where pedido_id = pg_temp.g('p2')) = 'cancelado'
  and (select cp.situacao from public.contas_pagar cp join public.compras c on c.id = cp.compra_id where c.pedido_id = pg_temp.g('p2')) = 'cancelada';
insert into resultado (teste, ok) select 'armazenamento usado é calculado', public.armazenamento_usado() >= 1000;

-- ------------------------------------------------------------ ATENDENTE (sessão do navegador)
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

insert into resultado (teste, ok) select 'atendente: lê pedidos, itens, parcelas e pagamentos',
  (select count(*) from public.pedidos) = 2 and (select count(*) from public.pedido_itens) = 2
  and (select count(*) from public.pedido_parcelas) = 3 and (select count(*) from public.pedido_recebimentos) = 1;
insert into resultado (teste, ok) select 'atendente: lê pedidos ao fornecedor (sem valores)',
  (select count(*) from public.compras) = 3 and (select count(*) from public.compra_itens) >= 2;
insert into resultado (teste, ok) select 'atendente: lê artes e histórico',
  (select count(*) from public.pedido_arquivos) = 1 and (select count(*) from public.pedido_historico) > 0;
insert into resultado (teste, ok) select 'atendente: NÃO lê custo do pedido', count(*) = 0 from public.pedido_item_custos;
insert into resultado (teste, ok) select 'atendente: NÃO lê valor de compra', count(*) = 0 from public.compra_item_custos;
insert into resultado (teste, ok) select 'atendente: NÃO lê contas a pagar', count(*) = 0 from public.contas_pagar;
insert into resultado (teste, ok) select 'atendente: NÃO lê contadores', not has_table_privilege('public.pedido_contadores', 'select');

do $$ begin
  begin
    update public.pedidos set etapa = 'entregue';
    insert into resultado (teste, ok) values ('atendente: NÃO altera pedido direto', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO altera pedido direto', true);
  end;
  begin
    insert into public.pedido_recebimentos (pedido_id, valor, meio, recebido_em, registrado_por)
    values (pg_temp.g('p1'), 1, 'pix', current_date, auth.uid());
    insert into resultado (teste, ok) values ('atendente: NÃO grava pagamento direto', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO grava pagamento direto', true);
  end;
  begin
    update public.compras set status = 'chegou';
    insert into resultado (teste, ok) values ('atendente: NÃO altera pedido ao fornecedor direto', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO altera pedido ao fornecedor direto', true);
  end;
  begin
    perform public.aprovar_orcamento(pg_temp.g('o1'), '{}'::jsonb, auth.uid());
    insert into resultado (teste, ok) values ('atendente: NÃO executa aprovar_orcamento direto', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO executa aprovar_orcamento direto', true);
  end;
  begin
    perform public.armazenamento_usado();
    insert into resultado (teste, ok) values ('atendente: NÃO consulta armazenamento', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO consulta armazenamento', true);
  end;
end $$;

-- ------------------------------------------------------------ PRODUÇÃO E ANÔNIMO
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
insert into resultado (teste, ok) select 'produção: NÃO lê pedidos (etapa 5)', count(*) = 0 from public.pedidos;

reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$ begin
  begin
    perform count(*) from public.pedidos;
    insert into resultado (teste, ok) values ('anônimo: NÃO lê pedidos', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('anônimo: NÃO lê pedidos', true);
  end;
end $$;

-- ------------------------------------------------------------ DONO
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
insert into resultado (teste, ok) select 'dono: lê custos do pedido', count(*) = 2 from public.pedido_item_custos;
insert into resultado (teste, ok) select 'dono: lê valores de compra e contas a pagar',
  (select count(*) from public.compra_item_custos) >= 2 and (select count(*) from public.contas_pagar) = 3;
insert into resultado (teste, ok) select 'configuração: mensagem de entregue pede avaliação', msg_entregue like '%avalie a gente no Google%'
  from public.configuracoes;

reset role;
select n, case when ok then 'OK' else 'FALHOU' end as resultado, teste from resultado order by n;
