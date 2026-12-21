-- INNOVAX · Etapa 1 completa para colar no SQL Editor do Supabase (projeto de desenvolvimento).
-- Equivale a: migrações + configuração inicial + dados de teste do adesivo.

-- INNOVAX · Etapa 1 · Cadastros, perfis e regras de acesso (RLS).
-- Custos ficam em tabelas próprias (produto_custos, fornecedor_custos, materiais,
-- produto_composicao) porque o RLS filtra linhas, não colunas: só o dono lê.

-- ---------------------------------------------------------------- tipos
create type public.perfil_usuario as enum ('dono', 'atendente', 'producao');
create type public.unidade_venda as enum ('m2', 'metro_linear', 'unidade', 'milheiro');
create type public.tipo_producao as enum ('feito_na_casa', 'terceirizado');
create type public.forma_pagamento as enum ('pix', 'boleto', 'transferencia', 'dinheiro', 'cartao', 'a_combinar');
create type public.forma_laser as enum ('na_casa', 'material_minutos', 'pronto');

-- ---------------------------------------------------------------- utilitários
create function public.tocar_atualizado_em() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.atualizado_em := now();
  return new;
end $$;

-- ---------------------------------------------------------------- usuarios
create table public.usuarios (
  id uuid primary key references auth.users (id) on delete restrict,
  nome text not null check (length(btrim(nome)) > 0),
  perfil public.perfil_usuario not null,
  ativo boolean not null default true,
  criado_em timestamptz not null default now()
);

-- SECURITY DEFINER: lê o perfil sem depender do RLS de usuarios; retorna só o do próprio usuário.
create function public.perfil_atual() returns public.perfil_usuario
language sql stable security definer set search_path = '' as $$
  select u.perfil from public.usuarios u where u.id = (select auth.uid()) and u.ativo
$$;

create function public.eh_dono() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(public.perfil_atual() = 'dono', false)
$$;

create function public.eh_equipe() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(public.perfil_atual() in ('dono', 'atendente'), false)
$$;

create function public.eh_ativo() returns boolean
language sql stable set search_path = '' as $$
  select public.perfil_atual() is not null
$$;

revoke execute on function public.perfil_atual(), public.eh_dono(), public.eh_equipe(), public.eh_ativo() from public, anon;
grant execute on function public.perfil_atual(), public.eh_dono(), public.eh_equipe(), public.eh_ativo() to authenticated;

-- ---------------------------------------------------------------- tabelas_preco
create table public.tabelas_preco (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 100),
  descricao text not null default '',
  padrao boolean not null default false,
  ativa boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create unique index tabelas_preco_nome_unico on public.tabelas_preco (lower(btrim(nome)));
create trigger tabelas_preco_atualizado before update on public.tabelas_preco
  for each row execute function public.tocar_atualizado_em();

-- ---------------------------------------------------------------- clientes
create table public.clientes (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 200),
  whatsapp text check (whatsapp is null or length(whatsapp) <= 30),
  cpf_cnpj text check (cpf_cnpj is null or length(cpf_cnpj) <= 30),
  endereco text check (endereco is null or length(endereco) <= 300),
  tabela_preco_id uuid not null references public.tabelas_preco (id),
  origem text check (origem in ('WhatsApp', 'Instagram', 'Indicação', 'Presencial', 'Prospecção', 'Outro')),
  observacoes text check (observacoes is null or length(observacoes) <= 2000),
  ativo boolean not null default true,
  criado_por uuid references public.usuarios (id) default auth.uid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index clientes_tabela_idx on public.clientes (tabela_preco_id);
create index clientes_nome_idx on public.clientes (lower(nome));
create trigger clientes_atualizado before update on public.clientes
  for each row execute function public.tocar_atualizado_em();

-- Tabela inativa não recebe novos vínculos; vínculos antigos continuam válidos.
create function public.validar_tabela_ativa_cliente() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.tabela_preco_id is distinct from old.tabela_preco_id then
    if not exists (select 1 from public.tabelas_preco t where t.id = new.tabela_preco_id and t.ativa) then
      raise exception 'A tabela de preço selecionada está inativa.' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger clientes_tabela_ativa before insert or update on public.clientes
  for each row execute function public.validar_tabela_ativa_cliente();

-- ---------------------------------------------------------------- fornecedores
create table public.fornecedores (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 200),
  whatsapp text check (whatsapp is null or length(whatsapp) <= 30),
  categoria text not null check (categoria in ('Impressão terceirizada', 'Insumos e materiais', 'Acabamento e instalação', 'Corte a laser', 'Outros')),
  fornece text not null check (length(btrim(fornece)) between 1 and 500),
  prazo_dias_uteis integer check (prazo_dias_uteis between 0 and 365),
  forma_pagamento public.forma_pagamento,
  observacoes text check (observacoes is null or length(observacoes) <= 2000),
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create trigger fornecedores_atualizado before update on public.fornecedores
  for each row execute function public.tocar_atualizado_em();

create table public.fornecedor_custos (
  fornecedor_id uuid primary key references public.fornecedores (id) on delete cascade,
  preco_minuto_corte numeric(14, 4) check (preco_minuto_corte >= 0),
  frete_padrao numeric(14, 2) check (frete_padrao >= 0),
  atualizado_em timestamptz not null default now()
);
create trigger fornecedor_custos_atualizado before update on public.fornecedor_custos
  for each row execute function public.tocar_atualizado_em();

-- ---------------------------------------------------------------- materiais
create table public.materiais (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 200),
  unidade text not null check (length(btrim(unidade)) between 1 and 20),
  custo numeric(14, 4) check (custo >= 0),
  estoque numeric(14, 4) not null default 0,
  ativo boolean not null default true,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create trigger materiais_atualizado before update on public.materiais
  for each row execute function public.tocar_atualizado_em();

-- ---------------------------------------------------------------- produtos
create table public.produtos (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 200),
  categoria text check (categoria is null or length(categoria) <= 60),
  unidade public.unidade_venda not null,
  tipo public.tipo_producao not null,
  venda_rapida boolean not null default false,
  ativo boolean not null default true,
  cobrar_area_consumida boolean not null default true,
  margem_corte_cm numeric(6, 2) not null default 0 check (margem_corte_cm between 0 and 100),
  sobreposicao_emenda_cm numeric(6, 2) not null default 0 check (sobreposicao_emenda_cm between 0 and 100),
  usa_laser boolean not null default false,
  tempo_corte_min numeric(10, 2) check (tempo_corte_min >= 0),
  forma_laser_padrao public.forma_laser,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (usa_laser or forma_laser_padrao is null)
);
create index produtos_nome_idx on public.produtos (lower(nome));
create trigger produtos_atualizado before update on public.produtos
  for each row execute function public.tocar_atualizado_em();

-- Sem linha = sem preço nessa tabela: o orçamento não usa valor padrão.
create table public.produto_precos (
  produto_id uuid not null references public.produtos (id) on delete cascade,
  tabela_id uuid not null references public.tabelas_preco (id),
  preco numeric(14, 2) not null check (preco >= 0),
  atualizado_em timestamptz not null default now(),
  primary key (produto_id, tabela_id)
);
create index produto_precos_tabela_idx on public.produto_precos (tabela_id);
create trigger produto_precos_atualizado before update on public.produto_precos
  for each row execute function public.tocar_atualizado_em();

-- fornecedor_id nulo = custo interno (feito na casa). Custo nulo = não informado.
create table public.produto_custos (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references public.produtos (id) on delete cascade,
  fornecedor_id uuid references public.fornecedores (id),
  custo numeric(14, 4) check (custo >= 0),
  padrao boolean not null default false,
  ativo boolean not null default true,
  atualizado_em timestamptz not null default now(),
  check (not padrao or ativo),
  unique nulls not distinct (produto_id, fornecedor_id)
);
create unique index produto_custos_um_padrao on public.produto_custos (produto_id) where padrao;
create trigger produto_custos_atualizado before update on public.produto_custos
  for each row execute function public.tocar_atualizado_em();

create table public.produto_composicao (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references public.produtos (id) on delete cascade,
  material_id uuid not null references public.materiais (id),
  quantidade numeric(14, 4) not null check (quantidade > 0),
  unique (produto_id, material_id)
);

-- fornecedor_id nulo = largura válida para qualquer fornecedor.
create table public.produto_larguras (
  id uuid primary key default gen_random_uuid(),
  produto_id uuid not null references public.produtos (id) on delete cascade,
  fornecedor_id uuid references public.fornecedores (id),
  largura_m numeric(6, 3) not null check (largura_m > 0 and largura_m <= 10),
  unique nulls not distinct (produto_id, fornecedor_id, largura_m)
);

-- ---------------------------------------------------------------- configuracoes
create table public.configuracoes (
  id integer primary key default 1 check (id = 1),
  laser_largura_max_cm numeric(8, 2) not null check (laser_largura_max_cm > 0),
  laser_altura_max_cm numeric(8, 2) not null check (laser_altura_max_cm > 0),
  margem_minima_pct numeric(5, 2) not null default 30 check (margem_minima_pct between 0 and 100),
  atualizado_em timestamptz not null default now()
);
create trigger configuracoes_atualizado before update on public.configuracoes
  for each row execute function public.tocar_atualizado_em();

-- ---------------------------------------------------------------- auditoria
create table public.auditoria (
  id bigint generated always as identity primary key,
  ator_id uuid,
  acao text not null,
  tabela text not null,
  registro_id text,
  criado_em timestamptz not null default now()
);

create function public.registrar_auditoria() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  linha jsonb := to_jsonb(coalesce(new, old));
begin
  insert into public.auditoria (ator_id, acao, tabela, registro_id)
  values ((select auth.uid()), lower(tg_op), tg_table_name,
          coalesce(linha ->> 'id', linha ->> 'produto_id', linha ->> 'fornecedor_id'));
  return null;
end $$;
revoke execute on function public.registrar_auditoria() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['usuarios', 'tabelas_preco', 'clientes', 'fornecedores', 'fornecedor_custos',
                           'materiais', 'produtos', 'produto_precos', 'produto_custos',
                           'produto_composicao', 'produto_larguras', 'configuracoes']
  loop
    execute format('create trigger %I after insert or update or delete on public.%I
                    for each row execute function public.registrar_auditoria()', t || '_auditoria', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- privilégios
-- Sem acesso anônimo; nada é apagado pelo app, exceto itens de configuração do produto.
do $$
declare t text;
begin
  foreach t in array array['usuarios', 'tabelas_preco', 'clientes', 'fornecedores', 'fornecedor_custos',
                           'materiais', 'produtos', 'produto_precos', 'produto_custos',
                           'produto_composicao', 'produto_larguras', 'configuracoes', 'auditoria']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end $$;

grant insert, update on public.tabelas_preco, public.clientes, public.fornecedores, public.fornecedor_custos,
  public.materiais, public.produtos, public.produto_precos, public.produto_custos,
  public.produto_composicao, public.produto_larguras to authenticated;
grant update on public.configuracoes to authenticated;
grant delete on public.produto_precos, public.produto_custos, public.produto_composicao,
  public.produto_larguras to authenticated;

-- ---------------------------------------------------------------- políticas
create policy usuarios_ler on public.usuarios for select to authenticated
  using (id = (select auth.uid()) or (select public.eh_dono()));

create policy tabelas_ler on public.tabelas_preco for select to authenticated
  using ((select public.eh_equipe()));
create policy tabelas_inserir on public.tabelas_preco for insert to authenticated
  with check ((select public.eh_dono()));
create policy tabelas_alterar on public.tabelas_preco for update to authenticated
  using ((select public.eh_dono())) with check ((select public.eh_dono()));

create policy clientes_ler on public.clientes for select to authenticated
  using ((select public.eh_equipe()));
create policy clientes_inserir on public.clientes for insert to authenticated
  with check ((select public.eh_equipe()) and criado_por = (select auth.uid()));
create policy clientes_alterar on public.clientes for update to authenticated
  using ((select public.eh_equipe())) with check ((select public.eh_equipe()));

create policy fornecedores_ler on public.fornecedores for select to authenticated
  using ((select public.eh_equipe()));
create policy fornecedores_inserir on public.fornecedores for insert to authenticated
  with check ((select public.eh_dono()));
create policy fornecedores_alterar on public.fornecedores for update to authenticated
  using ((select public.eh_dono())) with check ((select public.eh_dono()));

create policy produtos_ler on public.produtos for select to authenticated
  using ((select public.eh_ativo()));
create policy produtos_inserir on public.produtos for insert to authenticated
  with check ((select public.eh_dono()));
create policy produtos_alterar on public.produtos for update to authenticated
  using ((select public.eh_dono())) with check ((select public.eh_dono()));

create policy precos_ler on public.produto_precos for select to authenticated
  using ((select public.eh_equipe()));
create policy larguras_ler on public.produto_larguras for select to authenticated
  using ((select public.eh_ativo()));
create policy configuracoes_ler on public.configuracoes for select to authenticated
  using ((select public.eh_ativo()));
create policy configuracoes_alterar on public.configuracoes for update to authenticated
  using ((select public.eh_dono())) with check ((select public.eh_dono()));

-- Escrita do dono nas tabelas de preço/largura e acesso total do dono às tabelas de custo.
do $$
declare t text;
begin
  foreach t in array array['produto_precos', 'produto_larguras']
  loop
    execute format('create policy %I on public.%I for insert to authenticated with check ((select public.eh_dono()))', t || '_inserir', t);
    execute format('create policy %I on public.%I for update to authenticated using ((select public.eh_dono())) with check ((select public.eh_dono()))', t || '_alterar', t);
    execute format('create policy %I on public.%I for delete to authenticated using ((select public.eh_dono()))', t || '_apagar', t);
  end loop;
  foreach t in array array['produto_custos', 'fornecedor_custos', 'materiais', 'produto_composicao']
  loop
    execute format('create policy %I on public.%I for all to authenticated using ((select public.eh_dono())) with check ((select public.eh_dono()))', t || '_dono', t);
  end loop;
end $$;

create policy auditoria_ler on public.auditoria for select to authenticated
  using ((select public.eh_dono()));

-- ---------------------------------------------------------------- comandos atômicos
-- SECURITY INVOKER: as políticas acima continuam valendo dentro das funções.
create function public.salvar_produto(p jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_usa_laser boolean := coalesce((p ->> 'usa_laser')::boolean, false);
begin
  if not public.eh_dono() then
    raise exception 'Somente o dono pode alterar produtos.' using errcode = '42501';
  end if;

  if v_id is null then
    insert into public.produtos (nome, categoria, unidade, tipo, venda_rapida, ativo, cobrar_area_consumida,
                                 margem_corte_cm, sobreposicao_emenda_cm, usa_laser, tempo_corte_min, forma_laser_padrao)
    values (btrim(p ->> 'nome'), nullif(btrim(p ->> 'categoria'), ''), (p ->> 'unidade')::public.unidade_venda,
            (p ->> 'tipo')::public.tipo_producao, coalesce((p ->> 'venda_rapida')::boolean, false),
            coalesce((p ->> 'ativo')::boolean, true), coalesce((p ->> 'cobrar_area_consumida')::boolean, true),
            coalesce((p ->> 'margem_corte_cm')::numeric, 0), coalesce((p ->> 'sobreposicao_emenda_cm')::numeric, 0),
            v_usa_laser, (p ->> 'tempo_corte_min')::numeric,
            case when v_usa_laser then (p ->> 'forma_laser_padrao')::public.forma_laser end)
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
      forma_laser_padrao = case when v_usa_laser then (p ->> 'forma_laser_padrao')::public.forma_laser end
    where id = v_id;
    if not found then
      raise exception 'Produto não encontrado.' using errcode = 'P0002';
    end if;
  end if;

  -- Preços: a lista recebida passa a ser o conjunto completo.
  delete from public.produto_precos pp
  where pp.produto_id = v_id
    and pp.tabela_id not in (select (e ->> 'tabela_id')::uuid from jsonb_array_elements(coalesce(p -> 'precos', '[]')) e);
  insert into public.produto_precos (produto_id, tabela_id, preco)
  select v_id, (e ->> 'tabela_id')::uuid, (e ->> 'preco')::numeric
  from jsonb_array_elements(coalesce(p -> 'precos', '[]')) e
  on conflict (produto_id, tabela_id) do update set preco = excluded.preco
    where public.produto_precos.preco is distinct from excluded.preco;

  -- Custos: mantém ids existentes (serão referenciados por orçamentos na etapa 2).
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

create function public.salvar_fornecedor(p jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
begin
  if not public.eh_dono() then
    raise exception 'Somente o dono pode alterar fornecedores.' using errcode = '42501';
  end if;

  if v_id is null then
    insert into public.fornecedores (nome, whatsapp, categoria, fornece, prazo_dias_uteis, forma_pagamento, observacoes, ativo)
    values (btrim(p ->> 'nome'), nullif(btrim(p ->> 'whatsapp'), ''), p ->> 'categoria', btrim(p ->> 'fornece'),
            (p ->> 'prazo_dias_uteis')::integer, (p ->> 'forma_pagamento')::public.forma_pagamento,
            nullif(btrim(p ->> 'observacoes'), ''), coalesce((p ->> 'ativo')::boolean, true))
    returning id into v_id;
  else
    update public.fornecedores set
      nome = btrim(p ->> 'nome'),
      whatsapp = nullif(btrim(p ->> 'whatsapp'), ''),
      categoria = p ->> 'categoria',
      fornece = btrim(p ->> 'fornece'),
      prazo_dias_uteis = (p ->> 'prazo_dias_uteis')::integer,
      forma_pagamento = (p ->> 'forma_pagamento')::public.forma_pagamento,
      observacoes = nullif(btrim(p ->> 'observacoes'), ''),
      ativo = coalesce((p ->> 'ativo')::boolean, true)
    where id = v_id;
    if not found then
      raise exception 'Fornecedor não encontrado.' using errcode = 'P0002';
    end if;
  end if;

  insert into public.fornecedor_custos (fornecedor_id, preco_minuto_corte, frete_padrao)
  values (v_id, (p ->> 'preco_minuto_corte')::numeric, (p ->> 'frete_padrao')::numeric)
  on conflict (fornecedor_id) do update
    set preco_minuto_corte = excluded.preco_minuto_corte, frete_padrao = excluded.frete_padrao;

  return v_id;
end $$;

revoke execute on function public.salvar_produto(jsonb), public.salvar_fornecedor(jsonb) from public, anon;
grant execute on function public.salvar_produto(jsonb), public.salvar_fornecedor(jsonb) to authenticated;

-- Configuração aprovada pela INNOVAX. Sem usuários, senhas, preços ou custos.
insert into public.tabelas_preco (nome, descricao, padrao) values
  ('Revenda', 'Condições para revendedores', true),
  ('Cliente final sem aplicação', 'Serviços sem instalação', true),
  ('Cliente final com aplicação', 'Serviços com instalação', true),
  ('Cliente final com urgência', 'Atendimento prioritário', true);

insert into public.configuracoes (id, laser_largura_max_cm, laser_altura_max_cm, margem_minima_pct)
values (1, 60, 40, 30);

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
