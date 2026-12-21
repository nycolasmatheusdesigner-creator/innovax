-- Testes de acesso (RLS) e regras do orçamento (etapa 2).
-- Roda dentro de uma transação que NUNCA é confirmada: nada fica gravado.
begin;

-- ------------------------------------------------------------ preparação (administrador)
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000000d1', 'dono@teste.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000a1', 'atendente@teste.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000b1', 'producao@teste.invalid', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000000c1', 'inativo@teste.invalid', 'authenticated', 'authenticated');
insert into public.usuarios (id, nome, perfil, ativo) values
  ('00000000-0000-4000-8000-0000000000d1', 'Dono Teste', 'dono', true),
  ('00000000-0000-4000-8000-0000000000a1', 'Atendente Teste', 'atendente', true),
  ('00000000-0000-4000-8000-0000000000b1', 'Produção Teste', 'producao', true),
  ('00000000-0000-4000-8000-0000000000c1', 'Inativo Teste', 'dono', false);

insert into public.produtos (id, nome, unidade, tipo) values
  ('00000000-0000-4000-8000-00000000e001', 'Adesivo Teste', 'm2', 'terceirizado');
insert into public.clientes (id, nome, tabela_preco_id, criado_por)
  select '00000000-0000-4000-8000-00000000c001', 'Cliente Teste', id, '00000000-0000-4000-8000-0000000000a1'
  from public.tabelas_preco where nome = 'Cliente final sem aplicação';

create temp table resultado (n serial, teste text, ok boolean);
grant all on resultado to authenticated, anon, service_role;
grant usage on sequence resultado_n_seq to authenticated, anon, service_role;
create temp table guardado (chave text primary key, valor text);
grant all on guardado to authenticated, anon, service_role;

-- Monta o payload que o servidor do sistema envia (valores já calculados).
create function pg_temp.payload(p_id uuid, p_versao integer, p_desconto numeric, p_pendente boolean) returns jsonb
language sql as $$
  select jsonb_build_object(
    'id', p_id, 'versao', p_versao,
    'cliente_id', '00000000-0000-4000-8000-00000000c001', 'cliente_nome', 'Cliente Teste',
    'tabela_id', (select id from public.tabelas_preco where nome = 'Cliente final sem aplicação'),
    'tabela_nome', 'Cliente final sem aplicação',
    'validade_dias', 7, 'prazo_dias', 5, 'prazo_texto', 'Até 5 dias úteis.', 'condicao', 'padrao',
    'subtotal', 192.00, 'desconto', p_desconto, 'desconto_motivo', case when p_desconto > 0 then 'Teste' end,
    'desconto_pendente', p_pendente,
    'itens', jsonb_build_array(jsonb_build_object(
      'produto_id', '00000000-0000-4000-8000-00000000e001', 'descricao', 'Adesivo Teste', 'unidade', 'm2',
      'largura_m', 2.4, 'altura_m', 0.8, 'quantidade', 1, 'base', 2.4, 'area_pecas', 1.92, 'area_consumida', 2.4,
      'bobina_m', 1.0, 'faixas', 1, 'cobrou_area_consumida', true,
      'preco_unitario', 80.00, 'total_produto', 192.00, 'total_adicionais', 0, 'desconto_rateado', p_desconto,
      'custo', jsonb_build_object('fornecedor_nome', 'Inovar Teste', 'custo_unitario', 30, 'base_custo', 2.4,
                                  'custo_produto', 72.00, 'custo_adicionais', 0, 'custo_total', 72.00))))
$$;
grant execute on function pg_temp.payload(uuid, integer, numeric, boolean) to service_role, authenticated;

-- Aprovação (etapa 3): o servidor manda a forma de pagamento e o custo de cada item.
create function pg_temp.aprovar(p_orc uuid, p_ator uuid) returns jsonb
language sql as $$
  select public.aprovar_orcamento(p_orc, jsonb_build_object(
    'versao', (select versao from public.orcamentos where id = p_orc),
    'forma_pagamento', 'metade',
    'itens', (select jsonb_agg(jsonb_build_object('orcamento_item_id', i.id, 'medidas_texto', '2,40 × 0,80 m',
                'custo', jsonb_build_object('custo_total', 72.00, 'linhas', '[]'::jsonb)))
              from public.orcamento_itens i where i.orcamento_id = p_orc)), p_ator)
$$;
grant execute on function pg_temp.aprovar(uuid, uuid) to service_role, authenticated;

-- ------------------------------------------------------------ SERVIDOR (chave secreta)
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
set local role service_role;

insert into guardado select 'o1', public.salvar_orcamento(pg_temp.payload(null, null, 0, false), '00000000-0000-4000-8000-0000000000a1') ->> 'id';
insert into guardado select 'o2', public.salvar_orcamento(pg_temp.payload(null, null, 20, true), '00000000-0000-4000-8000-0000000000a1') ->> 'id';

insert into resultado (teste, ok) select 'servidor: numeração por ano começa em 0001', numero = extract(year from public.hoje_bahia())::text || '-0001'
  from public.orcamentos where id = (select valor::uuid from guardado where chave = 'o1');
insert into resultado (teste, ok) select 'servidor: segundo orçamento é 0002', sequencial = 2
  from public.orcamentos where id = (select valor::uuid from guardado where chave = 'o2');
insert into resultado (teste, ok) select 'servidor: autoria é da atendente', criado_por = '00000000-0000-4000-8000-0000000000a1'
  from public.orcamentos where id = (select valor::uuid from guardado where chave = 'o1');
insert into resultado (teste, ok) select 'servidor: validade = emissão + 7 dias', validade_ate = emissao + 7
  from public.orcamentos where id = (select valor::uuid from guardado where chave = 'o1');
insert into resultado (teste, ok) select 'servidor: total = subtotal − desconto (172,00)', total = 172.00
  from public.orcamentos where id = (select valor::uuid from guardado where chave = 'o2');
insert into resultado (teste, ok) select 'servidor: total do item desconta o rateio', total = 172.00
  from public.orcamento_itens where orcamento_id = (select valor::uuid from guardado where chave = 'o2');
insert into resultado (teste, ok) select 'auditoria registra a atendente como autora', count(*) >= 1
  from public.auditoria where tabela = 'orcamentos' and ator_id = '00000000-0000-4000-8000-0000000000a1';

do $$ begin
  begin
    perform public.salvar_orcamento(pg_temp.payload((select valor::uuid from guardado where chave = 'o1'), 99, 0, false),
                                    '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('servidor: versão desatualizada é recusada', false);
  exception when serialization_failure then
    insert into resultado (teste, ok) values ('servidor: versão desatualizada é recusada', true);
  end;
  begin
    perform public.salvar_orcamento(pg_temp.payload(null, null, 0, false), '00000000-0000-4000-8000-0000000000b1');
    insert into resultado (teste, ok) values ('servidor: perfil produção não cria orçamento', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('servidor: perfil produção não cria orçamento', true);
  end;
  begin
    perform public.salvar_orcamento(pg_temp.payload(null, null, 0, false), '00000000-0000-4000-8000-0000000000c1');
    insert into resultado (teste, ok) values ('servidor: usuário inativo não cria orçamento', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('servidor: usuário inativo não cria orçamento', true);
  end;
  begin
    perform public.salvar_orcamento(pg_temp.payload(null, null, 0, false) || '{"itens": []}', '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('servidor: orçamento sem itens é recusado', false);
  exception when check_violation then
    insert into resultado (teste, ok) values ('servidor: orçamento sem itens é recusado', true);
  end;
  -- Desconto pendente bloqueia envio e aprovação.
  begin
    perform pg_temp.aprovar((select valor::uuid from guardado where chave = 'o2'), '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('desconto pendente bloqueia aprovação', false);
  exception when object_not_in_prerequisite_state then
    insert into resultado (teste, ok) values ('desconto pendente bloqueia aprovação', true);
  end;
  begin
    perform public.mudar_status_orcamento((select valor::uuid from guardado where chave = 'o2'), 'enviar', '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('desconto pendente bloqueia envio', false);
  exception when object_not_in_prerequisite_state then
    insert into resultado (teste, ok) values ('desconto pendente bloqueia envio', true);
  end;
  begin
    perform public.mudar_status_orcamento((select valor::uuid from guardado where chave = 'o2'), 'liberar_desconto', '00000000-0000-4000-8000-0000000000a1');
    insert into resultado (teste, ok) values ('atendente NÃO libera desconto', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente NÃO libera desconto', true);
  end;
end $$;

select public.mudar_status_orcamento((select valor::uuid from guardado where chave = 'o2'), 'liberar_desconto', '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'dono libera desconto', not desconto_pendente and desconto_liberado_por = '00000000-0000-4000-8000-0000000000d1'
  from public.orcamentos where id = (select valor::uuid from guardado where chave = 'o2');

-- Envio, edição (volta a rascunho), aprovação idempotente.
select public.mudar_status_orcamento((select valor::uuid from guardado where chave = 'o1'), 'enviar', '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'enviar marca como enviado', status = 'enviado' and enviado_em is not null
  from public.orcamentos where id = (select valor::uuid from guardado where chave = 'o1');
select public.salvar_orcamento(pg_temp.payload((select valor::uuid from guardado where chave = 'o1'), 1, 0, false), '00000000-0000-4000-8000-0000000000a1');
insert into resultado (teste, ok) select 'editar enviado volta a rascunho e sobe a versão', status = 'rascunho' and versao = 2
  from public.orcamentos where id = (select valor::uuid from guardado where chave = 'o1');
insert into resultado (teste, ok) select 'editar substitui os itens (sem duplicar)', count(*) = 1
  from public.orcamento_itens where orcamento_id = (select valor::uuid from guardado where chave = 'o1');

select pg_temp.aprovar((select valor::uuid from guardado where chave = 'o1'), '00000000-0000-4000-8000-0000000000a1');
insert into guardado select 'decidido', decidido_em::text from public.orcamentos where id = (select valor::uuid from guardado where chave = 'o1');
select pg_temp.aprovar((select valor::uuid from guardado where chave = 'o1'), '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'aprovar duas vezes mantém a primeira aprovação', status = 'aprovado'
    and decidido_em::text = (select valor from guardado where chave = 'decidido')
    and decidido_por = '00000000-0000-4000-8000-0000000000a1'
  from public.orcamentos where id = (select valor::uuid from guardado where chave = 'o1');

do $$ begin
  begin
    perform public.salvar_orcamento(pg_temp.payload((select valor::uuid from guardado where chave = 'o1'), 2, 0, false),
                                    '00000000-0000-4000-8000-0000000000d1');
    insert into resultado (teste, ok) values ('aprovado não pode ser editado', false);
  exception when object_not_in_prerequisite_state then
    insert into resultado (teste, ok) values ('aprovado não pode ser editado', true);
  end;
  begin
    perform public.mudar_status_orcamento((select valor::uuid from guardado where chave = 'o1'), 'recusar', '00000000-0000-4000-8000-0000000000d1');
    insert into resultado (teste, ok) values ('aprovado não pode ser recusado depois', false);
  exception when object_not_in_prerequisite_state then
    insert into resultado (teste, ok) values ('aprovado não pode ser recusado depois', true);
  end;
end $$;

-- Vencido não é aprovado; salvar de novo renova a emissão.
reset role;
update public.orcamentos set emissao = public.hoje_bahia() - 20, validade_ate = public.hoje_bahia() - 13
  where id = (select valor::uuid from guardado where chave = 'o2');
set local role service_role;
do $$ begin
  begin
    perform pg_temp.aprovar((select valor::uuid from guardado where chave = 'o2'), '00000000-0000-4000-8000-0000000000d1');
    insert into resultado (teste, ok) values ('orçamento vencido não é aprovado', false);
  exception when object_not_in_prerequisite_state then
    insert into resultado (teste, ok) values ('orçamento vencido não é aprovado', true);
  end;
end $$;
select public.salvar_orcamento(pg_temp.payload((select valor::uuid from guardado where chave = 'o2'), 1, 20, false), '00000000-0000-4000-8000-0000000000d1');
insert into resultado (teste, ok) select 'salvar vencido renova emissão para hoje', emissao = public.hoje_bahia() and validade_ate = public.hoje_bahia() + 7
  from public.orcamentos where id = (select valor::uuid from guardado where chave = 'o2');

-- ------------------------------------------------------------ ATENDENTE (sessão do navegador)
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

insert into resultado (teste, ok) select 'atendente: lê orçamentos', count(*) = 2 from public.orcamentos;
insert into resultado (teste, ok) select 'atendente: lê itens', count(*) = 2 from public.orcamento_itens;
insert into resultado (teste, ok) select 'atendente: NÃO lê custos do orçamento', count(*) = 0 from public.orcamento_item_custos;
insert into resultado (teste, ok) select 'atendente: NÃO lê contadores', not has_table_privilege('public.orcamento_contadores', 'select');

do $$ begin
  begin
    insert into public.orcamentos (ano, sequencial, cliente_id, tabela_preco_id, cliente_nome, tabela_nome, emissao, validade_ate, prazo_texto, subtotal, criado_por)
    select 2099, 1, '00000000-0000-4000-8000-00000000c001', tabela_preco_id, 'x', 'x', current_date, current_date, 'x', 1, auth.uid()
    from public.clientes limit 1;
    insert into resultado (teste, ok) values ('atendente: NÃO grava orçamento direto (preço viria do navegador)', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO grava orçamento direto (preço viria do navegador)', true);
  end;
  begin
    update public.orcamento_itens set preco_unitario = 1;
    insert into resultado (teste, ok) values ('atendente: NÃO altera preço de item', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO altera preço de item', true);
  end;
  begin
    perform public.salvar_orcamento(pg_temp.payload(null, null, 0, false), auth.uid());
    insert into resultado (teste, ok) values ('atendente: NÃO executa salvar_orcamento', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO executa salvar_orcamento', true);
  end;
  begin
    perform public.mudar_status_orcamento((select id from public.orcamentos limit 1), 'aprovar', auth.uid());
    insert into resultado (teste, ok) values ('atendente: NÃO executa mudar_status direto', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO executa mudar_status direto', true);
  end;
  begin
    perform public.assumir_ator('00000000-0000-4000-8000-0000000000d1');
    insert into resultado (teste, ok) values ('atendente: NÃO se passa por dono', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO se passa por dono', true);
  end;
end $$;

-- ------------------------------------------------------------ PRODUÇÃO
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
insert into resultado (teste, ok) select 'produção: NÃO lê orçamentos', count(*) = 0 from public.orcamentos;

-- ------------------------------------------------------------ ANÔNIMO
reset role;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$ begin
  begin
    perform count(*) from public.orcamentos;
    insert into resultado (teste, ok) values ('anônimo: NÃO lê orçamentos', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('anônimo: NÃO lê orçamentos', true);
  end;
end $$;

-- ------------------------------------------------------------ DONO
reset role;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
insert into resultado (teste, ok) select 'dono: lê custos do orçamento', count(*) = 2 from public.orcamento_item_custos;
insert into resultado (teste, ok) select 'dono: tabela "com aplicação" inclui aplicação', inclui_aplicacao
  from public.tabelas_preco where nome = 'Cliente final com aplicação';
insert into resultado (teste, ok) select 'dono: outras tabelas não incluem aplicação', count(*) = 0
  from public.tabelas_preco where inclui_aplicacao and nome <> 'Cliente final com aplicação';
insert into guardado select 'adicional', public.salvar_produto(jsonb_build_object(
  'nome', 'Laminação Teste', 'unidade', 'm2', 'tipo', 'feito_na_casa', 'papel', 'adicional',
  'custos', jsonb_build_array(jsonb_build_object('custo', 7, 'padrao', true))))::text;
insert into resultado (teste, ok) select 'dono: cadastra produto como adicional', papel = 'adicional'
  from public.produtos where id = (select valor::uuid from guardado where chave = 'adicional');
insert into resultado (teste, ok) select 'configuração: validade padrão 7 dias', validade_padrao_dias = 7 from public.configuracoes;

reset role;
select n, case when ok then 'OK' else 'FALHOU' end as resultado, teste from resultado order by n;
