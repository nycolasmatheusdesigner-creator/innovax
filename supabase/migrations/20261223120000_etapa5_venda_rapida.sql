-- INNOVAX · Etapa 5 · Venda rápida (PDV) e caixa do balcão.
-- Mesmo modelo das etapas anteriores: o servidor grava pelas funções abaixo, que só a chave secreta (service_role)
-- executa. A equipe (dono e atendente) lê o caixa e as vendas; só o dono lê custos e taxas da maquininha.
--
-- Regras (docs/telas/.../02-regras-de-negocio.md, "Caixa de balcão"):
--   Um caixa físico: uma sessão aberta por vez. Abertura registra o fundo de troco (não é venda).
--   Venda exige caixa aberto, total positivo e pagamentos que somam o total. É registrada uma única vez
--   (chave de idempotência), com itens, pagamentos e custos copiados na mesma transação. Sem cliente = Consumidor final.
--   Dinheiro: valor recebido >= parte em dinheiro; troco = recebido − parte em dinheiro. Só a parte paga entra no caixa.
--   Suprimento e sangria pedem valor e motivo; sangria não passa do dinheiro esperado. Não são receita nem despesa.
--   Esperado em espécie = fundo + vendas em dinheiro + recebimentos de pedidos em dinheiro ligados à sessão
--     + suprimentos − sangrias − despesas pagas com dinheiro do caixa. Pix e cartão não entram na gaveta.
--   Fechamento grava contado, esperado e diferença (motivo obrigatório se ≠ 0) e trava a sessão.
--   Cartão no balcão segue a etapa 4: conta como recebido no dia, já com a taxa da maquininha.

-- ---------------------------------------------------------------- configurações: tabela de preço do balcão
alter table public.configuracoes add column tabela_balcao_id uuid references public.tabelas_preco (id);
update public.configuracoes set tabela_balcao_id = (select id from public.tabelas_preco where nome = 'Cliente final sem aplicação')
where id = 1;

-- ---------------------------------------------------------------- preço por faixa de quantidade
-- O preço da tabela (produto_precos) vale de 1 unidade até a primeira faixa. Ex.: Xerox P&B R$ 0,50;
-- a partir de 100 cópias, R$ 0,35. A faixa vale para a quantidade inteira da linha.
create table public.produto_faixas (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references public.produtos (id) on delete cascade,
  tabela_id uuid not null references public.tabelas_preco (id),
  a_partir_de integer not null check (a_partir_de between 2 and 1000000),
  preco numeric(14, 2) not null check (preco >= 0),
  unique (produto_id, tabela_id, a_partir_de)
);
create index produto_faixas_produto_idx on public.produto_faixas (produto_id);

-- Serviços de balcão já cadastrados, sem preço (o dono preenche em Cadastros → Produtos).
insert into public.produtos (nome, categoria, unidade, tipo, venda_rapida, cobrar_area_consumida)
select v.nome, v.categoria, 'unidade', 'feito_na_casa', true, false
from (values ('Xerox P&B', 'Impressos'), ('Xerox colorida', 'Impressos'), ('Impressão P&B', 'Impressos'),
             ('Impressão colorida', 'Impressos'), ('Plastificação A4', 'Serviços'), ('Encadernação', 'Serviços'),
             ('Digitalização', 'Serviços')) v(nome, categoria)
where not exists (select 1 from public.produtos p where lower(p.nome) = lower(v.nome));
insert into public.produto_custos (produto_id, fornecedor_id, custo, padrao)
select p.id, null, null, true from public.produtos p
where p.venda_rapida and not exists (select 1 from public.produto_custos c where c.produto_id = p.id);

-- ---------------------------------------------------------------- caixa
create table public.caixa_sessoes (
  id uuid primary key default gen_random_uuid(),
  numero integer generated always as identity unique,
  aberto_em timestamptz not null default now(),
  aberto_por uuid not null references public.usuarios (id),
  fundo numeric(14, 2) not null check (fundo >= 0),
  fechado_em timestamptz,
  fechado_por uuid references public.usuarios (id),
  esperado numeric(14, 2),
  contado numeric(14, 2) check (contado >= 0),
  diferenca numeric(14, 2),
  justificativa text check (length(justificativa) <= 500),
  check ((fechado_em is null) = (contado is null) and (fechado_em is null) = (esperado is null))
);
-- Um caixa físico: no máximo uma sessão aberta.
create unique index caixa_sessoes_uma_aberta on public.caixa_sessoes ((fechado_em is null)) where fechado_em is null;
create index caixa_sessoes_aberto_idx on public.caixa_sessoes (aberto_em desc);

create table public.caixa_movimentos (
  id uuid primary key default gen_random_uuid(),
  sessao_id uuid not null references public.caixa_sessoes (id),
  tipo text not null check (tipo in ('suprimento', 'sangria')),
  valor numeric(14, 2) not null check (valor > 0),
  motivo text not null check (length(btrim(motivo)) between 1 and 300),
  registrado_por uuid not null references public.usuarios (id),
  criado_em timestamptz not null default now()
);
create index caixa_movimentos_sessao_idx on public.caixa_movimentos (sessao_id);

-- ---------------------------------------------------------------- vendas do balcão
create table public.vendas_balcao (
  id uuid primary key default gen_random_uuid(),
  numero integer generated always as identity unique,
  sessao_id uuid not null references public.caixa_sessoes (id),
  chave uuid not null unique,
  assinatura text not null,
  cliente_id uuid references public.clientes (id),
  cliente_nome text not null check (length(cliente_nome) between 1 and 200),
  tabela_id uuid not null references public.tabelas_preco (id),
  tabela_nome text not null,
  subtotal numeric(14, 2) not null check (subtotal > 0),
  desconto numeric(14, 2) not null default 0 check (desconto >= 0 and desconto < subtotal),
  total numeric(14, 2) not null check (total > 0 and total = subtotal - desconto),
  dinheiro_recebido numeric(14, 2) check (dinheiro_recebido >= 0),
  troco numeric(14, 2) not null default 0 check (troco >= 0),
  registrado_por uuid not null references public.usuarios (id),
  criado_em timestamptz not null default now(),
  cancelada_em timestamptz,
  cancelada_por uuid references public.usuarios (id),
  cancelada_motivo text check (length(cancelada_motivo) <= 300)
);
create index vendas_balcao_sessao_idx on public.vendas_balcao (sessao_id);
create index vendas_balcao_data_idx on public.vendas_balcao (criado_em);

create table public.venda_itens (
  id uuid primary key default gen_random_uuid(),
  venda_id uuid not null references public.vendas_balcao (id) on delete cascade,
  ordem smallint not null,
  produto_id uuid not null references public.produtos (id),
  descricao text not null,
  quantidade integer not null check (quantidade between 1 and 100000),
  preco_unitario numeric(14, 2) not null check (preco_unitario >= 0),
  total numeric(14, 2) not null check (total >= 0),
  tabela_id uuid not null references public.tabelas_preco (id),
  tabela_nome text not null,
  unique (venda_id, ordem)
);
create index venda_itens_produto_idx on public.venda_itens (produto_id);

-- Só o dono lê. custo nulo = custo não cadastrado na hora da venda (o lucro avisa).
create table public.venda_item_custos (
  item_id uuid primary key references public.venda_itens (id) on delete cascade,
  venda_id uuid not null references public.vendas_balcao (id) on delete cascade,
  custo_unitario numeric(14, 4),
  custo_total numeric(14, 2)
);
create index venda_item_custos_venda_idx on public.venda_item_custos (venda_id);

create table public.venda_pagamentos (
  id uuid primary key default gen_random_uuid(),
  venda_id uuid not null references public.vendas_balcao (id) on delete cascade,
  meio public.meio_recebimento not null check (meio in ('pix', 'dinheiro', 'debito', 'credito')),
  valor numeric(14, 2) not null check (valor > 0),
  parcelas smallint not null default 1 check (parcelas between 1 and 12),
  check (meio = 'credito' or parcelas = 1),
  unique (venda_id, meio)
);

-- Só o dono lê. taxa_pct nula = taxa não cadastrada na hora da venda.
create table public.venda_pagamento_taxas (
  pagamento_id uuid primary key references public.venda_pagamentos (id) on delete cascade,
  venda_id uuid not null references public.vendas_balcao (id) on delete cascade,
  taxa_pct numeric(6, 3),
  taxa_valor numeric(14, 2) not null default 0 check (taxa_valor >= 0)
);
create index venda_pagamento_taxas_venda_idx on public.venda_pagamento_taxas (venda_id);

-- Dinheiro de pedido recebido no balcão e despesa paga com dinheiro da gaveta entram no esperado da sessão.
alter table public.pedido_recebimentos add column caixa_sessao_id uuid references public.caixa_sessoes (id);
alter table public.despesa_pagamentos add column caixa_sessao_id uuid references public.caixa_sessoes (id);
create index pedido_recebimentos_caixa_idx on public.pedido_recebimentos (caixa_sessao_id) where caixa_sessao_id is not null;
create index despesa_pagamentos_caixa_idx on public.despesa_pagamentos (caixa_sessao_id) where caixa_sessao_id is not null;

-- ---------------------------------------------------------------- auditoria
create trigger produto_faixas_auditoria after insert or update or delete on public.produto_faixas
  for each row execute function public.registrar_auditoria();
create trigger caixa_sessoes_auditoria after insert or update on public.caixa_sessoes
  for each row execute function public.registrar_auditoria();
create trigger caixa_movimentos_auditoria after insert on public.caixa_movimentos
  for each row execute function public.registrar_auditoria();
create trigger vendas_balcao_auditoria after insert or update on public.vendas_balcao
  for each row execute function public.registrar_auditoria();

-- ---------------------------------------------------------------- privilégios (ninguém grava direto, só pelo servidor)
do $$
declare t text;
begin
  foreach t in array array['produto_faixas', 'caixa_sessoes', 'caixa_movimentos', 'vendas_balcao', 'venda_itens',
                           'venda_item_custos', 'venda_pagamentos', 'venda_pagamento_taxas']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
  foreach t in array array['produto_faixas', 'caixa_sessoes', 'caixa_movimentos', 'vendas_balcao', 'venda_itens', 'venda_pagamentos']
  loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.eh_equipe()))', t || '_ler', t);
  end loop;
  foreach t in array array['venda_item_custos', 'venda_pagamento_taxas']
  loop
    execute format('create policy %I on public.%I for select to authenticated using ((select public.eh_dono()))', t || '_ler', t);
  end loop;
end $$;
-- Faixas: o dono grava pela tela de Produtos (salvar_produto, como os preços).
grant insert, update, delete on public.produto_faixas to authenticated;
create policy produto_faixas_inserir on public.produto_faixas for insert to authenticated with check ((select public.eh_dono()));
create policy produto_faixas_alterar on public.produto_faixas for update to authenticated
  using ((select public.eh_dono())) with check ((select public.eh_dono()));
create policy produto_faixas_apagar on public.produto_faixas for delete to authenticated using ((select public.eh_dono()));

-- ================================================================ funções
-- Preço unitário de um produto numa tabela para a quantidade (faixa mais alta alcançada; senão o preço da tabela).
create function public.preco_balcao(p_produto uuid, p_tabela uuid, p_qtd integer) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(
    (select f.preco from public.produto_faixas f
     where f.produto_id = p_produto and f.tabela_id = p_tabela and f.a_partir_de <= p_qtd
     order by f.a_partir_de desc limit 1),
    (select pp.preco from public.produto_precos pp where pp.produto_id = p_produto and pp.tabela_id = p_tabela))
$$;

-- Dinheiro que deveria estar na gaveta.
create function public.caixa_esperado(p_sessao uuid) returns numeric
language sql stable set search_path = '' as $$
  select s.fundo
    + coalesce((select sum(vp.valor) from public.venda_pagamentos vp join public.vendas_balcao v on v.id = vp.venda_id
                where v.sessao_id = s.id and v.cancelada_em is null and vp.meio = 'dinheiro'), 0)
    + coalesce((select sum(r.valor) from public.pedido_recebimentos r where r.caixa_sessao_id = s.id and r.cancelado_em is null), 0)
    + coalesce((select sum(case m.tipo when 'suprimento' then m.valor else -m.valor end)
                from public.caixa_movimentos m where m.sessao_id = s.id), 0)
    - coalesce((select sum(g.valor) from public.despesa_pagamentos g where g.caixa_sessao_id = s.id and g.cancelado_em is null), 0)
  from public.caixa_sessoes s where s.id = p_sessao
$$;

-- Sessão aberta, travada para a operação (vendas, movimentos e fechamento passam um de cada vez).
create function public.caixa_aberto_travado() returns public.caixa_sessoes
language plpgsql set search_path = '' as $$
declare v public.caixa_sessoes;
begin
  select * into v from public.caixa_sessoes where fechado_em is null for update;
  if not found then
    raise exception 'O caixa está fechado. Abra o caixa para continuar.' using errcode = '55000';
  end if;
  return v;
end $$;

create function public.abrir_caixa(p_fundo numeric, p_ator uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v_id uuid;
begin
  if p_fundo is null or p_fundo < 0 then
    raise exception 'Informe o fundo de troco (zero ou mais).' using errcode = '23514';
  end if;
  perform 1 from public.caixa_sessoes where fechado_em is null for update;
  if found then
    raise exception 'O caixa já está aberto.' using errcode = '55000';
  end if;
  insert into public.caixa_sessoes (aberto_por, fundo) values (p_ator, round(p_fundo, 2)) returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'O caixa já está aberto.' using errcode = '55000';
end $$;

-- p: {tipo: suprimento | sangria, valor, motivo}
create function public.movimentar_caixa(p jsonb, p_ator uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.caixa_sessoes := public.caixa_aberto_travado();
  v_tipo text := p ->> 'tipo';
  v_valor numeric := nullif(p ->> 'valor', '')::numeric;
  v_id uuid;
begin
  if v_tipo is null or v_tipo not in ('suprimento', 'sangria') then
    raise exception 'Escolha suprimento ou sangria.' using errcode = '23514';
  end if;
  if v_valor is null or v_valor <= 0 then
    raise exception 'Informe um valor maior que zero.' using errcode = '23514';
  end if;
  if length(btrim(coalesce(p ->> 'motivo', ''))) = 0 then
    raise exception 'Informe o motivo.' using errcode = '23514';
  end if;
  if v_tipo = 'sangria' and v_valor > public.caixa_esperado(v.id) then
    raise exception 'A sangria passa do dinheiro na gaveta (%).', public.reais_br(public.caixa_esperado(v.id)) using errcode = '23514';
  end if;
  insert into public.caixa_movimentos (sessao_id, tipo, valor, motivo, registrado_por)
  values (v.id, v_tipo, round(v_valor, 2), left(btrim(p ->> 'motivo'), 300), p_ator)
  returning id into v_id;
  return v_id;
end $$;

-- p: {chave, cliente_id?, desconto, total?, dinheiro_recebido?, itens: [{produto_id, quantidade}],
--     pagamentos: [{meio, valor, parcelas?}]}
-- total (opcional) = o que a tela mostrou; se o preço mudou no meio do caminho, a venda é recusada.
create function public.finalizar_venda(p jsonb, p_ator uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v_chave uuid := nullif(p ->> 'chave', '')::uuid;
  v_assinatura text := md5((p - 'chave')::text);
  v_existente public.vendas_balcao;
  v_sessao public.caixa_sessoes;
  v_cliente public.clientes;
  v_tab_balcao uuid;
  v_tab_venda uuid;
  v_tab_nome text;
  v_itens jsonb := coalesce(p -> 'itens', '[]');
  v_pags jsonb := coalesce(p -> 'pagamentos', '[]');
  v_desconto numeric := coalesce(nullif(p ->> 'desconto', '')::numeric, 0);
  v_subtotal numeric := 0;
  v_total numeric;
  v_soma_pag numeric;
  v_dinheiro numeric;
  v_recebido numeric := nullif(p ->> 'dinheiro_recebido', '')::numeric;
  v_id uuid;
  v_numero integer;
  e jsonb;
  v_prod public.produtos;
  v_qtd integer;
  v_tab uuid;
  v_preco numeric;
  v_item uuid;
  v_ordem integer := 0;
  v_custo numeric;
  v_pag uuid;
  v_meio public.meio_recebimento;
  v_parcelas integer;
  v_taxa numeric;
begin
  if v_chave is null then
    raise exception 'Venda sem identificação. Atualize a página.' using errcode = '23514';
  end if;
  -- Trava o caixa primeiro: vendas da mesma sessão passam uma de cada vez (inclusive a mesma venda enviada duas vezes).
  v_sessao := public.caixa_aberto_travado();

  select * into v_existente from public.vendas_balcao where chave = v_chave;
  if found then
    if v_existente.assinatura = v_assinatura and v_existente.registrado_por = p_ator then
      return jsonb_build_object('id', v_existente.id, 'numero', v_existente.numero, 'total', v_existente.total,
                                'troco', v_existente.troco, 'repetida', true);
    end if;
    raise exception 'Esta venda já foi registrada com outros dados. Atualize a página.' using errcode = '23505';
  end if;

  select tabela_balcao_id into v_tab_balcao from public.configuracoes where id = 1;
  if v_tab_balcao is null then
    raise exception 'Escolha a tabela de preço do balcão em Configurações.' using errcode = '55000';
  end if;
  v_tab_venda := v_tab_balcao;
  if nullif(p ->> 'cliente_id', '') is not null then
    select * into v_cliente from public.clientes where id = (p ->> 'cliente_id')::uuid;
    if not found or not v_cliente.ativo then
      raise exception 'Cliente não encontrado ou inativo.' using errcode = '23514';
    end if;
    v_tab_venda := v_cliente.tabela_preco_id;
  end if;
  select nome into v_tab_nome from public.tabelas_preco where id = v_tab_venda;

  if jsonb_typeof(v_itens) <> 'array' or jsonb_array_length(v_itens) = 0 then
    raise exception 'Adicione ao menos um serviço.' using errcode = '23514';
  end if;
  if jsonb_array_length(v_itens) > 50 then
    raise exception 'No máximo 50 serviços por venda.' using errcode = '23514';
  end if;
  if (select count(distinct x ->> 'produto_id') from jsonb_array_elements(v_itens) x) <> jsonb_array_length(v_itens) then
    raise exception 'O mesmo serviço aparece duas vezes no carrinho.' using errcode = '23514';
  end if;
  if v_desconto < 0 then
    raise exception 'Desconto inválido.' using errcode = '23514';
  end if;

  insert into public.vendas_balcao (sessao_id, chave, assinatura, cliente_id, cliente_nome, tabela_id, tabela_nome,
                                    subtotal, desconto, total, registrado_por)
  values (v_sessao.id, v_chave, v_assinatura, v_cliente.id, coalesce(v_cliente.nome, 'Consumidor final'), v_tab_venda, v_tab_nome,
          1, 0, 1, p_ator)
  returning id, numero into v_id, v_numero;

  for e in select * from jsonb_array_elements(v_itens) loop
    v_ordem := v_ordem + 1;
    select * into v_prod from public.produtos where id = nullif(e ->> 'produto_id', '')::uuid;
    if not found or not v_prod.ativo or not v_prod.venda_rapida or v_prod.unidade <> 'unidade' then
      raise exception 'Serviço indisponível na venda rápida. Atualize a página.' using errcode = '23514';
    end if;
    v_qtd := (e ->> 'quantidade')::integer;
    if v_qtd is null or v_qtd < 1 or v_qtd > 100000 then
      raise exception 'Quantidade inválida em %.', v_prod.nome using errcode = '23514';
    end if;
    -- Cliente cadastrado: usa a tabela dele quando houver preço nela; senão a tabela do balcão.
    v_tab := v_tab_venda;
    v_preco := public.preco_balcao(v_prod.id, v_tab, v_qtd);
    if v_preco is null and v_tab <> v_tab_balcao then
      v_tab := v_tab_balcao;
      v_preco := public.preco_balcao(v_prod.id, v_tab, v_qtd);
    end if;
    if v_preco is null then
      raise exception '% está sem preço. Cadastre em Produtos.', v_prod.nome using errcode = '23514';
    end if;
    insert into public.venda_itens (venda_id, ordem, produto_id, descricao, quantidade, preco_unitario, total, tabela_id, tabela_nome)
    values (v_id, v_ordem, v_prod.id, v_prod.nome, v_qtd, v_preco, round(v_qtd * v_preco, 2), v_tab,
            (select nome from public.tabelas_preco where id = v_tab))
    returning id into v_item;
    v_subtotal := v_subtotal + round(v_qtd * v_preco, 2);
    select c.custo into v_custo from public.produto_custos c where c.produto_id = v_prod.id and c.padrao and c.ativo;
    insert into public.venda_item_custos (item_id, venda_id, custo_unitario, custo_total)
    values (v_item, v_id, v_custo, round(v_qtd * v_custo, 2));
  end loop;

  if v_subtotal <= 0 then
    raise exception 'O total da venda precisa ser maior que zero.' using errcode = '23514';
  end if;
  if v_desconto >= v_subtotal then
    raise exception 'O desconto precisa ser menor que o subtotal (%).', public.reais_br(v_subtotal) using errcode = '23514';
  end if;
  v_total := v_subtotal - round(v_desconto, 2);
  if nullif(p ->> 'total', '') is not null and (p ->> 'total')::numeric <> v_total then
    raise exception 'Os preços mudaram. Confira o carrinho: total atual %.', public.reais_br(v_total) using errcode = '23514';
  end if;

  if jsonb_typeof(v_pags) <> 'array' or jsonb_array_length(v_pags) = 0 or jsonb_array_length(v_pags) > 4 then
    raise exception 'Informe a forma de pagamento.' using errcode = '23514';
  end if;
  if (select count(distinct x ->> 'meio') from jsonb_array_elements(v_pags) x) <> jsonb_array_length(v_pags) then
    raise exception 'A mesma forma de pagamento aparece duas vezes.' using errcode = '23514';
  end if;
  select sum((x ->> 'valor')::numeric) into v_soma_pag from jsonb_array_elements(v_pags) x;
  if v_soma_pag is distinct from v_total then
    raise exception 'Os pagamentos (%) precisam somar o total (%).', public.reais_br(coalesce(v_soma_pag, 0)), public.reais_br(v_total)
      using errcode = '23514';
  end if;

  for e in select * from jsonb_array_elements(v_pags) loop
    if e ->> 'meio' not in ('pix', 'dinheiro', 'debito', 'credito') then
      raise exception 'Forma de pagamento inválida.' using errcode = '23514';
    end if;
    v_meio := (e ->> 'meio')::public.meio_recebimento;
    v_parcelas := case when v_meio = 'credito' then coalesce(nullif(e ->> 'parcelas', '')::integer, 1) else 1 end;
    if v_parcelas not between 1 and 12 then
      raise exception 'Parcelas do cartão: de 1 a 12.' using errcode = '23514';
    end if;
    if (e ->> 'valor')::numeric <= 0 then
      raise exception 'Cada pagamento precisa ser maior que zero.' using errcode = '23514';
    end if;
    insert into public.venda_pagamentos (venda_id, meio, valor, parcelas)
    values (v_id, v_meio, (e ->> 'valor')::numeric, v_parcelas) returning id into v_pag;
    if v_meio in ('debito', 'credito') then
      v_taxa := public.taxa_cartao(v_meio, v_parcelas);
      insert into public.venda_pagamento_taxas (pagamento_id, venda_id, taxa_pct, taxa_valor)
      values (v_pag, v_id, v_taxa, coalesce(round((e ->> 'valor')::numeric * v_taxa / 100, 2), 0));
    end if;
  end loop;

  select valor into v_dinheiro from public.venda_pagamentos where venda_id = v_id and meio = 'dinheiro';
  if v_dinheiro is not null then
    if v_recebido is null or v_recebido < v_dinheiro then
      raise exception 'O dinheiro recebido é menor que a parte em dinheiro (%).', public.reais_br(v_dinheiro) using errcode = '23514';
    end if;
  else
    v_recebido := null;
  end if;

  update public.vendas_balcao set subtotal = v_subtotal, desconto = round(v_desconto, 2), total = v_total,
    dinheiro_recebido = v_recebido, troco = coalesce(v_recebido - v_dinheiro, 0)
  where id = v_id;
  return jsonb_build_object('id', v_id, 'numero', v_numero, 'total', v_total, 'troco', coalesce(v_recebido - v_dinheiro, 0),
                            'repetida', false);
end $$;

-- Atendente cancela vendas do caixa aberto; depois do fechamento, só o dono.
create function public.cancelar_venda(p_id uuid, p_motivo text, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.vendas_balcao;
  v_fechada boolean;
begin
  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo do cancelamento.' using errcode = '23514';
  end if;
  -- Mesma ordem de travas da venda e do fechamento: primeiro o caixa, depois a venda.
  select (s.fechado_em is not null) into v_fechada
  from public.caixa_sessoes s join public.vendas_balcao x on x.sessao_id = s.id where x.id = p_id
  for update of s;
  if not found then
    raise exception 'Venda não encontrada.' using errcode = 'P0002';
  end if;
  select * into v from public.vendas_balcao where id = p_id for update;
  if v.cancelada_em is not null then return; end if;
  if v_fechada and v_perfil <> 'dono' then
    raise exception 'O caixa desta venda já foi fechado. Somente um dono pode cancelar.' using errcode = '42501';
  end if;
  update public.vendas_balcao set cancelada_em = now(), cancelada_por = p_ator, cancelada_motivo = left(btrim(p_motivo), 300)
  where id = p_id;
end $$;

-- p: {contado, justificativa}
create function public.fechar_caixa(p jsonb, p_ator uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.caixa_sessoes := public.caixa_aberto_travado();
  v_contado numeric := nullif(p ->> 'contado', '')::numeric;
  v_esperado numeric;
  v_just text := nullif(btrim(coalesce(p ->> 'justificativa', '')), '');
begin
  if v_contado is null or v_contado < 0 then
    raise exception 'Informe o dinheiro contado na gaveta.' using errcode = '23514';
  end if;
  v_esperado := public.caixa_esperado(v.id);
  if round(v_contado, 2) <> v_esperado and v_just is null then
    raise exception 'Há diferença de %. Explique o motivo para fechar.', public.reais_br(round(v_contado, 2) - v_esperado)
      using errcode = '23514';
  end if;
  update public.caixa_sessoes set fechado_em = now(), fechado_por = p_ator, esperado = v_esperado, contado = round(v_contado, 2),
    diferenca = round(v_contado, 2) - v_esperado, justificativa = left(v_just, 500)
  where id = v.id;
  return jsonb_build_object('id', v.id, 'esperado', v_esperado, 'contado', round(v_contado, 2),
                            'diferenca', round(v_contado, 2) - v_esperado);
end $$;

-- Recebimento de pedido em dinheiro, no dia, com o caixa aberto: entra na gaveta.
create function public.ligar_recebimento_caixa() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.meio = 'dinheiro' and new.recebido_em = public.hoje_bahia() and new.caixa_sessao_id is null then
    select id into new.caixa_sessao_id from public.caixa_sessoes where fechado_em is null for update;
  end if;
  return new;
end $$;
create trigger pedido_recebimentos_caixa before insert on public.pedido_recebimentos
  for each row execute function public.ligar_recebimento_caixa();

-- ---------------------------------------------------------------- pagar despesa (substitui a da etapa 4)
-- p: {valor, pago_em, forma, observacao, do_caixa}. do_caixa = dinheiro tirado da gaveta do caixa aberto (hoje).
create or replace function public.pagar_despesa(p_id uuid, p jsonb, p_ator uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.despesas;
  v_valor numeric := nullif(p ->> 'valor', '')::numeric;
  v_data date := coalesce(nullif(p ->> 'pago_em', '')::date, public.hoje_bahia());
  v_forma public.meio_recebimento := coalesce(nullif(p ->> 'forma', ''), 'pix')::public.meio_recebimento;
  v_do_caixa boolean := coalesce((p ->> 'do_caixa')::boolean, false);
  v_sessao public.caixa_sessoes;
  v_pago numeric;
  v_novo uuid;
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode pagar despesas.' using errcode = '42501';
  end if;
  if v_do_caixa then
    v_sessao := public.caixa_aberto_travado();
  end if;
  select * into v from public.despesas where id = p_id for update;
  if not found then
    raise exception 'Despesa não encontrada.' using errcode = 'P0002';
  end if;
  if v.cancelada_em is not null then
    raise exception 'Despesa cancelada.' using errcode = '55000';
  end if;
  if v.valor is null then
    raise exception 'Informe o valor da despesa antes de pagar.' using errcode = '55000';
  end if;
  if v_valor is null or v_valor <= 0 then
    raise exception 'Informe um valor maior que zero.' using errcode = '23514';
  end if;
  select coalesce(sum(valor), 0) into v_pago from public.despesa_pagamentos where despesa_id = p_id and cancelado_em is null;
  if v_valor > v.valor - v_pago then
    raise exception 'O valor passa do que falta pagar (%).', public.reais_br(v.valor - v_pago) using errcode = '23514';
  end if;
  if v_data > public.hoje_bahia() then
    raise exception 'A data do pagamento não pode ser no futuro.' using errcode = '23514';
  end if;
  if v_do_caixa then
    if v_forma <> 'dinheiro' or v_data <> public.hoje_bahia() then
      raise exception 'Dinheiro do caixa: use a forma Dinheiro e a data de hoje.' using errcode = '23514';
    end if;
    if v_valor > public.caixa_esperado(v_sessao.id) then
      raise exception 'Não há esse dinheiro na gaveta (%).', public.reais_br(public.caixa_esperado(v_sessao.id)) using errcode = '23514';
    end if;
  end if;
  insert into public.despesa_pagamentos (despesa_id, valor, pago_em, forma, observacao, registrado_por, caixa_sessao_id)
  values (p_id, v_valor, v_data, v_forma, nullif(btrim(p ->> 'observacao'), ''), p_ator, case when v_do_caixa then v_sessao.id end)
  returning id into v_novo;
  return v_novo;
end $$;

-- ---------------------------------------------------------------- situação do caixa (tela da venda rápida)
create function public.caixa_situacao() returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'sessao', (select jsonb_build_object(
                 'id', s.id, 'numero', s.numero, 'aberto_em', s.aberto_em, 'aberto_por', u.nome, 'fundo', s.fundo,
                 'esperado', public.caixa_esperado(s.id),
                 'vendas', (select count(*) from public.vendas_balcao v where v.sessao_id = s.id and v.cancelada_em is null),
                 'vendido', (select coalesce(sum(v.total), 0) from public.vendas_balcao v where v.sessao_id = s.id and v.cancelada_em is null),
                 'formas', (select coalesce(jsonb_object_agg(meio::text, valor), '{}') from (
                              select vp.meio, sum(vp.valor) as valor from public.venda_pagamentos vp
                              join public.vendas_balcao v on v.id = vp.venda_id
                              where v.sessao_id = s.id and v.cancelada_em is null group by vp.meio) f),
                 'dinheiro_vendas', (select coalesce(sum(vp.valor), 0) from public.venda_pagamentos vp join public.vendas_balcao v on v.id = vp.venda_id
                                     where v.sessao_id = s.id and v.cancelada_em is null and vp.meio = 'dinheiro'),
                 'dinheiro_pedidos', (select coalesce(sum(r.valor), 0) from public.pedido_recebimentos r
                                      where r.caixa_sessao_id = s.id and r.cancelado_em is null),
                 'suprimentos', (select coalesce(sum(m.valor), 0) from public.caixa_movimentos m where m.sessao_id = s.id and m.tipo = 'suprimento'),
                 'sangrias', (select coalesce(sum(m.valor), 0) from public.caixa_movimentos m where m.sessao_id = s.id and m.tipo = 'sangria'),
                 'despesas', (select coalesce(sum(g.valor), 0) from public.despesa_pagamentos g
                              where g.caixa_sessao_id = s.id and g.cancelado_em is null))
               from public.caixa_sessoes s join public.usuarios u on u.id = s.aberto_por where s.fechado_em is null),
    'ultimo', (select jsonb_build_object('numero', s.numero, 'fechado_em', s.fechado_em, 'contado', s.contado, 'diferenca', s.diferenca)
               from public.caixa_sessoes s where s.fechado_em is not null order by s.fechado_em desc limit 1))
$$;

-- ---------------------------------------------------------------- lucro das vendas do balcão
create function public.lucros_balcao(p_inicio date, p_fim date) returns table (
  venda_id uuid, numero integer, dia date, cliente_id uuid, cliente_nome text, tabela_nome text, total numeric,
  custo_itens numeric, custo_incompleto boolean, taxas numeric, taxa_pendente boolean, lucro numeric)
language sql stable set search_path = '' as $$
  select v.id, v.numero, public.dia_bahia(v.criado_em), v.cliente_id, v.cliente_nome, v.tabela_nome, v.total,
         coalesce(ci.custo, 0), coalesce(ci.incompleto, true), coalesce(tx.taxas, 0), coalesce(tx.pendente, false),
         v.total - coalesce(ci.custo, 0) - coalesce(tx.taxas, 0)
  from public.vendas_balcao v
  left join lateral (select sum(k.custo_total) as custo, bool_or(k.custo_total is null) as incompleto
                     from public.venda_item_custos k where k.venda_id = v.id) ci on true
  left join lateral (select sum(t.taxa_valor) as taxas, bool_or(t.taxa_pct is null) as pendente
                     from public.venda_pagamento_taxas t where t.venda_id = v.id) tx on true
  where v.cancelada_em is null and public.dia_bahia(v.criado_em) between p_inicio and p_fim
$$;

-- ---------------------------------------------------------------- movimentos de caixa: vendas do balcão entram como recebimento
create or replace function public.movimentos_caixa(p_inicio date, p_fim date) returns table (
  tipo text, id uuid, data date, descricao text, detalhe text, forma text, valor numeric, taxa numeric, pedido_id uuid, quem text)
language sql stable set search_path = '' as $$
  select 'recebimento', r.id, r.recebido_em, 'Pedido ' || p.numero || ' · ' || p.cliente_nome,
         case when r.meio = 'credito' and r.parcelas > 1 then r.parcelas || 'x' end,
         r.meio::text, r.valor, coalesce(t.taxa_valor, 0), p.id, u.nome
  from public.pedido_recebimentos r join public.pedidos p on p.id = r.pedido_id
  left join public.recebimento_taxas t on t.recebimento_id = r.id
  left join public.usuarios u on u.id = r.registrado_por
  where r.cancelado_em is null and r.recebido_em between p_inicio and p_fim
  union all
  select 'recebimento', vp.id, public.dia_bahia(v.criado_em), 'Balcão · venda ' || v.numero || ' · ' || v.cliente_nome,
         case when vp.meio = 'credito' and vp.parcelas > 1 then vp.parcelas || 'x' end,
         vp.meio::text, vp.valor, coalesce(t.taxa_valor, 0), null, u.nome
  from public.venda_pagamentos vp join public.vendas_balcao v on v.id = vp.venda_id
  left join public.venda_pagamento_taxas t on t.pagamento_id = vp.id
  left join public.usuarios u on u.id = v.registrado_por
  where v.cancelada_em is null and public.dia_bahia(v.criado_em) between p_inicio and p_fim
  union all
  select 'fornecedor', c.id, c.pago_em, c.descricao, null, coalesce(c.forma::text, 'outro'), c.valor, 0, co.pedido_id, u.nome
  from public.contas_pagar c left join public.compras co on co.id = c.compra_id
  left join public.usuarios u on u.id = c.pago_por
  where c.situacao = 'paga' and c.pago_em between p_inicio and p_fim
  union all
  select 'despesa', g.id, g.pago_em, d.descricao, cat.nome, g.forma::text, g.valor, 0, d.pedido_id, u.nome
  from public.despesa_pagamentos g join public.despesas d on d.id = g.despesa_id
  join public.categorias_despesa cat on cat.id = d.categoria_id
  left join public.usuarios u on u.id = g.registrado_por
  where g.cancelado_em is null and g.pago_em between p_inicio and p_fim
  union all
  select 'retirada', x.id, x.retirado_em, 'Retirada · ' || x.socio, x.observacao, x.forma::text, x.valor, 0, null, u.nome
  from public.retiradas_socios x left join public.usuarios u on u.id = x.registrado_por
  where x.cancelado_em is null and x.retirado_em between p_inicio and p_fim
$$;

-- ---------------------------------------------------------------- resumo do período com o balcão
-- "vendido", "custo_itens", "taxas" e "lucro_pedidos" (lucro das vendas) passam a somar pedidos + balcão.
create or replace function public.resumo_periodo(p_inicio date, p_fim date, p_com_despesas boolean) returns jsonb
language sql stable set search_path = '' as $$
  with l as (select * from public.lucros_pedidos(p_inicio, p_fim)),
  b as (select * from public.lucros_balcao(p_inicio, p_fim)),
  d as (
    select coalesce(sum(valor), 0) as valor, count(*) filter (where valor is null) as a_definir
    from public.despesas
    where p_com_despesas and tipo = 'operacional' and cancelada_em is null and competencia between date_trunc('month', p_inicio)::date and p_fim),
  m as (select * from public.movimentos_caixa(p_inicio, p_fim))
  select jsonb_build_object(
    'pedidos', (select count(*) from l),
    'vendas_balcao', (select count(*) from b),
    'vendido_balcao', (select coalesce(sum(total), 0) from b),
    'vendido', (select coalesce(sum(total), 0) from l) + (select coalesce(sum(total), 0) from b),
    'custo_itens', (select coalesce(sum(custo_itens), 0) from l) + (select coalesce(sum(custo_itens), 0) from b),
    'frete', (select coalesce(sum(frete + ajuste), 0) from l),
    'taxas', (select coalesce(sum(taxas), 0) from l) + (select coalesce(sum(taxas), 0) from b),
    'despesas_pedidos', (select coalesce(sum(despesas), 0) from l),
    'lucro_pedidos', (select coalesce(sum(lucro), 0) from l) + (select coalesce(sum(lucro), 0) from b),
    'custo_incompleto', (select count(*) filter (where custo_incompleto) from l) + (select count(*) filter (where custo_incompleto) from b),
    'taxa_pendente', (select count(*) filter (where taxa_pendente) from l) + (select count(*) filter (where taxa_pendente) from b),
    'despesas_operacionais', (select valor from d),
    'despesas_a_definir', (select a_definir from d),
    'lucro', (select coalesce(sum(lucro), 0) from l) + (select coalesce(sum(lucro), 0) from b) - (select valor from d),
    'recebido', (select coalesce(sum(valor), 0) from m where tipo = 'recebimento'),
    'taxas_recebidas', (select coalesce(sum(taxa), 0) from m where tipo = 'recebimento'),
    'entradas', (select coalesce(sum(valor - taxa), 0) from m where tipo = 'recebimento'),
    'saidas_fornecedores', (select coalesce(sum(valor), 0) from m where tipo = 'fornecedor'),
    'saidas_despesas', (select coalesce(sum(valor), 0) from m where tipo = 'despesa'),
    'retiradas', (select coalesce(sum(valor), 0) from m where tipo = 'retirada'),
    'saidas', (select coalesce(sum(valor), 0) from m where tipo <> 'recebimento'))
$$;

-- ---------------------------------------------------------------- painel do financeiro com o balcão
create or replace function public.financeiro_mes(p_mes date) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_ini date := date_trunc('month', p_mes)::date;
  v_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_ant_ini date := (date_trunc('month', p_mes) - interval '1 month')::date;
  v_ant_fim date := (date_trunc('month', p_mes) - interval '1 day')::date;
  v_hoje date := public.hoje_bahia();
  v_ano_ini date := date_trunc('year', p_mes)::date;
  v_ano_fim date := (date_trunc('year', p_mes) + interval '1 year - 1 day')::date;
  v_atual jsonb;
  v_res jsonb;
begin
  v_atual := public.resumo_periodo(v_ini, v_fim, true);
  select jsonb_build_object(
    'mes', v_ini,
    'atual', v_atual,
    'anterior', public.resumo_periodo(v_ant_ini, v_ant_fim, true),
    'receber', (select jsonb_build_object('total', coalesce(sum(saldo), 0), 'titulos', count(*),
                       'atrasado', coalesce(sum(saldo) filter (where atrasado), 0), 'atrasados', count(*) filter (where atrasado))
                from public.contas_receber(v_hoje)),
    'pagar', (select jsonb_build_object(
                'vencidas', coalesce(sum(saldo) filter (where vence_em < v_hoje), 0),
                'qtd_vencidas', count(*) filter (where vence_em < v_hoje),
                'semana', coalesce(sum(saldo) filter (where vence_em between v_hoje and v_hoje + 7), 0),
                'qtd_semana', count(*) filter (where vence_em between v_hoje and v_hoje + 7),
                'a_definir', count(*) filter (where valor is null))
              from public.contas_a_pagar()),
    'fluxo', (select coalesce(jsonb_agg(jsonb_build_object('mes', m.mes, 'entradas', coalesce(x.entradas, 0), 'saidas', coalesce(x.saidas, 0)) order by m.mes), '[]')
              from generate_series(v_ini - interval '11 months', v_ini, interval '1 month') as m(mes)
              left join lateral (
                select sum(valor - taxa) filter (where tipo = 'recebimento') as entradas, sum(valor) filter (where tipo <> 'recebimento') as saidas
                from public.movimentos_caixa(m.mes::date, (m.mes + interval '1 month - 1 day')::date)) x on true),
    'formas', (select coalesce(jsonb_agg(jsonb_build_object('forma', forma, 'valor', valor, 'taxa', taxa) order by valor desc), '[]')
               from (select forma, sum(valor) as valor, sum(taxa) as taxa from public.movimentos_caixa(v_ini, v_fim)
                     where tipo = 'recebimento' group by forma) f),
    'produtos', (select coalesce(jsonb_agg(to_jsonb(r) order by r.lucro desc nulls last), '[]') from (
                   select produto_id, max(nome) as nome, sum(itens)::integer as itens, sum(vendido) as vendido,
                          sum(custo) as custo, sum(vendido) - sum(custo) as lucro, bool_or(incompleto) as incompleto
                   from (
                     select i.produto_id, i.descricao as nome, 1 as itens, i.total as vendido, k.custo_total as custo,
                            k.custo_total is null as incompleto
                     from public.pedido_itens i join public.pedidos p on p.id = i.pedido_id
                     left join public.pedido_item_custos k on k.item_id = i.id
                     where p.etapa <> 'cancelado' and public.dia_bahia(p.criado_em) between v_ini and v_fim
                     union all
                     select i.produto_id, i.descricao, 1, i.total, k.custo_total, k.custo_total is null
                     from public.venda_itens i join public.vendas_balcao v on v.id = i.venda_id
                     left join public.venda_item_custos k on k.item_id = i.id
                     where v.cancelada_em is null and public.dia_bahia(v.criado_em) between v_ini and v_fim) t
                   group by produto_id order by lucro desc nulls last limit 10) r),
    'origem', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from (
                 select origem, sum(vendido) as vendido, sum(vendido) - sum(custo) as lucro from (
                   select case when i.fornecedor_id is null then 'casa' else 'terceirizado' end as origem, i.total as vendido, k.custo_total as custo
                   from public.pedido_itens i join public.pedidos p on p.id = i.pedido_id
                   left join public.pedido_item_custos k on k.item_id = i.id
                   where p.etapa <> 'cancelado' and public.dia_bahia(p.criado_em) between v_ini and v_fim
                   union all
                   select 'casa', i.total, k.custo_total
                   from public.venda_itens i join public.vendas_balcao v on v.id = i.venda_id
                   left join public.venda_item_custos k on k.item_id = i.id
                   where v.cancelada_em is null and public.dia_bahia(v.criado_em) between v_ini and v_fim) t
                 group by origem) r),
    'tabelas', (select coalesce(jsonb_agg(to_jsonb(r) order by r.vendido desc), '[]') from (
                  select nome, sum(pedidos)::integer as pedidos, sum(balcao)::integer as balcao, sum(vendido) as vendido, sum(lucro) as lucro from (
                    select tabela_nome as nome, 1 as pedidos, 0 as balcao, total as vendido, lucro from public.lucros_pedidos(v_ini, v_fim)
                    union all
                    select tabela_nome, 0, 1, total, lucro from public.lucros_balcao(v_ini, v_fim)) t
                  group by nome) r),
    'clientes', (select coalesce(jsonb_agg(to_jsonb(r) order by r.vendido desc), '[]') from (
                   select cliente_id, max(nome) as nome, sum(pedidos)::integer as pedidos, sum(balcao)::integer as balcao,
                          sum(vendido) as vendido, sum(lucro) as lucro from (
                     select cliente_id, cliente_nome as nome, 1 as pedidos, 0 as balcao, total as vendido, lucro
                     from public.lucros_pedidos(v_ini, v_fim)
                     union all
                     select cliente_id, case when cliente_id is null then 'Consumidor final (balcão)' else cliente_nome end, 0, 1, total, lucro
                     from public.lucros_balcao(v_ini, v_fim)) t
                   group by cliente_id order by sum(vendido) desc limit 10) r),
    'retiradas', (select coalesce(jsonb_agg(jsonb_build_object('socio', s.socio, 'valor', coalesce(x.valor, 0)) order by s.ordem), '[]')
                  from public.configuracoes c cross join lateral unnest(c.socios) with ordinality as s(socio, ordem)
                  left join lateral (select sum(valor) as valor from public.retiradas_socios r
                                     where r.cancelado_em is null and r.socio = s.socio and r.retirado_em between v_ini and v_fim) x on true
                  where c.id = 1),
    'mei', (select jsonb_build_object('ano', extract(year from v_ini)::integer, 'limite', c.limite_mei,
                     'vendido', (select coalesce(sum(total), 0) from public.lucros_pedidos(v_ano_ini, v_ano_fim))
                                + (select coalesce(sum(total), 0) from public.lucros_balcao(v_ano_ini, v_ano_fim)))
            from public.configuracoes c where c.id = 1),
    'equilibrio', (select case when (v_atual ->> 'vendido')::numeric > 0 and (v_atual ->> 'lucro_pedidos')::numeric > 0
                               then round((v_atual ->> 'despesas_operacionais')::numeric
                                          / ((v_atual ->> 'lucro_pedidos')::numeric / (v_atual ->> 'vendido')::numeric), 2) end))
  into v_res;
  return v_res;
end $$;

-- ---------------------------------------------------------------- salvar_produto com faixas de quantidade (substitui a da etapa 2)
create or replace function public.salvar_produto(p jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_usa_laser boolean := coalesce((p ->> 'usa_laser')::boolean, false);
  v_papel public.papel_produto := coalesce(nullif(p ->> 'papel', ''), 'principal')::public.papel_produto;
begin
  if not public.eh_dono() then
    raise exception 'Somente o dono pode alterar produtos.' using errcode = '42501';
  end if;

  if v_id is null then
    insert into public.produtos (nome, categoria, unidade, tipo, venda_rapida, ativo, cobrar_area_consumida,
                                 margem_corte_cm, sobreposicao_emenda_cm, usa_laser, tempo_corte_min, forma_laser_padrao, papel)
    values (btrim(p ->> 'nome'), nullif(btrim(p ->> 'categoria'), ''), (p ->> 'unidade')::public.unidade_venda,
            (p ->> 'tipo')::public.tipo_producao, coalesce((p ->> 'venda_rapida')::boolean, false),
            coalesce((p ->> 'ativo')::boolean, true), coalesce((p ->> 'cobrar_area_consumida')::boolean, true),
            coalesce((p ->> 'margem_corte_cm')::numeric, 0), coalesce((p ->> 'sobreposicao_emenda_cm')::numeric, 0),
            v_usa_laser, (p ->> 'tempo_corte_min')::numeric,
            case when v_usa_laser then (p ->> 'forma_laser_padrao')::public.forma_laser end, v_papel)
    returning id into v_id;
  else
    update public.produtos set
      nome = btrim(p ->> 'nome'),
      categoria = nullif(btrim(p ->> 'categoria'), ''),
      unidade = (p ->> 'unidade')::public.unidade_venda,
      tipo = (p ->> 'tipo')::public.tipo_producao,
      venda_rapida = coalesce((p ->> 'venda_rapida')::boolean, false),
      ativo = coalesce((p ->> 'ativo')::boolean, true),
      cobrar_area_consumida = coalesce((p ->> 'cobrar_area_consumida')::boolean, true),
      margem_corte_cm = coalesce((p ->> 'margem_corte_cm')::numeric, 0),
      sobreposicao_emenda_cm = coalesce((p ->> 'sobreposicao_emenda_cm')::numeric, 0),
      usa_laser = v_usa_laser,
      tempo_corte_min = (p ->> 'tempo_corte_min')::numeric,
      forma_laser_padrao = case when v_usa_laser then (p ->> 'forma_laser_padrao')::public.forma_laser end,
      papel = v_papel
    where id = v_id;
    if not found then
      raise exception 'Produto não encontrado.' using errcode = 'P0002';
    end if;
  end if;

  delete from public.produto_precos pp
  where pp.produto_id = v_id
    and pp.tabela_id not in (select (e ->> 'tabela_id')::uuid from jsonb_array_elements(coalesce(p -> 'precos', '[]')) e);
  insert into public.produto_precos (produto_id, tabela_id, preco)
  select v_id, (e ->> 'tabela_id')::uuid, (e ->> 'preco')::numeric
  from jsonb_array_elements(coalesce(p -> 'precos', '[]')) e
  on conflict (produto_id, tabela_id) do update set preco = excluded.preco
    where public.produto_precos.preco is distinct from excluded.preco;

  update public.produto_custos set padrao = false where produto_id = v_id and padrao;
  delete from public.produto_custos pc
  where pc.produto_id = v_id
    and pc.id not in (select (e ->> 'id')::uuid from jsonb_array_elements(coalesce(p -> 'custos', '[]')) e
                      where nullif(e ->> 'id', '') is not null);
  update public.produto_custos pc set
    fornecedor_id = nullif(e ->> 'fornecedor_id', '')::uuid,
    custo = (e ->> 'custo')::numeric,
    padrao = coalesce((e ->> 'padrao')::boolean, false)
  from jsonb_array_elements(coalesce(p -> 'custos', '[]')) e
  where nullif(e ->> 'id', '') is not null and pc.id = (e ->> 'id')::uuid and pc.produto_id = v_id;
  insert into public.produto_custos (produto_id, fornecedor_id, custo, padrao)
  select v_id, nullif(e ->> 'fornecedor_id', '')::uuid, (e ->> 'custo')::numeric, coalesce((e ->> 'padrao')::boolean, false)
  from jsonb_array_elements(coalesce(p -> 'custos', '[]')) e
  where nullif(e ->> 'id', '') is null;

  delete from public.produto_larguras where produto_id = v_id;
  insert into public.produto_larguras (produto_id, fornecedor_id, largura_m)
  select v_id, nullif(e ->> 'fornecedor_id', '')::uuid, (e ->> 'largura_m')::numeric
  from jsonb_array_elements(coalesce(p -> 'larguras', '[]')) e;

  -- Faixas de quantidade (só para produtos por unidade); a lista enviada substitui a anterior.
  delete from public.produto_faixas where produto_id = v_id;
  if (p ->> 'unidade') = 'unidade' then
    insert into public.produto_faixas (produto_id, tabela_id, a_partir_de, preco)
    select v_id, (e ->> 'tabela_id')::uuid, (e ->> 'a_partir_de')::integer, (e ->> 'preco')::numeric
    from jsonb_array_elements(coalesce(p -> 'faixas', '[]')) e;
  end if;

  return v_id;
end $$;

-- ---------------------------------------------------------------- execução só pelo servidor
do $$
declare f text;
begin
  foreach f in array array[
    'public.preco_balcao(uuid, uuid, integer)', 'public.caixa_esperado(uuid)', 'public.caixa_aberto_travado()',
    'public.abrir_caixa(numeric, uuid)', 'public.movimentar_caixa(jsonb, uuid)', 'public.finalizar_venda(jsonb, uuid)',
    'public.cancelar_venda(uuid, text, uuid)', 'public.fechar_caixa(jsonb, uuid)', 'public.ligar_recebimento_caixa()',
    'public.caixa_situacao()', 'public.lucros_balcao(date, date)',
    'public.pagar_despesa(uuid, jsonb, uuid)', 'public.movimentos_caixa(date, date)',
    'public.resumo_periodo(date, date, boolean)', 'public.financeiro_mes(date)']
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
