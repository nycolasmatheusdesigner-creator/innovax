-- Testes de acesso (RLS) e integridade da etapa 1.
-- Roda dentro de uma transação que NUNCA é confirmada: nada fica gravado.
-- Uso: supabase db query --linked -f supabase/tests/rls_etapa1.sql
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

insert into public.fornecedores (id, nome, categoria, fornece) values
  ('00000000-0000-4000-8000-00000000f001', 'Inovar Teste', 'Impressão terceirizada', 'Adesivo'),
  ('00000000-0000-4000-8000-00000000f002', 'Expresso Teste', 'Impressão terceirizada', 'Adesivo');
insert into public.fornecedor_custos (fornecedor_id, preco_minuto_corte, frete_padrao) values
  ('00000000-0000-4000-8000-00000000f001', 2.50, 15);
insert into public.produtos (id, nome, unidade, tipo) values
  ('00000000-0000-4000-8000-00000000e001', 'Adesivo Teste', 'm2', 'terceirizado');
insert into public.produto_custos (produto_id, fornecedor_id, custo, padrao) values
  ('00000000-0000-4000-8000-00000000e001', '00000000-0000-4000-8000-00000000f001', 30, true),
  ('00000000-0000-4000-8000-00000000e001', '00000000-0000-4000-8000-00000000f002', 55, false);
insert into public.produto_precos (produto_id, tabela_id, preco)
  select '00000000-0000-4000-8000-00000000e001', id, 80 from public.tabelas_preco where nome = 'Cliente final sem aplicação';
insert into public.produto_larguras (produto_id, largura_m) values
  ('00000000-0000-4000-8000-00000000e001', 1.00), ('00000000-0000-4000-8000-00000000e001', 1.20);
insert into public.materiais (nome, unidade, custo) values ('Lona Teste', 'm2', 12);
insert into public.tabelas_preco (id, nome, ativa) values ('00000000-0000-4000-8000-0000000007a1', 'Tabela Inativa Teste', false);

create temp table resultado (n serial, teste text, ok boolean);
grant all on resultado to authenticated, anon;
grant usage on sequence resultado_n_seq to authenticated, anon;

-- ------------------------------------------------------------ ATENDENTE
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
set local role authenticated;

insert into resultado (teste, ok) select 'atendente: perfil_atual = atendente', public.perfil_atual() = 'atendente';
insert into resultado (teste, ok) select 'atendente: NÃO lê produto_custos', count(*) = 0 from public.produto_custos;
insert into resultado (teste, ok) select 'atendente: NÃO lê fornecedor_custos', count(*) = 0 from public.fornecedor_custos;
insert into resultado (teste, ok) select 'atendente: NÃO lê materiais', count(*) = 0 from public.materiais;
insert into resultado (teste, ok) select 'atendente: NÃO lê produto_composicao', count(*) = 0 from public.produto_composicao;
insert into resultado (teste, ok) select 'atendente: NÃO lê auditoria', count(*) = 0 from public.auditoria;
insert into resultado (teste, ok) select 'atendente: lê produtos', count(*) >= 1 from public.produtos where nome = 'Adesivo Teste';
insert into resultado (teste, ok) select 'atendente: lê preços de venda', count(*) >= 1 from public.produto_precos;
insert into resultado (teste, ok) select 'atendente: lê larguras de bobina', count(*) >= 2 from public.produto_larguras;
insert into resultado (teste, ok) select 'atendente: lê fornecedores (consulta)', count(*) >= 2 from public.fornecedores;
insert into resultado (teste, ok) select 'atendente: vê só o próprio usuário', count(*) = 1 from public.usuarios;

do $$ begin
  begin
    update public.usuarios set perfil = 'dono' where id = auth.uid();
    insert into resultado (teste, ok) values ('atendente: NÃO muda o próprio perfil', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO muda o próprio perfil', true);
  end;
  begin
    insert into public.produtos (nome, unidade, tipo) values ('Invasor', 'm2', 'terceirizado');
    insert into resultado (teste, ok) values ('atendente: NÃO cria produto', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO cria produto', true);
  end;
  begin
    perform public.salvar_produto('{"nome":"Invasor","unidade":"m2","tipo":"terceirizado"}'::jsonb);
    insert into resultado (teste, ok) values ('atendente: NÃO usa salvar_produto', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO usa salvar_produto', true);
  end;
  begin
    insert into public.produto_custos (produto_id, custo) values ('00000000-0000-4000-8000-00000000e001', 1);
    insert into resultado (teste, ok) values ('atendente: NÃO grava custo', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO grava custo', true);
  end;
  begin
    insert into public.tabelas_preco (nome) values ('Tabela da atendente');
    insert into resultado (teste, ok) values ('atendente: NÃO cria tabela de preço', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO cria tabela de preço', true);
  end;
  begin
    delete from public.clientes;
    insert into resultado (teste, ok) values ('atendente: NÃO apaga clientes', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('atendente: NÃO apaga clientes', true);
  end;
  begin
    insert into public.clientes (nome, tabela_preco_id) values ('Cliente na tabela inativa', '00000000-0000-4000-8000-0000000007a1');
    insert into resultado (teste, ok) values ('cliente NÃO entra em tabela inativa', false);
  exception when check_violation then
    insert into resultado (teste, ok) values ('cliente NÃO entra em tabela inativa', true);
  end;
end $$;

with alterado as (
  update public.produto_precos set preco = 1 returning 1
) insert into resultado (teste, ok) select 'atendente: NÃO altera preço (0 linhas)', count(*) = 0 from alterado;
with alterado as (
  update public.fornecedores set nome = 'Hackeado' returning 1
) insert into resultado (teste, ok) select 'atendente: NÃO altera fornecedor (0 linhas)', count(*) = 0 from alterado;

insert into public.clientes (nome, tabela_preco_id, whatsapp)
  select 'Cliente da Atendente', id, '(79) 90000-0000' from public.tabelas_preco where nome = 'Revenda';
insert into resultado (teste, ok) select 'atendente: cria cliente', count(*) = 1 from public.clientes where nome = 'Cliente da Atendente';
with alterado as (
  update public.clientes set observacoes = 'editado' where nome = 'Cliente da Atendente' returning 1
) insert into resultado (teste, ok) select 'atendente: edita cliente', count(*) = 1 from alterado;

reset role;

-- ------------------------------------------------------------ PRODUÇÃO
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
set local role authenticated;
insert into resultado (teste, ok) select 'produção: NÃO lê clientes', count(*) = 0 from public.clientes;
insert into resultado (teste, ok) select 'produção: NÃO lê preços', count(*) = 0 from public.produto_precos;
insert into resultado (teste, ok) select 'produção: NÃO lê custos', count(*) = 0 from public.produto_custos;
insert into resultado (teste, ok) select 'produção: lê produtos', count(*) >= 1 from public.produtos;
reset role;

-- ------------------------------------------------------------ INATIVO
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000c1","role":"authenticated"}', true);
set local role authenticated;
insert into resultado (teste, ok) select 'inativo: perfil_atual nulo', public.perfil_atual() is null;
insert into resultado (teste, ok) select 'inativo (dono desativado): NÃO lê custos', count(*) = 0 from public.produto_custos;
insert into resultado (teste, ok) select 'inativo: NÃO lê produtos', count(*) = 0 from public.produtos;
reset role;

-- ------------------------------------------------------------ ANÔNIMO
select set_config('request.jwt.claims', '{"role":"anon"}', true);
set local role anon;
do $$ begin
  begin
    perform 1 from public.clientes;
    insert into resultado (teste, ok) values ('anônimo: sem acesso a clientes', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('anônimo: sem acesso a clientes', true);
  end;
  begin
    perform 1 from public.produto_custos;
    insert into resultado (teste, ok) values ('anônimo: sem acesso a custos', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('anônimo: sem acesso a custos', true);
  end;
end $$;
reset role;

-- ------------------------------------------------------------ DONO
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000d1","role":"authenticated"}', true);
set local role authenticated;
insert into resultado (teste, ok) select 'dono: lê os dois custos do adesivo', count(*) = 2 from public.produto_custos
  where produto_id = '00000000-0000-4000-8000-00000000e001';
insert into resultado (teste, ok) select 'dono: lê custos do fornecedor', count(*) >= 1 from public.fornecedor_custos;
insert into resultado (teste, ok) select 'dono: lê materiais', count(*) >= 1 from public.materiais;
insert into resultado (teste, ok) select 'dono: vê todos os usuários', count(*) >= 4 from public.usuarios;

-- salvar_produto: troca o padrão para Expresso, mantém os ids, grava larguras e laser.
select public.salvar_produto(jsonb_build_object(
  'id', '00000000-0000-4000-8000-00000000e001',
  'nome', 'Adesivo Teste', 'unidade', 'm2', 'tipo', 'terceirizado',
  'cobrar_area_consumida', true, 'margem_corte_cm', '1.50', 'sobreposicao_emenda_cm', '2',
  'usa_laser', true, 'tempo_corte_min', '4.5', 'forma_laser_padrao', 'material_minutos',
  'precos', (select jsonb_agg(jsonb_build_object('tabela_id', id, 'preco', '55.00'))
             from public.tabelas_preco where nome = 'Revenda'),
  'custos', (select jsonb_agg(jsonb_build_object('id', id, 'fornecedor_id', fornecedor_id, 'custo', custo,
                                                 'padrao', fornecedor_id = '00000000-0000-4000-8000-00000000f002'))
             from public.produto_custos where produto_id = '00000000-0000-4000-8000-00000000e001'),
  'larguras', '[{"fornecedor_id":null,"largura_m":"1.00"},{"fornecedor_id":"00000000-0000-4000-8000-00000000f001","largura_m":"1.50"}]'::jsonb
));
insert into resultado (teste, ok) select 'dono: salvar_produto troca o custo padrão', fornecedor_id = '00000000-0000-4000-8000-00000000f002'
  from public.produto_custos where produto_id = '00000000-0000-4000-8000-00000000e001' and padrao;
insert into resultado (teste, ok) select 'dono: salvar_produto substitui preços (só Revenda R$55)', count(*) = 1 and min(preco) = 55
  from public.produto_precos where produto_id = '00000000-0000-4000-8000-00000000e001';
insert into resultado (teste, ok) select 'dono: salvar_produto grava 2 larguras', count(*) = 2
  from public.produto_larguras where produto_id = '00000000-0000-4000-8000-00000000e001';
insert into resultado (teste, ok) select 'dono: grava margem de corte, emenda e laser',
  margem_corte_cm = 1.5 and sobreposicao_emenda_cm = 2 and usa_laser and forma_laser_padrao = 'material_minutos'
  from public.produtos where id = '00000000-0000-4000-8000-00000000e001';

select public.salvar_fornecedor(jsonb_build_object(
  'id', '00000000-0000-4000-8000-00000000f002', 'nome', 'Expresso Teste', 'categoria', 'Corte a laser',
  'fornece', 'Corte', 'preco_minuto_corte', '3.2500', 'frete_padrao', '20.00'));
insert into resultado (teste, ok) select 'dono: salvar_fornecedor grava minuto de corte e frete',
  preco_minuto_corte = 3.25 and frete_padrao = 20 from public.fornecedor_custos
  where fornecedor_id = '00000000-0000-4000-8000-00000000f002';

do $$ begin
  begin
    insert into public.produto_larguras (produto_id, largura_m) values ('00000000-0000-4000-8000-00000000e001', 0);
    insert into resultado (teste, ok) values ('largura zero é recusada', false);
  exception when check_violation then
    insert into resultado (teste, ok) values ('largura zero é recusada', true);
  end;
  begin
    insert into public.produto_larguras (produto_id, largura_m) values ('00000000-0000-4000-8000-00000000e001', 1.00);
    insert into resultado (teste, ok) values ('largura repetida é recusada', false);
  exception when unique_violation then
    insert into resultado (teste, ok) values ('largura repetida é recusada', true);
  end;
  begin
    update public.produtos set margem_corte_cm = -1 where id = '00000000-0000-4000-8000-00000000e001';
    insert into resultado (teste, ok) values ('margem de corte negativa é recusada', false);
  exception when check_violation then
    insert into resultado (teste, ok) values ('margem de corte negativa é recusada', true);
  end;
  begin
    update public.produto_custos set padrao = true where produto_id = '00000000-0000-4000-8000-00000000e001';
    insert into resultado (teste, ok) values ('dois custos padrão são recusados', false);
  exception when unique_violation then
    insert into resultado (teste, ok) values ('dois custos padrão são recusados', true);
  end;
  begin
    insert into public.tabelas_preco (nome) values ('revenda ');
    insert into resultado (teste, ok) values ('nome de tabela repetido é recusado', false);
  exception when unique_violation then
    insert into resultado (teste, ok) values ('nome de tabela repetido é recusado', true);
  end;
  begin
    update public.usuarios set perfil = 'atendente' where id = auth.uid();
    insert into resultado (teste, ok) values ('dono: NÃO altera perfis pelo app', false);
  exception when insufficient_privilege then
    insert into resultado (teste, ok) values ('dono: NÃO altera perfis pelo app', true);
  end;
end $$;

reset role;
insert into resultado (teste, ok) select 'auditoria registrou as alterações', count(*) > 0 from public.auditoria
  where ator_id = '00000000-0000-4000-8000-0000000000d1';

select n, case when ok then 'OK' else 'FALHOU' end as resultado, teste from resultado order by n;
-- Sem COMMIT: a conexão encerra e tudo é desfeito.
