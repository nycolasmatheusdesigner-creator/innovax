-- DADOS DE TESTE da etapa 1. Rodar só no projeto de desenvolvimento, uma vez.
-- Roda como administrador (sem RLS); não use em produção.
begin;

with f as (
  insert into public.fornecedores (nome, categoria, fornece, observacoes) values
    ('Gráfica Inovar', 'Impressão terceirizada', 'Adesivo vinil impresso', 'Dado de teste'),
    ('Expresso', 'Impressão terceirizada', 'Adesivo vinil impresso', 'Dado de teste')
  returning id, nome
), fc as (
  insert into public.fornecedor_custos (fornecedor_id) select id from f returning fornecedor_id
), p as (
  insert into public.produtos (nome, categoria, unidade, tipo, cobrar_area_consumida, margem_corte_cm)
  values ('Adesivo vinil impresso', 'Adesivo', 'm2', 'terceirizado', true, 0)
  returning id
), precos as (
  insert into public.produto_precos (produto_id, tabela_id, preco)
  select p.id, t.id, v.preco
  from p, public.tabelas_preco t
  join (values ('Revenda', 55.00), ('Cliente final sem aplicação', 80.00),
               ('Cliente final com aplicação', 100.00), ('Cliente final com urgência', 110.00)) v(nome, preco)
    on v.nome = t.nome
  returning 1
), custos as (
  insert into public.produto_custos (produto_id, fornecedor_id, custo, padrao)
  select p.id, f.id, case f.nome when 'Gráfica Inovar' then 30 else 55 end, f.nome = 'Gráfica Inovar'
  from p, f
  returning 1
)
insert into public.produto_larguras (produto_id, fornecedor_id, largura_m)
select p.id, null, l from p, unnest(array[1.00, 1.20, 1.50]) l;

commit;
