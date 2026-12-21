-- INNOVAX · Etapa 2 (orçamentos) para colar no SQL Editor do Supabase, projeto INNOVAX.
-- Equivale à migração supabase/migrations/20261220120000_etapa2_orcamentos.sql. Rodar uma vez.

-- INNOVAX · Etapa 2 · Orçamentos.
-- O servidor do sistema calcula preços e custos e grava pelas funções abaixo, que só a chave
-- secreta (service_role) executa. Usuários logados apenas leem, conforme o perfil:
-- equipe lê orçamentos e itens; só o dono lê os custos copiados no orçamento.

-- ---------------------------------------------------------------- cadastros
create type public.papel_produto as enum ('principal', 'adicional', 'aplicacao');
alter table public.produtos add column papel public.papel_produto not null default 'principal';

-- Tabela que já inclui a aplicação no preço (ex.: Cliente final com aplicação).
alter table public.tabelas_preco add column inclui_aplicacao boolean not null default false;
update public.tabelas_preco set inclui_aplicacao = true where lower(btrim(nome)) = 'cliente final com aplicação';

alter table public.configuracoes
  add column validade_padrao_dias integer not null default 7 check (validade_padrao_dias between 1 and 365),
  add column prazo_padrao_texto text not null default 'Até {dias} dias úteis após aprovação da arte e pagamento da entrada.'
    check (length(prazo_padrao_texto) <= 300),
  add column observacoes_padrao text not null default '' check (length(observacoes_padrao) <= 2000),
  add column pdf_rodape text not null default 'Comunicação visual | Simão Dias - SE | @innovax_grafica'
    check (length(pdf_rodape) <= 200);

-- ---------------------------------------------------------------- orçamentos
create type public.status_orcamento as enum ('rascunho', 'enviado', 'aprovado', 'recusado', 'cancelado');
-- padrao = 50% + 50% ou total no cartão; metade = só 50% + 50%; cartao = total no cartão; outra = texto livre.
create type public.condicao_pagamento as enum ('padrao', 'metade', 'cartao', 'outra');

create table public.orcamento_contadores (
  ano integer primary key,
  ultimo integer not null default 0
);

create table public.orcamentos (
  id uuid primary key default gen_random_uuid(),
  ano integer not null,
  sequencial integer not null check (sequencial > 0),
  numero text generated always as (ano::text || '-' || lpad(sequencial::text, 4, '0')) stored,
  cliente_id uuid not null references public.clientes (id),
  tabela_preco_id uuid not null references public.tabelas_preco (id),
  cliente_nome text not null,
  cliente_whatsapp text,
  cliente_endereco text,
  tabela_nome text not null,
  status public.status_orcamento not null default 'rascunho',
  emissao date not null,
  validade_ate date not null,
  prazo_dias integer check (prazo_dias between 0 and 365),
  prazo_texto text not null check (length(prazo_texto) <= 300),
  condicao public.condicao_pagamento not null default 'padrao',
  condicao_texto text check (length(condicao_texto) <= 500),
  observacoes text check (length(observacoes) <= 2000),
  subtotal numeric(14, 2) not null check (subtotal >= 0),
  desconto numeric(14, 2) not null default 0 check (desconto >= 0),
  desconto_motivo text check (length(desconto_motivo) <= 300),
  desconto_pendente boolean not null default false,
  desconto_liberado_por uuid references public.usuarios (id),
  total numeric(14, 2) generated always as (subtotal - desconto) stored,
  versao integer not null default 1 check (versao >= 1),
  criado_por uuid not null references public.usuarios (id),
  atualizado_por uuid references public.usuarios (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  enviado_em timestamptz,
  decidido_em timestamptz,
  decidido_por uuid references public.usuarios (id),
  unique (ano, sequencial),
  check (validade_ate >= emissao),
  check (desconto <= subtotal),
  check (condicao <> 'outra' or length(btrim(coalesce(condicao_texto, ''))) > 0)
);
create index orcamentos_status_idx on public.orcamentos (status, validade_ate);
create index orcamentos_cliente_idx on public.orcamentos (cliente_id);
create trigger orcamentos_atualizado before update on public.orcamentos
  for each row execute function public.tocar_atualizado_em();

create table public.orcamento_itens (
  id uuid primary key default gen_random_uuid(),
  orcamento_id uuid not null references public.orcamentos (id) on delete cascade,
  ordem integer not null,
  produto_id uuid not null references public.produtos (id),
  descricao text not null,
  unidade public.unidade_venda not null,
  largura_m numeric(10, 4) check (largura_m > 0),
  altura_m numeric(10, 4) check (altura_m > 0),
  quantidade integer not null check (quantidade > 0),
  base numeric(20, 8) not null check (base > 0),
  area_pecas numeric(20, 8),
  area_consumida numeric(20, 8),
  bobina_m numeric(6, 3),
  faixas integer,
  cobrou_area_consumida boolean,
  com_aplicacao boolean not null default false,
  preco_unitario numeric(14, 2) not null check (preco_unitario >= 0),
  total_produto numeric(14, 2) not null check (total_produto >= 0),
  total_adicionais numeric(14, 2) not null default 0 check (total_adicionais >= 0),
  desconto_rateado numeric(14, 2) not null default 0 check (desconto_rateado >= 0),
  total numeric(14, 2) generated always as (total_produto + total_adicionais - desconto_rateado) stored,
  check (desconto_rateado <= total_produto + total_adicionais),
  unique (orcamento_id, ordem)
);

create table public.orcamento_item_adicionais (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.orcamento_itens (id) on delete cascade,
  produto_id uuid not null references public.produtos (id),
  descricao text not null,
  unidade public.unidade_venda not null,
  base numeric(20, 8) not null check (base > 0),
  preco_unitario numeric(14, 2) not null check (preco_unitario >= 0),
  total numeric(14, 2) not null check (total >= 0),
  incluso boolean not null default false,
  check (not incluso or total = 0),
  unique (item_id, produto_id)
);
create index orcamento_item_adicionais_item_idx on public.orcamento_item_adicionais (item_id);

-- Só o dono lê. Custo nulo = desconhecido (o lucro do orçamento fica incompleto).
create table public.orcamento_item_custos (
  item_id uuid primary key references public.orcamento_itens (id) on delete cascade,
  orcamento_id uuid not null references public.orcamentos (id) on delete cascade,
  produto_custo_id uuid references public.produto_custos (id) on delete set null,
  fornecedor_nome text,
  custo_unitario numeric(14, 4),
  base_custo numeric(20, 8),
  custo_produto numeric(14, 2),
  custo_adicionais numeric(14, 2),
  custo_total numeric(14, 2),
  forma_laser public.forma_laser,
  escolhas jsonb not null default '{}',
  detalhe jsonb not null default '{}'
);
create index orcamento_item_custos_orc_idx on public.orcamento_item_custos (orcamento_id);

-- ---------------------------------------------------------------- auditoria
create or replace function public.registrar_auditoria() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  linha jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.auditoria (ator_id, acao, tabela, registro_id)
  values ((select auth.uid()), lower(tg_op), tg_table_name,
          coalesce(linha ->> 'id', linha ->> 'item_id', linha ->> 'produto_id', linha ->> 'fornecedor_id'));
  return null;
end $$;
revoke execute on function public.registrar_auditoria() from public, anon, authenticated;

create trigger orcamentos_auditoria after insert or update or delete on public.orcamentos
  for each row execute function public.registrar_auditoria();

-- ---------------------------------------------------------------- privilégios
do $$
declare t text;
begin
  foreach t in array array['orcamento_contadores', 'orcamentos', 'orcamento_itens',
                           'orcamento_item_adicionais', 'orcamento_item_custos']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
grant select on public.orcamentos, public.orcamento_itens, public.orcamento_item_adicionais,
  public.orcamento_item_custos to authenticated;

create policy orcamentos_ler on public.orcamentos for select to authenticated
  using ((select public.eh_equipe()));
create policy orcamento_itens_ler on public.orcamento_itens for select to authenticated
  using ((select public.eh_equipe()));
create policy orcamento_item_adicionais_ler on public.orcamento_item_adicionais for select to authenticated
  using ((select public.eh_equipe()));
create policy orcamento_item_custos_ler on public.orcamento_item_custos for select to authenticated
  using ((select public.eh_dono()));

-- ---------------------------------------------------------------- funções do servidor
-- Faz auth.uid() devolver o ator dentro da transação (auditoria e campos de autoria).
create function public.assumir_ator(p_ator uuid) returns public.perfil_usuario
language plpgsql set search_path = '' as $$
declare v_perfil public.perfil_usuario;
begin
  select u.perfil into v_perfil from public.usuarios u where u.id = p_ator and u.ativo;
  if v_perfil is null or v_perfil not in ('dono', 'atendente') then
    raise exception 'Seu perfil não tem permissão para orçamentos.' using errcode = '42501';
  end if;
  perform set_config('request.jwt.claim.sub', p_ator::text, true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_ator, 'role', 'authenticated')::text, true);
  return v_perfil;
end $$;

create function public.hoje_bahia() returns date
language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Bahia')::date
$$;

-- p: dados já calculados e validados pelo servidor. Retorna id e número.
create function public.salvar_orcamento(p jsonb, p_ator uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_atual public.orcamentos;
  v_hoje date := public.hoje_bahia();
  v_emissao date;
  v_seq integer;
  v_item jsonb;
  v_item_id uuid;
  v_ad jsonb;
  v_ordem integer := 0;
begin
  if v_id is null then
    insert into public.orcamento_contadores as c (ano, ultimo) values (extract(year from v_hoje)::integer, 1)
    on conflict (ano) do update set ultimo = c.ultimo + 1
    returning ultimo into v_seq;
    v_emissao := v_hoje;
    insert into public.orcamentos (
      ano, sequencial, cliente_id, tabela_preco_id, cliente_nome, cliente_whatsapp, cliente_endereco, tabela_nome,
      emissao, validade_ate, prazo_dias, prazo_texto, condicao, condicao_texto, observacoes,
      subtotal, desconto, desconto_motivo, desconto_pendente, desconto_liberado_por, criado_por, atualizado_por)
    values (
      extract(year from v_hoje)::integer, v_seq, (p ->> 'cliente_id')::uuid, (p ->> 'tabela_id')::uuid,
      p ->> 'cliente_nome', p ->> 'cliente_whatsapp', p ->> 'cliente_endereco', p ->> 'tabela_nome',
      v_emissao, v_emissao + (p ->> 'validade_dias')::integer, (p ->> 'prazo_dias')::integer, p ->> 'prazo_texto',
      (p ->> 'condicao')::public.condicao_pagamento, p ->> 'condicao_texto', p ->> 'observacoes',
      (p ->> 'subtotal')::numeric, (p ->> 'desconto')::numeric, p ->> 'desconto_motivo',
      (p ->> 'desconto_pendente')::boolean, nullif(p ->> 'desconto_liberado_por', '')::uuid, p_ator, p_ator)
    returning id into v_id;
  else
    select * into v_atual from public.orcamentos where id = v_id for update;
    if not found then
      raise exception 'Orçamento não encontrado.' using errcode = 'P0002';
    end if;
    if v_atual.status not in ('rascunho', 'enviado') then
      raise exception 'Orçamento % já foi %; não pode ser alterado.', v_atual.numero, v_atual.status using errcode = '55000';
    end if;
    if v_atual.versao <> (p ->> 'versao')::integer then
      raise exception 'Este orçamento foi alterado por outra pessoa. Recarregue a página.' using errcode = '40001';
    end if;
    -- Orçamento vencido salvo de novo vira uma nova proposta a partir de hoje.
    v_emissao := case when v_atual.validade_ate < v_hoje then v_hoje else v_atual.emissao end;
    update public.orcamentos set
      cliente_id = (p ->> 'cliente_id')::uuid,
      tabela_preco_id = (p ->> 'tabela_id')::uuid,
      cliente_nome = p ->> 'cliente_nome',
      cliente_whatsapp = p ->> 'cliente_whatsapp',
      cliente_endereco = p ->> 'cliente_endereco',
      tabela_nome = p ->> 'tabela_nome',
      status = 'rascunho',
      emissao = v_emissao,
      validade_ate = v_emissao + (p ->> 'validade_dias')::integer,
      prazo_dias = (p ->> 'prazo_dias')::integer,
      prazo_texto = p ->> 'prazo_texto',
      condicao = (p ->> 'condicao')::public.condicao_pagamento,
      condicao_texto = p ->> 'condicao_texto',
      observacoes = p ->> 'observacoes',
      subtotal = (p ->> 'subtotal')::numeric,
      desconto = (p ->> 'desconto')::numeric,
      desconto_motivo = p ->> 'desconto_motivo',
      desconto_pendente = (p ->> 'desconto_pendente')::boolean,
      desconto_liberado_por = nullif(p ->> 'desconto_liberado_por', '')::uuid,
      versao = versao + 1,
      atualizado_por = p_ator
    where id = v_id;
    delete from public.orcamento_itens where orcamento_id = v_id;
  end if;

  for v_item in select * from jsonb_array_elements(p -> 'itens') loop
    v_ordem := v_ordem + 1;
    insert into public.orcamento_itens (
      orcamento_id, ordem, produto_id, descricao, unidade, largura_m, altura_m, quantidade, base,
      area_pecas, area_consumida, bobina_m, faixas, cobrou_area_consumida, com_aplicacao,
      preco_unitario, total_produto, total_adicionais, desconto_rateado)
    values (
      v_id, v_ordem, (v_item ->> 'produto_id')::uuid, v_item ->> 'descricao', (v_item ->> 'unidade')::public.unidade_venda,
      (v_item ->> 'largura_m')::numeric, (v_item ->> 'altura_m')::numeric, (v_item ->> 'quantidade')::integer,
      (v_item ->> 'base')::numeric, (v_item ->> 'area_pecas')::numeric, (v_item ->> 'area_consumida')::numeric,
      (v_item ->> 'bobina_m')::numeric, (v_item ->> 'faixas')::integer, (v_item ->> 'cobrou_area_consumida')::boolean,
      coalesce((v_item ->> 'com_aplicacao')::boolean, false),
      (v_item ->> 'preco_unitario')::numeric, (v_item ->> 'total_produto')::numeric,
      (v_item ->> 'total_adicionais')::numeric, (v_item ->> 'desconto_rateado')::numeric)
    returning id into v_item_id;

    for v_ad in select * from jsonb_array_elements(coalesce(v_item -> 'adicionais', '[]')) loop
      insert into public.orcamento_item_adicionais (item_id, produto_id, descricao, unidade, base, preco_unitario, total, incluso)
      values (v_item_id, (v_ad ->> 'produto_id')::uuid, v_ad ->> 'descricao', (v_ad ->> 'unidade')::public.unidade_venda,
              (v_ad ->> 'base')::numeric, (v_ad ->> 'preco_unitario')::numeric, (v_ad ->> 'total')::numeric,
              coalesce((v_ad ->> 'incluso')::boolean, false));
    end loop;

    insert into public.orcamento_item_custos (
      item_id, orcamento_id, produto_custo_id, fornecedor_nome, custo_unitario, base_custo,
      custo_produto, custo_adicionais, custo_total, forma_laser, escolhas, detalhe)
    values (
      v_item_id, v_id, nullif(v_item #>> '{custo,produto_custo_id}', '')::uuid, v_item #>> '{custo,fornecedor_nome}',
      (v_item #>> '{custo,custo_unitario}')::numeric, (v_item #>> '{custo,base_custo}')::numeric,
      (v_item #>> '{custo,custo_produto}')::numeric, (v_item #>> '{custo,custo_adicionais}')::numeric,
      (v_item #>> '{custo,custo_total}')::numeric, (v_item #>> '{custo,forma_laser}')::public.forma_laser,
      coalesce(v_item #> '{custo,escolhas}', '{}'), coalesce(v_item #> '{custo,detalhe}', '{}'));
  end loop;

  if v_ordem = 0 then
    raise exception 'Adicione ao menos um item.' using errcode = '23514';
  end if;

  return jsonb_build_object('id', v_id, 'numero', (select numero from public.orcamentos where id = v_id));
end $$;

-- Ações de situação. Repetir a mesma ação devolve o mesmo resultado (idempotente).
create function public.mudar_status_orcamento(p_id uuid, p_acao text, p_ator uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v_o public.orcamentos;
  v_vencido boolean;
  v_alvo public.status_orcamento;
begin
  if p_acao = 'aprovar' then v_alvo := 'aprovado';
  elsif p_acao = 'recusar' then v_alvo := 'recusado';
  elsif p_acao = 'cancelar' then v_alvo := 'cancelado';
  end if;
  select * into v_o from public.orcamentos where id = p_id for update;
  if not found then
    raise exception 'Orçamento não encontrado.' using errcode = 'P0002';
  end if;
  v_vencido := v_o.status in ('rascunho', 'enviado') and v_o.validade_ate < public.hoje_bahia();

  if p_acao = 'liberar_desconto' then
    if v_perfil <> 'dono' then
      raise exception 'Somente um dono pode liberar o desconto.' using errcode = '42501';
    end if;
    if v_o.desconto_pendente then
      update public.orcamentos set desconto_pendente = false, desconto_liberado_por = p_ator where id = p_id;
    end if;
  elsif p_acao in ('enviar', 'aprovar') and v_o.desconto_pendente then
    raise exception 'O desconto deste orçamento precisa de liberação do dono.' using errcode = '55000';
  elsif p_acao = 'enviar' then
    if v_o.status not in ('rascunho', 'enviado') then
      raise exception 'Orçamento já foi %.', v_o.status using errcode = '55000';
    end if;
    if v_vencido then
      raise exception 'Orçamento vencido. Abra e salve de novo para renovar a validade.' using errcode = '55000';
    end if;
    update public.orcamentos set status = 'enviado', enviado_em = coalesce(enviado_em, now()) where id = p_id;
  elsif p_acao in ('aprovar', 'recusar', 'cancelar') then
    if v_o.status = v_alvo then
      null; -- repetição: nada a fazer
    elsif v_o.status not in ('rascunho', 'enviado') then
      raise exception 'Orçamento já foi %.', v_o.status using errcode = '55000';
    elsif p_acao = 'aprovar' and v_vencido then
      raise exception 'Orçamento vencido. Abra e salve de novo para renovar a validade.' using errcode = '55000';
    else
      update public.orcamentos set
        status = v_alvo,
        decidido_em = now(), decidido_por = p_ator
      where id = p_id;
    end if;
  else
    raise exception 'Ação desconhecida.' using errcode = '22023';
  end if;

  select * into v_o from public.orcamentos where id = p_id;
  return jsonb_build_object('id', v_o.id, 'numero', v_o.numero, 'status', v_o.status);
end $$;

revoke execute on function public.assumir_ator(uuid), public.salvar_orcamento(jsonb, uuid),
  public.mudar_status_orcamento(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.assumir_ator(uuid), public.salvar_orcamento(jsonb, uuid),
  public.mudar_status_orcamento(uuid, text, uuid) to service_role;
grant execute on function public.hoje_bahia() to authenticated, service_role;

-- ---------------------------------------------------------------- salvar_produto com papel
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

  return v_id;
end $$;
