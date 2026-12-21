-- DIA DA VIRADA — limpeza dos dados de teste. NÃO RODE SEM A CONFIRMAÇÃO DO DONO.
--
-- Antes: 1) backup do dia feito e conferido; 2) logins reais (donos) já entrando no sistema;
--        3) simulação conferida: npm run virada:simular
-- Rodar:  bash scripts/supabase.sh db query --remote --yes -f supabase/virada/limpeza.sql
--
-- Apaga: clientes, orçamentos, pedidos (itens, parcelas, recebimentos, histórico, arquivos), compras,
--        contas a pagar, despesas lançadas e pagamentos, retiradas, caixa e vendas do balcão, auditoria.
-- Zera:  numeração de orçamentos e pedidos (contadores) e de caixa/vendas do balcão (identity).
-- Mantém: usuários (os de teste ficam BLOQUEADOS), tabelas de preço, produtos, preços, custos, faixas,
--        fornecedores (Inovar e Expresso), materiais, configurações, taxas da maquininha,
--        despesas fixas e categorias (menos "Ferramentas").
-- Os arquivos de arte no Storage saem pelo script: npm run virada:simular -- --apagar-arquivos
--
-- Tudo numa transação: se qualquer passo falhar, nada muda.
-- TRUNCATE sem CASCADE: se alguma tabela que FICA apontar para uma que sai, o Postgres recusa e nada muda.

begin;

-- Trava: só no projeto Sistema Innovax (tem as tabelas do sistema e os fornecedores esperados).
do $$ begin
  if not exists (select 1 from public.fornecedores where nome ilike '%inovar%') then
    raise exception 'Banco inesperado: fornecedor Inovar não encontrado. Nada foi apagado.';
  end if;
end $$;

truncate table
  public.venda_pagamento_taxas, public.venda_pagamentos, public.venda_item_custos, public.venda_itens, public.vendas_balcao,
  public.caixa_movimentos, public.caixa_sessoes,
  public.recebimento_taxas, public.pedido_recebimentos, public.pedido_parcelas, public.pedido_arquivos, public.pedido_historico,
  public.compra_item_custos, public.compra_itens, public.compras, public.contas_pagar,
  public.pedido_item_adicionais, public.pedido_item_custos, public.pedido_itens, public.pedidos, public.pedido_contadores,
  public.orcamento_item_adicionais, public.orcamento_item_custos, public.orcamento_itens, public.orcamentos, public.orcamento_contadores,
  public.despesa_pagamentos, public.despesas, public.retiradas_socios,
  public.clientes
restart identity;

-- Categoria criada em teste (só se nenhuma despesa fixa usar).
delete from public.categorias_despesa c
where c.nome = 'Ferramentas' and not exists (select 1 from public.despesas_fixas f where f.categoria_id = c.id);

-- Logins de teste: bloqueados, não apagados.
update public.usuarios set ativo = false where nome in ('Dono Teste', 'Atendente Teste');
update auth.users set banned_until = 'infinity'
where id in (select id from public.usuarios where nome in ('Dono Teste', 'Atendente Teste'));

-- Auditoria por último (as linhas acima também geram registros).
truncate table public.auditoria restart identity;

-- Conferência: tudo que saiu tem de estar zerado.
do $$
declare v bigint;
begin
  select (select count(*) from public.clientes) + (select count(*) from public.orcamentos) + (select count(*) from public.pedidos)
       + (select count(*) from public.compras) + (select count(*) from public.contas_pagar) + (select count(*) from public.despesas)
       + (select count(*) from public.vendas_balcao) + (select count(*) from public.caixa_sessoes) + (select count(*) from public.retiradas_socios)
    into v;
  if v <> 0 then
    raise exception 'Conferência falhou (% linhas sobraram). Nada foi apagado.', v;
  end if;
  if exists (select 1 from public.usuarios where nome in ('Dono Teste', 'Atendente Teste') and ativo) then
    raise exception 'Logins de teste continuam ativos. Nada foi apagado.';
  end if;
end $$;

commit;
