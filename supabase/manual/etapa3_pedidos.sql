-- INNOVAX · Etapa 3 (pedidos e terceirizados) para colar no SQL Editor do Supabase, projeto INNOVAX.
-- Equivale à migração supabase/migrations/20261221120000_etapa3_pedidos.sql. Rodar uma vez, depois da etapa 2.
-- Também cria a pasta privada "pedidos" no Storage (artes e notas, até 50 MB por arquivo).

-- INNOVAX · Etapa 3 · Pedidos e terceirizados.
-- Mesmo modelo da etapa 2: o servidor do sistema calcula e grava pelas funções abaixo, que só a
-- chave secreta (service_role) executa. Usuários logados apenas leem, conforme o perfil:
-- equipe lê pedidos, artes, pagamentos e pedidos ao fornecedor; só o dono lê custos e contas a pagar.

-- ---------------------------------------------------------------- tipos
create type public.etapa_pedido as enum
  ('aguardando_arte', 'arte_em_aprovacao', 'producao', 'pronto', 'instalacao', 'entregue', 'cancelado');
create type public.forma_pagamento_pedido as enum ('metade', 'cartao', 'antecipado');
create type public.meio_recebimento as enum ('pix', 'dinheiro', 'debito', 'credito', 'transferencia', 'boleto', 'outro');
create type public.status_compra as enum ('a_enviar', 'enviado', 'chegou', 'problema', 'cancelado');
create type public.tipo_arquivo_pedido as enum ('arte', 'nota');
create type public.tipo_linha_compra as enum ('produto', 'adicional', 'aplicacao');
create type public.situacao_conta as enum ('aberta', 'paga', 'cancelada');

-- ---------------------------------------------------------------- configurações
alter table public.configuracoes
  add column msg_arte text not null default 'Olá, {cliente}! Segue a arte do pedido {numero} para aprovação.'
    check (length(msg_arte) <= 1000),
  add column msg_pronto_retirada text not null default 'Olá, {cliente}! Seu pedido {numero} está pronto para retirada.'
    check (length(msg_pronto_retirada) <= 1000),
  add column msg_pronto_instalacao text not null default 'Olá, {cliente}! Seu pedido {numero} já está pronto e vamos combinar a instalação.'
    check (length(msg_pronto_instalacao) <= 1000),
  add column msg_instalacao text not null default 'Olá, {cliente}! A instalação do pedido {numero} está marcada para {data}.'
    check (length(msg_instalacao) <= 1000),
  add column msg_entregue text not null default 'Obrigado pela preferência, {cliente}! Se gostou, avalie a gente no Google e marque o @innovax_grafica nas fotos.'
    check (length(msg_entregue) <= 1000),
  -- Plano grátis do Supabase: 1 GB de arquivos. Ajustável se o plano mudar.
  add column armazenamento_limite_mb integer not null default 1024 check (armazenamento_limite_mb between 1 and 10000000);

-- ---------------------------------------------------------------- pedidos
create table public.pedido_contadores (
  ano integer primary key,
  ultimo integer not null default 0
);

create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  ano integer not null,
  sequencial integer not null check (sequencial > 0),
  numero text generated always as (ano::text || '-' || lpad(sequencial::text, 4, '0')) stored,
  orcamento_id uuid not null unique references public.orcamentos (id),
  orcamento_numero text not null,
  cliente_id uuid not null references public.clientes (id),
  cliente_nome text not null,
  cliente_whatsapp text,
  cliente_endereco text,
  tabela_preco_id uuid not null references public.tabelas_preco (id),
  tabela_nome text not null,
  etapa public.etapa_pedido not null default 'aguardando_arte',
  forma_pagamento public.forma_pagamento_pedido not null,
  subtotal numeric(14, 2) not null check (subtotal >= 0),
  desconto numeric(14, 2) not null default 0 check (desconto >= 0),
  total numeric(14, 2) generated always as (subtotal - desconto) stored,
  prazo_dias integer check (prazo_dias between 0 and 365),
  prazo_texto text not null,
  data_prevista date,
  data_prevista_manual boolean not null default false,
  tem_instalacao boolean not null default false,
  instalacao_em timestamptz,
  observacoes text check (length(observacoes) <= 2000),
  arte_aprovada_em timestamptz,
  nota_numero text check (length(nota_numero) <= 60),
  entregue_em timestamptz,
  cancelado_em timestamptz,
  cancelado_por uuid references public.usuarios (id),
  cancelado_motivo text check (length(cancelado_motivo) <= 300),
  criado_por uuid not null references public.usuarios (id),
  atualizado_por uuid references public.usuarios (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (ano, sequencial),
  check (desconto <= subtotal),
  check (etapa <> 'cancelado' or cancelado_em is not null)
);
create index pedidos_etapa_idx on public.pedidos (etapa, data_prevista);
create index pedidos_cliente_idx on public.pedidos (cliente_id);
create trigger pedidos_atualizado before update on public.pedidos
  for each row execute function public.tocar_atualizado_em();

create table public.pedido_itens (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  ordem integer not null,
  orcamento_item_id uuid references public.orcamento_itens (id) on delete set null,
  produto_id uuid not null references public.produtos (id),
  descricao text not null,
  unidade public.unidade_venda not null,
  medidas_texto text not null,
  largura_m numeric(10, 4),
  altura_m numeric(10, 4),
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
  -- Fornecedor do produto (operacional: a equipe vê o nome; o custo fica em pedido_item_custos).
  fornecedor_id uuid references public.fornecedores (id),
  fornecedor_nome text,
  unique (pedido_id, ordem)
);

create table public.pedido_item_adicionais (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.pedido_itens (id) on delete cascade,
  produto_id uuid not null references public.produtos (id),
  descricao text not null,
  unidade public.unidade_venda not null,
  base numeric(20, 8) not null check (base > 0),
  preco_unitario numeric(14, 2) not null check (preco_unitario >= 0),
  total numeric(14, 2) not null check (total >= 0),
  incluso boolean not null default false,
  unique (item_id, produto_id)
);
create index pedido_item_adicionais_item_idx on public.pedido_item_adicionais (item_id);

-- Só o dono lê. Custo copiado na aprovação (venda); trocar o fornecedor recalcula.
-- linhas: [{tipo, produto_id, descricao, fornecedor_id, fornecedor_nome, base, unidade, custo}]
create table public.pedido_item_custos (
  item_id uuid primary key references public.pedido_itens (id) on delete cascade,
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  produto_custo_id uuid references public.produto_custos (id) on delete set null,
  fornecedor_nome text,
  custo_unitario numeric(14, 4),
  base_custo numeric(20, 8),
  custo_produto numeric(14, 2),
  custo_adicionais numeric(14, 2),
  custo_total numeric(14, 2),
  forma_laser public.forma_laser,
  escolhas jsonb not null default '{}',
  linhas jsonb not null default '[]',
  detalhe jsonb not null default '{}',
  custo_total_original numeric(14, 2),
  trocado_em timestamptz,
  trocado_por uuid references public.usuarios (id)
);
create index pedido_item_custos_pedido_idx on public.pedido_item_custos (pedido_id);

create table public.pedido_parcelas (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  ordem integer not null,
  descricao text not null,
  valor numeric(14, 2) not null check (valor > 0),
  quando text not null check (quando in ('aprovacao', 'entrega')),
  unique (pedido_id, ordem)
);

create table public.pedido_recebimentos (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  valor numeric(14, 2) not null check (valor > 0),
  meio public.meio_recebimento not null,
  recebido_em date not null,
  observacao text check (length(observacao) <= 300),
  registrado_por uuid not null references public.usuarios (id),
  criado_em timestamptz not null default now(),
  cancelado_em timestamptz,
  cancelado_por uuid references public.usuarios (id),
  cancelado_motivo text check (length(cancelado_motivo) <= 300)
);
create index pedido_recebimentos_pedido_idx on public.pedido_recebimentos (pedido_id);

create table public.pedido_arquivos (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  tipo public.tipo_arquivo_pedido not null default 'arte',
  caminho text not null unique check (length(caminho) <= 500),
  nome text not null check (length(nome) between 1 and 255),
  tamanho bigint not null check (tamanho >= 0),
  mime text check (length(mime) <= 200),
  prova_aprovada boolean not null default false,
  aprovada_em timestamptz,
  aprovada_por uuid references public.usuarios (id),
  enviado_por uuid not null references public.usuarios (id),
  criado_em timestamptz not null default now(),
  check (tipo = 'arte' or not prova_aprovada)
);
create index pedido_arquivos_pedido_idx on public.pedido_arquivos (pedido_id);

create table public.pedido_historico (
  id bigint generated always as identity primary key,
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  etapa_de public.etapa_pedido,
  etapa_para public.etapa_pedido,
  descricao text not null,
  ator_id uuid references public.usuarios (id),
  criado_em timestamptz not null default now()
);
create index pedido_historico_pedido_idx on public.pedido_historico (pedido_id, criado_em);

-- ---------------------------------------------------------------- terceirizados
create table public.compras (
  id uuid primary key default gen_random_uuid(),
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  fornecedor_id uuid not null references public.fornecedores (id),
  fornecedor_nome text not null,
  status public.status_compra not null default 'a_enviar',
  enviado_em timestamptz,
  prometido_para date,
  chegou_em timestamptz,
  problema text check (length(problema) <= 500),
  observacoes text check (length(observacoes) <= 1000),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
-- Um pedido ao fornecedor "a enviar" por pedido e fornecedor; depois de enviado, outro pode nascer.
create unique index compras_a_enviar_unica on public.compras (pedido_id, fornecedor_id) where status = 'a_enviar';
create index compras_status_idx on public.compras (status, prometido_para);
create trigger compras_atualizado before update on public.compras
  for each row execute function public.tocar_atualizado_em();

create table public.compra_itens (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid not null references public.compras (id) on delete cascade,
  pedido_item_id uuid not null references public.pedido_itens (id) on delete cascade,
  tipo public.tipo_linha_compra not null,
  produto_id uuid references public.produtos (id),
  descricao text not null,
  medidas text,
  quantidade integer not null,
  base numeric(20, 8),
  unidade public.unidade_venda
);
create index compra_itens_compra_idx on public.compra_itens (compra_id);
create index compra_itens_item_idx on public.compra_itens (pedido_item_id);

-- Só o dono lê. Custo nulo = desconhecido.
create table public.compra_item_custos (
  compra_item_id uuid primary key references public.compra_itens (id) on delete cascade,
  compra_id uuid not null references public.compras (id) on delete cascade,
  custo numeric(14, 2)
);
create index compra_item_custos_compra_idx on public.compra_item_custos (compra_id);

-- Só o dono lê. Conta a pagar nasce junto com o pedido ao fornecedor (etapa 4 completa o financeiro).
create table public.contas_pagar (
  id uuid primary key default gen_random_uuid(),
  compra_id uuid unique references public.compras (id) on delete cascade,
  fornecedor_id uuid references public.fornecedores (id),
  fornecedor_nome text not null,
  descricao text not null,
  valor numeric(14, 2),
  vence_em date,
  situacao public.situacao_conta not null default 'aberta',
  pago_em date,
  pago_por uuid references public.usuarios (id),
  forma public.forma_pagamento,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  check (situacao <> 'paga' or pago_em is not null)
);
create trigger contas_pagar_atualizado before update on public.contas_pagar
  for each row execute function public.tocar_atualizado_em();

-- ---------------------------------------------------------------- auditoria
create trigger pedidos_auditoria after insert or update or delete on public.pedidos
  for each row execute function public.registrar_auditoria();
create trigger pedido_recebimentos_auditoria after insert or update or delete on public.pedido_recebimentos
  for each row execute function public.registrar_auditoria();
create trigger pedido_item_custos_auditoria after update on public.pedido_item_custos
  for each row execute function public.registrar_auditoria();
create trigger compras_auditoria after insert or update or delete on public.compras
  for each row execute function public.registrar_auditoria();
create trigger contas_pagar_auditoria after insert or update or delete on public.contas_pagar
  for each row execute function public.registrar_auditoria();
create trigger pedido_arquivos_auditoria after insert or update or delete on public.pedido_arquivos
  for each row execute function public.registrar_auditoria();

-- ---------------------------------------------------------------- privilégios
do $$
declare t text;
begin
  foreach t in array array['pedido_contadores', 'pedidos', 'pedido_itens', 'pedido_item_adicionais', 'pedido_item_custos',
                           'pedido_parcelas', 'pedido_recebimentos', 'pedido_arquivos', 'pedido_historico',
                           'compras', 'compra_itens', 'compra_item_custos', 'contas_pagar']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;

grant select on public.pedidos, public.pedido_itens, public.pedido_item_adicionais, public.pedido_parcelas,
  public.pedido_recebimentos, public.pedido_arquivos, public.pedido_historico, public.compras, public.compra_itens,
  public.pedido_item_custos, public.compra_item_custos, public.contas_pagar to authenticated;

create policy pedidos_ler on public.pedidos for select to authenticated using ((select public.eh_equipe()));
create policy pedido_itens_ler on public.pedido_itens for select to authenticated using ((select public.eh_equipe()));
create policy pedido_item_adicionais_ler on public.pedido_item_adicionais for select to authenticated using ((select public.eh_equipe()));
create policy pedido_parcelas_ler on public.pedido_parcelas for select to authenticated using ((select public.eh_equipe()));
create policy pedido_recebimentos_ler on public.pedido_recebimentos for select to authenticated using ((select public.eh_equipe()));
create policy pedido_arquivos_ler on public.pedido_arquivos for select to authenticated using ((select public.eh_equipe()));
create policy pedido_historico_ler on public.pedido_historico for select to authenticated using ((select public.eh_equipe()));
create policy compras_ler on public.compras for select to authenticated using ((select public.eh_equipe()));
create policy compra_itens_ler on public.compra_itens for select to authenticated using ((select public.eh_equipe()));
create policy pedido_item_custos_ler on public.pedido_item_custos for select to authenticated using ((select public.eh_dono()));
create policy compra_item_custos_ler on public.compra_item_custos for select to authenticated using ((select public.eh_dono()));
create policy contas_pagar_ler on public.contas_pagar for select to authenticated using ((select public.eh_dono()));

-- ---------------------------------------------------------------- arquivos (Supabase Storage)
-- Pasta privada: nenhuma política para usuários; o servidor gera links assinados depois de conferir o perfil.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    execute $q$
      insert into storage.buckets (id, name, public, file_size_limit)
      values ('pedidos', 'pedidos', false, 52428800)
      on conflict (id) do update set public = false, file_size_limit = 52428800
    $q$;
  end if;
end $$;

-- ---------------------------------------------------------------- funções auxiliares
create function public.somar_dias_uteis(p_inicio date, p_dias integer) returns date
language plpgsql immutable set search_path = '' as $$
declare
  d date := p_inicio;
  n integer := 0;
begin
  if p_inicio is null or p_dias is null then return null; end if;
  while n < p_dias loop
    d := d + 1;
    if extract(isodow from d) < 6 then n := n + 1; end if;
  end loop;
  return d;
end $$;

create function public.reais_br(v numeric) returns text
language sql immutable set search_path = '' as $$
  select 'R$ ' || translate(to_char(v, 'FM999,999,999,990.00'), ',.', '.,')
$$;

create function public.pedido_pago(p_pedido uuid) returns numeric
language sql stable set search_path = '' as $$
  select coalesce(sum(valor), 0) from public.pedido_recebimentos where pedido_id = p_pedido and cancelado_em is null
$$;

-- Entrada paga = recebido cobre a primeira parcela (ou o pedido não tem parcelas: total zero).
create function public.pedido_entrada_paga(p_pedido uuid) returns boolean
language sql stable set search_path = '' as $$
  select public.pedido_pago(p_pedido) >= coalesce(
    (select valor from public.pedido_parcelas where pedido_id = p_pedido order by ordem limit 1), 0)
$$;

create function public.registrar_historico(p_pedido uuid, p_de public.etapa_pedido, p_para public.etapa_pedido, p_texto text)
returns void language sql set search_path = '' as $$
  insert into public.pedido_historico (pedido_id, etapa_de, etapa_para, descricao, ator_id)
  values (p_pedido, p_de, p_para, p_texto, (select auth.uid()))
$$;

-- Data prevista: conta os dias úteis do orçamento a partir do dia em que arte aprovada e entrada paga se juntam.
create function public.recalcular_previsao(p_pedido uuid) returns void
language plpgsql set search_path = '' as $$
declare v public.pedidos;
begin
  select * into v from public.pedidos where id = p_pedido;
  if v.data_prevista is null and not v.data_prevista_manual and v.arte_aprovada_em is not null
     and v.prazo_dias is not null and v.etapa <> 'cancelado' and public.pedido_entrada_paga(p_pedido) then
    update public.pedidos set data_prevista = public.somar_dias_uteis(public.hoje_bahia(), v.prazo_dias) where id = p_pedido;
    perform public.registrar_historico(p_pedido, null, null,
      'Entrega prevista para ' || to_char(public.somar_dias_uteis(public.hoje_bahia(), v.prazo_dias), 'DD/MM/YYYY') || '.');
  end if;
end $$;

-- Valor da conta a pagar = soma dos custos do pedido ao fornecedor (nulo se algum custo for desconhecido).
create function public.atualizar_conta_compra(p_compra uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_c public.compras;
  v_qtd integer;
  v_desconhecido boolean;
  v_soma numeric;
  v_ped text;
begin
  select * into v_c from public.compras where id = p_compra;
  select count(*), coalesce(bool_or(k.custo is null), false), sum(k.custo)
    into v_qtd, v_desconhecido, v_soma
  from public.compra_itens i left join public.compra_item_custos k on k.compra_item_id = i.id
  where i.compra_id = p_compra;

  if v_qtd = 0 then
    update public.compras set status = 'cancelado' where id = p_compra and status in ('a_enviar', 'problema');
    update public.contas_pagar set situacao = 'cancelada' where compra_id = p_compra and situacao = 'aberta';
    return;
  end if;
  select numero into v_ped from public.pedidos where id = v_c.pedido_id;
  insert into public.contas_pagar (compra_id, fornecedor_id, fornecedor_nome, descricao, valor)
  values (p_compra, v_c.fornecedor_id, v_c.fornecedor_nome, 'Pedido ' || v_ped || ' · ' || v_c.fornecedor_nome,
          case when v_desconhecido then null else v_soma end)
  on conflict (compra_id) do update set valor = excluded.valor
    where public.contas_pagar.situacao = 'aberta' and public.contas_pagar.valor is distinct from excluded.valor;
end $$;

-- Coloca as linhas de custo externas de um item nos pedidos ao fornecedor "a enviar" do pedido.
create function public.montar_compras_item(p_item uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_i public.pedido_itens;
  v_l jsonb;
  v_f uuid;
  v_compra uuid;
  v_ci uuid;
begin
  select * into v_i from public.pedido_itens where id = p_item;
  for v_l in select * from jsonb_array_elements(coalesce((select linhas from public.pedido_item_custos where item_id = p_item), '[]')) loop
    v_f := nullif(v_l ->> 'fornecedor_id', '')::uuid;
    continue when v_f is null;
    select id into v_compra from public.compras where pedido_id = v_i.pedido_id and fornecedor_id = v_f and status = 'a_enviar';
    if v_compra is null then
      insert into public.compras (pedido_id, fornecedor_id, fornecedor_nome)
      values (v_i.pedido_id, v_f, coalesce((select nome from public.fornecedores where id = v_f), v_l ->> 'fornecedor_nome', 'Fornecedor'))
      returning id into v_compra;
    end if;
    insert into public.compra_itens (compra_id, pedido_item_id, tipo, produto_id, descricao, medidas, quantidade, base, unidade)
    values (v_compra, p_item, (v_l ->> 'tipo')::public.tipo_linha_compra, nullif(v_l ->> 'produto_id', '')::uuid,
            coalesce(v_l ->> 'descricao', v_i.descricao), v_i.medidas_texto, v_i.quantidade,
            (v_l ->> 'base')::numeric, coalesce((v_l ->> 'unidade')::public.unidade_venda, v_i.unidade))
    returning id into v_ci;
    insert into public.compra_item_custos (compra_item_id, compra_id, custo) values (v_ci, v_compra, (v_l ->> 'custo')::numeric);
    perform public.atualizar_conta_compra(v_compra);
    v_compra := null;
  end loop;
end $$;

-- ---------------------------------------------------------------- aprovar orçamento → pedido
-- p: {versao, forma_pagamento, itens: [{orcamento_item_id, medidas_texto, fornecedor_id, fornecedor_nome, custo: {...}}]}
-- Idempotente: se o orçamento já virou pedido, devolve o mesmo pedido.
create function public.aprovar_orcamento(p_id uuid, p jsonb, p_ator uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v_o public.orcamentos;
  v_existente record;
  v_hoje date := public.hoje_bahia();
  v_seq integer;
  v_pid uuid;
  v_item public.orcamento_itens;
  v_dados jsonb;
  v_novo uuid;
  v_forma public.forma_pagamento_pedido := (p ->> 'forma_pagamento')::public.forma_pagamento_pedido;
  v_total numeric;
  v_entrada numeric;
  v_numero text;
begin
  select * into v_o from public.orcamentos where id = p_id for update;
  if not found then
    raise exception 'Orçamento não encontrado.' using errcode = 'P0002';
  end if;
  select id, numero into v_existente from public.pedidos where orcamento_id = p_id;
  if found then
    return jsonb_build_object('id', v_existente.id, 'numero', v_existente.numero, 'existente', true);
  end if;
  if v_o.status not in ('rascunho', 'enviado') then
    raise exception 'Orçamento % já foi %.', v_o.numero, v_o.status using errcode = '55000';
  end if;
  if v_o.desconto_pendente then
    raise exception 'O desconto deste orçamento precisa de liberação do dono.' using errcode = '55000';
  end if;
  if v_o.validade_ate < v_hoje then
    raise exception 'Orçamento vencido. Abra e salve de novo para renovar a validade.' using errcode = '55000';
  end if;
  if v_o.versao <> (p ->> 'versao')::integer
     or coalesce(jsonb_array_length(p -> 'itens'), -1) <> (select count(*) from public.orcamento_itens where orcamento_id = p_id) then
    raise exception 'Este orçamento foi alterado por outra pessoa. Recarregue a página.' using errcode = '40001';
  end if;

  update public.orcamentos set status = 'aprovado', decidido_em = now(), decidido_por = p_ator where id = p_id;

  insert into public.pedido_contadores as c (ano, ultimo) values (extract(year from v_hoje)::integer, 1)
  on conflict (ano) do update set ultimo = c.ultimo + 1
  returning ultimo into v_seq;

  insert into public.pedidos (
    ano, sequencial, orcamento_id, orcamento_numero, cliente_id, cliente_nome, cliente_whatsapp, cliente_endereco,
    tabela_preco_id, tabela_nome, forma_pagamento, subtotal, desconto, prazo_dias, prazo_texto, observacoes,
    tem_instalacao, criado_por, atualizado_por)
  values (
    extract(year from v_hoje)::integer, v_seq, p_id, v_o.numero, v_o.cliente_id, v_o.cliente_nome, v_o.cliente_whatsapp,
    v_o.cliente_endereco, v_o.tabela_preco_id, v_o.tabela_nome, v_forma, v_o.subtotal, v_o.desconto, v_o.prazo_dias,
    v_o.prazo_texto, v_o.observacoes,
    exists (select 1 from public.orcamento_itens where orcamento_id = p_id and com_aplicacao), p_ator, p_ator)
  returning id, numero, total into v_pid, v_numero, v_total;

  for v_item in select * from public.orcamento_itens where orcamento_id = p_id order by ordem loop
    select x.value into v_dados from jsonb_array_elements(p -> 'itens') as x(value)
    where (x.value ->> 'orcamento_item_id')::uuid = v_item.id;
    if v_dados is null then
      raise exception 'Este orçamento foi alterado por outra pessoa. Recarregue a página.' using errcode = '40001';
    end if;
    insert into public.pedido_itens (
      pedido_id, ordem, orcamento_item_id, produto_id, descricao, unidade, medidas_texto, largura_m, altura_m, quantidade,
      base, area_pecas, area_consumida, bobina_m, faixas, cobrou_area_consumida, com_aplicacao, preco_unitario,
      total_produto, total_adicionais, desconto_rateado, fornecedor_id, fornecedor_nome)
    values (
      v_pid, v_item.ordem, v_item.id, v_item.produto_id, v_item.descricao, v_item.unidade, coalesce(v_dados ->> 'medidas_texto', ''),
      v_item.largura_m, v_item.altura_m, v_item.quantidade, v_item.base, v_item.area_pecas, v_item.area_consumida,
      v_item.bobina_m, v_item.faixas, v_item.cobrou_area_consumida, v_item.com_aplicacao, v_item.preco_unitario,
      v_item.total_produto, v_item.total_adicionais, v_item.desconto_rateado,
      nullif(v_dados ->> 'fornecedor_id', '')::uuid, v_dados ->> 'fornecedor_nome')
    returning id into v_novo;

    insert into public.pedido_item_adicionais (item_id, produto_id, descricao, unidade, base, preco_unitario, total, incluso)
    select v_novo, a.produto_id, a.descricao, a.unidade, a.base, a.preco_unitario, a.total, a.incluso
    from public.orcamento_item_adicionais a where a.item_id = v_item.id;

    insert into public.pedido_item_custos (
      item_id, pedido_id, produto_custo_id, fornecedor_nome, custo_unitario, base_custo, custo_produto, custo_adicionais,
      custo_total, forma_laser, escolhas, linhas, detalhe)
    values (
      v_novo, v_pid, nullif(v_dados #>> '{custo,produto_custo_id}', '')::uuid, v_dados #>> '{custo,fornecedor_nome}',
      (v_dados #>> '{custo,custo_unitario}')::numeric, (v_dados #>> '{custo,base_custo}')::numeric,
      (v_dados #>> '{custo,custo_produto}')::numeric, (v_dados #>> '{custo,custo_adicionais}')::numeric,
      (v_dados #>> '{custo,custo_total}')::numeric, (v_dados #>> '{custo,forma_laser}')::public.forma_laser,
      coalesce(v_dados #> '{custo,escolhas}', '{}'), coalesce(v_dados #> '{custo,linhas}', '[]'),
      coalesce(v_dados #> '{custo,detalhe}', '{}'));

    perform public.montar_compras_item(v_novo);
    v_dados := null;
  end loop;

  -- Parcelas: 50% + 50% (entrada arredondada para cima no centavo), ou total antes da produção.
  if v_total > 0 then
    if v_forma = 'metade' then
      v_entrada := round(v_total / 2, 2);
      insert into public.pedido_parcelas (pedido_id, ordem, descricao, valor, quando) values
        (v_pid, 1, 'Entrada (50%)', v_entrada, 'aprovacao');
      if v_total - v_entrada > 0 then
        insert into public.pedido_parcelas (pedido_id, ordem, descricao, valor, quando) values
          (v_pid, 2, 'Restante na entrega (50%)', v_total - v_entrada, 'entrega');
      end if;
    elsif v_forma = 'cartao' then
      insert into public.pedido_parcelas (pedido_id, ordem, descricao, valor, quando) values
        (v_pid, 1, 'Total no cartão antes da produção', v_total, 'aprovacao');
    else
      insert into public.pedido_parcelas (pedido_id, ordem, descricao, valor, quando) values
        (v_pid, 1, 'Total antecipado (Pix/dinheiro)', v_total, 'aprovacao');
    end if;
  end if;

  perform public.registrar_historico(v_pid, null, 'aguardando_arte', 'Pedido criado a partir do orçamento ' || v_o.numero || '.');
  return jsonb_build_object('id', v_pid, 'numero', v_numero, 'existente', false);
end $$;

-- O orçamento só é aprovado junto com a criação do pedido (aprovar_orcamento).
create or replace function public.mudar_status_orcamento(p_id uuid, p_acao text, p_ator uuid) returns jsonb
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v_o public.orcamentos;
  v_vencido boolean;
  v_alvo public.status_orcamento;
begin
  if p_acao = 'recusar' then v_alvo := 'recusado';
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
  elsif p_acao = 'enviar' and v_o.desconto_pendente then
    raise exception 'O desconto deste orçamento precisa de liberação do dono.' using errcode = '55000';
  elsif p_acao = 'enviar' then
    if v_o.status not in ('rascunho', 'enviado') then
      raise exception 'Orçamento já foi %.', v_o.status using errcode = '55000';
    end if;
    if v_vencido then
      raise exception 'Orçamento vencido. Abra e salve de novo para renovar a validade.' using errcode = '55000';
    end if;
    update public.orcamentos set status = 'enviado', enviado_em = coalesce(enviado_em, now()) where id = p_id;
  elsif p_acao in ('recusar', 'cancelar') then
    if v_o.status = v_alvo then
      null;
    elsif v_o.status not in ('rascunho', 'enviado') then
      raise exception 'Orçamento já foi %.', v_o.status using errcode = '55000';
    else
      update public.orcamentos set status = v_alvo, decidido_em = now(), decidido_por = p_ator where id = p_id;
    end if;
  else
    raise exception 'Ação desconhecida.' using errcode = '22023';
  end if;

  select * into v_o from public.orcamentos where id = p_id;
  return jsonb_build_object('id', v_o.id, 'numero', v_o.numero, 'status', v_o.status);
end $$;

-- ---------------------------------------------------------------- etapas do pedido
-- Códigos IX001/IX002 = avisos que a tela confirma com a pessoa (p_confirmar = true para seguir).
create function public.mudar_etapa_pedido(p_id uuid, p_etapa public.etapa_pedido, p_confirmar boolean, p_ator uuid)
returns jsonb language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.pedidos;
  v_falta numeric;
  v_rotulo text;
begin
  select * into v from public.pedidos where id = p_id for update;
  if not found then
    raise exception 'Pedido não encontrado.' using errcode = 'P0002';
  end if;
  if v.etapa = p_etapa then
    return jsonb_build_object('id', v.id, 'etapa', v.etapa);
  end if;
  if p_etapa = 'cancelado' then
    raise exception 'Use a opção Cancelar pedido.' using errcode = '22023';
  end if;
  if v.etapa = 'cancelado' then
    raise exception 'Pedido cancelado não muda de etapa.' using errcode = '55000';
  end if;
  if v.etapa = 'entregue' and v_perfil <> 'dono' then
    raise exception 'Pedido entregue só pode ser reaberto por um dono.' using errcode = '42501';
  end if;
  if p_etapa = 'instalacao' and not v.tem_instalacao then
    raise exception 'Este pedido não tem instalação.' using errcode = '55000';
  end if;
  if not coalesce(p_confirmar, false) then
    if p_etapa = 'producao' and v.etapa in ('aguardando_arte', 'arte_em_aprovacao') and not public.pedido_entrada_paga(p_id) then
      raise exception 'A entrada deste pedido ainda não foi paga. Mandar para produção mesmo assim?' using errcode = 'IX001';
    end if;
    v_falta := v.total - public.pedido_pago(p_id);
    if p_etapa = 'entregue' and v_falta > 0 then
      raise exception 'Ainda falta receber %. Marcar como entregue mesmo assim?', public.reais_br(v_falta) using errcode = 'IX002';
    end if;
  end if;

  update public.pedidos set
    etapa = p_etapa,
    entregue_em = case when p_etapa = 'entregue' then now() else null end,
    atualizado_por = p_ator
  where id = p_id;
  v_rotulo := case p_etapa
    when 'aguardando_arte' then 'Aguardando arte' when 'arte_em_aprovacao' then 'Arte em aprovação'
    when 'producao' then 'Em produção / No terceirizado' when 'pronto' then 'Pronto'
    when 'instalacao' then 'Instalação' when 'entregue' then 'Entregue' else p_etapa::text end;
  perform public.registrar_historico(p_id, v.etapa, p_etapa, 'Etapa: ' || v_rotulo || '.');
  perform public.recalcular_previsao(p_id);
  return jsonb_build_object('id', p_id, 'etapa', p_etapa);
end $$;

-- p: {data_prevista?, observacoes?, tem_instalacao?, instalacao_em?, nota_numero?} — só as chaves presentes mudam.
create function public.atualizar_pedido(p_id uuid, p jsonb, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.pedidos;
begin
  select * into v from public.pedidos where id = p_id for update;
  if not found then
    raise exception 'Pedido não encontrado.' using errcode = 'P0002';
  end if;
  if v.etapa = 'cancelado' then
    raise exception 'Pedido cancelado não pode ser alterado.' using errcode = '55000';
  end if;
  if p ? 'tem_instalacao' and not (p ->> 'tem_instalacao')::boolean and v.etapa = 'instalacao' then
    raise exception 'O pedido está na etapa Instalação. Mude a etapa antes.' using errcode = '55000';
  end if;
  update public.pedidos set
    data_prevista = case when p ? 'data_prevista' then nullif(p ->> 'data_prevista', '')::date else data_prevista end,
    data_prevista_manual = case when p ? 'data_prevista' then nullif(p ->> 'data_prevista', '') is not null else data_prevista_manual end,
    observacoes = case when p ? 'observacoes' then nullif(btrim(p ->> 'observacoes'), '') else observacoes end,
    tem_instalacao = case when p ? 'tem_instalacao' then (p ->> 'tem_instalacao')::boolean else tem_instalacao end,
    instalacao_em = case when p ? 'instalacao_em' then nullif(p ->> 'instalacao_em', '')::timestamptz else instalacao_em end,
    nota_numero = case when p ? 'nota_numero' then nullif(btrim(p ->> 'nota_numero'), '') else nota_numero end,
    atualizado_por = p_ator
  where id = p_id;
  if p ? 'data_prevista' then
    perform public.registrar_historico(p_id, null, null, case when nullif(p ->> 'data_prevista', '') is null
      then 'Data prevista apagada (volta a ser calculada).'
      else 'Data prevista ajustada para ' || to_char((p ->> 'data_prevista')::date, 'DD/MM/YYYY') || '.' end);
    perform public.recalcular_previsao(p_id);
  end if;
  if p ? 'instalacao_em' and nullif(p ->> 'instalacao_em', '') is not null then
    perform public.registrar_historico(p_id, null, null, 'Instalação marcada.');
  end if;
end $$;

-- Atendente cancela pedido sem pagamento; com pagamento, só o dono (o valor fica registrado para devolução).
create function public.cancelar_pedido(p_id uuid, p_motivo text, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.pedidos;
begin
  select * into v from public.pedidos where id = p_id for update;
  if not found then
    raise exception 'Pedido não encontrado.' using errcode = 'P0002';
  end if;
  if v.etapa = 'cancelado' then return; end if;
  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo do cancelamento.' using errcode = '23514';
  end if;
  if v.etapa = 'entregue' then
    raise exception 'Pedido entregue não pode ser cancelado.' using errcode = '55000';
  end if;
  if public.pedido_pago(p_id) > 0 and v_perfil <> 'dono' then
    raise exception 'Este pedido tem pagamento registrado. Só um dono pode cancelar.' using errcode = '42501';
  end if;
  update public.pedidos set etapa = 'cancelado', cancelado_em = now(), cancelado_por = p_ator,
    cancelado_motivo = btrim(p_motivo), atualizado_por = p_ator where id = p_id;
  update public.contas_pagar set situacao = 'cancelada'
  where situacao = 'aberta' and compra_id in (select id from public.compras where pedido_id = p_id and status = 'a_enviar');
  update public.compras set status = 'cancelado' where pedido_id = p_id and status = 'a_enviar';
  perform public.registrar_historico(p_id, v.etapa, 'cancelado', 'Pedido cancelado: ' || btrim(p_motivo));
end $$;

-- ---------------------------------------------------------------- pagamentos
-- p: {valor, meio, recebido_em, observacao}
create function public.registrar_recebimento(p_pedido uuid, p jsonb, p_ator uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.pedidos;
  v_valor numeric := (p ->> 'valor')::numeric;
  v_data date := coalesce(nullif(p ->> 'recebido_em', '')::date, public.hoje_bahia());
  v_id uuid;
begin
  select * into v from public.pedidos where id = p_pedido for update;
  if not found then
    raise exception 'Pedido não encontrado.' using errcode = 'P0002';
  end if;
  if v.etapa = 'cancelado' then
    raise exception 'Pedido cancelado não recebe pagamento.' using errcode = '55000';
  end if;
  if v_valor is null or v_valor <= 0 then
    raise exception 'Informe um valor maior que zero.' using errcode = '23514';
  end if;
  if v_valor > v.total - public.pedido_pago(p_pedido) then
    raise exception 'O valor passa do que falta receber.' using errcode = '23514';
  end if;
  if v_data > public.hoje_bahia() then
    raise exception 'A data do recebimento não pode ser no futuro.' using errcode = '23514';
  end if;
  insert into public.pedido_recebimentos (pedido_id, valor, meio, recebido_em, observacao, registrado_por)
  values (p_pedido, v_valor, (p ->> 'meio')::public.meio_recebimento, v_data, nullif(btrim(p ->> 'observacao'), ''), p_ator)
  returning id into v_id;
  perform public.registrar_historico(p_pedido, null, null,
    'Recebido ' || public.reais_br(v_valor) || '.');
  perform public.recalcular_previsao(p_pedido);
  return v_id;
end $$;

create function public.cancelar_recebimento(p_id uuid, p_motivo text, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.pedido_recebimentos;
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode cancelar um recebimento.' using errcode = '42501';
  end if;
  select * into v from public.pedido_recebimentos where id = p_id for update;
  if not found then
    raise exception 'Recebimento não encontrado.' using errcode = 'P0002';
  end if;
  if v.cancelado_em is not null then return; end if;
  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo.' using errcode = '23514';
  end if;
  update public.pedido_recebimentos set cancelado_em = now(), cancelado_por = p_ator, cancelado_motivo = btrim(p_motivo) where id = p_id;
  perform public.registrar_historico(v.pedido_id, null, null, 'Recebimento cancelado: ' || btrim(p_motivo));
end $$;

-- ---------------------------------------------------------------- artes e nota fiscal
-- p: {tipo, caminho, nome, tamanho, mime}. O servidor confere o arquivo no Storage antes de chamar.
create function public.registrar_arquivo(p_pedido uuid, p jsonb, p_ator uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v_id uuid;
begin
  if not exists (select 1 from public.pedidos where id = p_pedido) then
    raise exception 'Pedido não encontrado.' using errcode = 'P0002';
  end if;
  if (p ->> 'caminho') not like p_pedido::text || '/%' then
    raise exception 'Arquivo inválido.' using errcode = '22023';
  end if;
  insert into public.pedido_arquivos (pedido_id, tipo, caminho, nome, tamanho, mime, enviado_por)
  values (p_pedido, (p ->> 'tipo')::public.tipo_arquivo_pedido, p ->> 'caminho', p ->> 'nome', (p ->> 'tamanho')::bigint,
          nullif(p ->> 'mime', ''), p_ator)
  returning id into v_id;
  perform public.registrar_historico(p_pedido, null, null,
    case when p ->> 'tipo' = 'nota' then 'Nota fiscal anexada: ' else 'Arte anexada: ' end || (p ->> 'nome'));
  return v_id;
end $$;

create function public.aprovar_prova(p_arquivo uuid, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.pedido_arquivos;
begin
  select * into v from public.pedido_arquivos where id = p_arquivo for update;
  if not found then
    raise exception 'Arquivo não encontrado.' using errcode = 'P0002';
  end if;
  if v.tipo <> 'arte' then
    raise exception 'Só artes podem ser aprovadas.' using errcode = '22023';
  end if;
  if v.prova_aprovada then return; end if;
  update public.pedido_arquivos set prova_aprovada = true, aprovada_em = now(), aprovada_por = p_ator where id = p_arquivo;
  update public.pedidos set arte_aprovada_em = coalesce(arte_aprovada_em, now()), atualizado_por = p_ator where id = v.pedido_id;
  perform public.registrar_historico(v.pedido_id, null, null, 'Prova aprovada pelo cliente: ' || v.nome);
  perform public.recalcular_previsao(v.pedido_id);
end $$;

-- Devolve o caminho para o servidor apagar o arquivo do Storage.
create function public.remover_arquivo(p_arquivo uuid, p_ator uuid) returns text
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.pedido_arquivos;
begin
  select * into v from public.pedido_arquivos where id = p_arquivo for update;
  if not found then
    raise exception 'Arquivo não encontrado.' using errcode = 'P0002';
  end if;
  if v.prova_aprovada and v_perfil <> 'dono' then
    raise exception 'Prova aprovada só pode ser removida por um dono.' using errcode = '42501';
  end if;
  delete from public.pedido_arquivos where id = p_arquivo;
  if v.prova_aprovada and not exists (select 1 from public.pedido_arquivos where pedido_id = v.pedido_id and prova_aprovada) then
    update public.pedidos set arte_aprovada_em = null where id = v.pedido_id;
  end if;
  perform public.registrar_historico(v.pedido_id, null, null, 'Arquivo removido: ' || v.nome);
  return v.caminho;
end $$;

-- ---------------------------------------------------------------- trocar fornecedor (dono)
-- p: {fornecedor_id, fornecedor_nome, custo: {...mesmos campos de pedido_item_custos, com linhas}}
create function public.trocar_fornecedor_item(p_item uuid, p jsonb, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v_i public.pedido_itens;
  v_p public.pedidos;
  v_bloq text;
  v_antigas uuid[];
  v_c uuid;
  v_de text;
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode trocar o fornecedor.' using errcode = '42501';
  end if;
  select * into v_i from public.pedido_itens where id = p_item;
  if not found then
    raise exception 'Item não encontrado.' using errcode = 'P0002';
  end if;
  select * into v_p from public.pedidos where id = v_i.pedido_id for update;
  if v_p.etapa in ('entregue', 'cancelado') then
    raise exception 'Pedido % já foi %.', v_p.numero, v_p.etapa using errcode = '55000';
  end if;
  select string_agg(distinct c.fornecedor_nome, ', ') into v_bloq
  from public.compra_itens ci join public.compras c on c.id = ci.compra_id
  where ci.pedido_item_id = p_item and c.status in ('enviado', 'chegou');
  if v_bloq is not null then
    raise exception 'O pedido ao fornecedor % já foi enviado. Marque "Com problema" ou cancele antes de trocar.', v_bloq using errcode = '55000';
  end if;
  if exists (select 1 from public.compra_itens ci join public.contas_pagar cp on cp.compra_id = ci.compra_id
             where ci.pedido_item_id = p_item and cp.situacao = 'paga') then
    raise exception 'A conta desse fornecedor já foi paga. Reabra a conta antes de trocar.' using errcode = '55000';
  end if;

  select array_agg(distinct compra_id) into v_antigas from public.compra_itens where pedido_item_id = p_item;
  delete from public.compra_itens where pedido_item_id = p_item;
  v_de := coalesce(v_i.fornecedor_nome, 'Produção interna');

  update public.pedido_item_custos set
    custo_total_original = coalesce(custo_total_original, custo_total),
    produto_custo_id = nullif(p #>> '{custo,produto_custo_id}', '')::uuid,
    fornecedor_nome = p #>> '{custo,fornecedor_nome}',
    custo_unitario = (p #>> '{custo,custo_unitario}')::numeric,
    base_custo = (p #>> '{custo,base_custo}')::numeric,
    custo_produto = (p #>> '{custo,custo_produto}')::numeric,
    custo_adicionais = (p #>> '{custo,custo_adicionais}')::numeric,
    custo_total = (p #>> '{custo,custo_total}')::numeric,
    forma_laser = (p #>> '{custo,forma_laser}')::public.forma_laser,
    escolhas = coalesce(p #> '{custo,escolhas}', '{}'),
    linhas = coalesce(p #> '{custo,linhas}', '[]'),
    detalhe = coalesce(p #> '{custo,detalhe}', '{}'),
    trocado_em = now(),
    trocado_por = p_ator
  where item_id = p_item;
  update public.pedido_itens set fornecedor_id = nullif(p ->> 'fornecedor_id', '')::uuid, fornecedor_nome = p ->> 'fornecedor_nome'
  where id = p_item;

  perform public.montar_compras_item(p_item);
  foreach v_c in array coalesce(v_antigas, '{}') loop
    perform public.atualizar_conta_compra(v_c);
  end loop;
  perform public.registrar_historico(v_p.id, null, null,
    'Fornecedor de "' || v_i.descricao || '" trocado: ' || v_de || ' → ' || coalesce(p ->> 'fornecedor_nome', 'Produção interna') || '.');
end $$;

-- ---------------------------------------------------------------- pedidos ao fornecedor
create function public.mudar_status_compra(p_id uuid, p_status public.status_compra, p_texto text, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.compras;
  v_prazo integer;
  v_rotulo text;
begin
  select * into v from public.compras where id = p_id for update;
  if not found then
    raise exception 'Pedido ao fornecedor não encontrado.' using errcode = 'P0002';
  end if;
  if v.status = p_status and p_status <> 'problema' then return; end if;
  if v.status in ('chegou', 'cancelado') then
    raise exception 'Este pedido ao fornecedor já está %.', case v.status when 'chegou' then 'como "chegou"' else 'cancelado' end
      using errcode = '55000';
  end if;
  if p_status = 'a_enviar' then
    raise exception 'Não é possível voltar para "a enviar".' using errcode = '22023';
  end if;
  if p_status = 'chegou' and v.status = 'a_enviar' then
    raise exception 'Marque como enviado antes.' using errcode = '55000';
  end if;
  if p_status = 'problema' and length(btrim(coalesce(p_texto, ''))) = 0 then
    raise exception 'Descreva o problema.' using errcode = '23514';
  end if;
  if p_status = 'enviado' and v.status = 'a_enviar' then
    select prazo_dias_uteis into v_prazo from public.fornecedores where id = v.fornecedor_id;
  end if;
  update public.compras set
    status = p_status,
    enviado_em = case when p_status = 'enviado' then coalesce(enviado_em, now()) else enviado_em end,
    prometido_para = case when p_status = 'enviado' and prometido_para is null
                          then public.somar_dias_uteis(public.hoje_bahia(), v_prazo) else prometido_para end,
    chegou_em = case when p_status = 'chegou' then now() else chegou_em end,
    problema = case when p_status = 'problema' then btrim(p_texto) else problema end
  where id = p_id;
  if p_status = 'cancelado' then
    update public.contas_pagar set situacao = 'cancelada' where compra_id = p_id and situacao = 'aberta';
  end if;
  v_rotulo := case p_status when 'enviado' then 'enviado' when 'chegou' then 'chegou' when 'problema' then 'com problema'
                            else 'cancelado' end;
  perform public.registrar_historico(v.pedido_id, null, null, 'Pedido ao fornecedor ' || v.fornecedor_nome || ': ' || v_rotulo ||
    case when p_status = 'problema' then ' (' || btrim(p_texto) || ')' else '' end || '.');
end $$;

-- p: {prometido_para?, observacoes?}
create function public.atualizar_compra(p_id uuid, p jsonb, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
begin
  update public.compras set
    prometido_para = case when p ? 'prometido_para' then nullif(p ->> 'prometido_para', '')::date else prometido_para end,
    observacoes = case when p ? 'observacoes' then nullif(btrim(p ->> 'observacoes'), '') else observacoes end
  where id = p_id;
  if not found then
    raise exception 'Pedido ao fornecedor não encontrado.' using errcode = 'P0002';
  end if;
end $$;

-- ---------------------------------------------------------------- contas a pagar (dono)
create function public.marcar_conta_paga(p_id uuid, p_pago_em date, p_forma public.forma_pagamento, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.contas_pagar;
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode marcar contas como pagas.' using errcode = '42501';
  end if;
  select * into v from public.contas_pagar where id = p_id for update;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = 'P0002';
  end if;
  if v.situacao = 'paga' then return; end if;
  if v.situacao = 'cancelada' then
    raise exception 'Conta cancelada.' using errcode = '55000';
  end if;
  if v.valor is null then
    raise exception 'Cadastre o custo antes de marcar como paga.' using errcode = '55000';
  end if;
  if p_pago_em is null or p_pago_em > public.hoje_bahia() then
    raise exception 'Informe a data do pagamento (hoje ou antes).' using errcode = '23514';
  end if;
  update public.contas_pagar set situacao = 'paga', pago_em = p_pago_em, pago_por = p_ator, forma = p_forma where id = p_id;
end $$;

create function public.reabrir_conta(p_id uuid, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode reabrir contas.' using errcode = '42501';
  end if;
  update public.contas_pagar set situacao = 'aberta', pago_em = null, pago_por = null, forma = null
  where id = p_id and situacao = 'paga';
end $$;

-- ---------------------------------------------------------------- armazenamento usado (painel do dono)
create function public.armazenamento_usado() returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare v bigint;
begin
  if exists (select 1 from pg_namespace where nspname = 'storage') then
    execute 'select coalesce(sum((metadata ->> ''size'')::bigint), 0) from storage.objects' into v;
  else
    select coalesce(sum(tamanho), 0) into v from public.pedido_arquivos;
  end if;
  return v;
end $$;

-- ---------------------------------------------------------------- execução só pelo servidor
do $$
declare f text;
begin
  foreach f in array array[
    'public.somar_dias_uteis(date, integer)', 'public.reais_br(numeric)', 'public.pedido_pago(uuid)', 'public.pedido_entrada_paga(uuid)',
    'public.registrar_historico(uuid, public.etapa_pedido, public.etapa_pedido, text)', 'public.recalcular_previsao(uuid)',
    'public.atualizar_conta_compra(uuid)', 'public.montar_compras_item(uuid)', 'public.aprovar_orcamento(uuid, jsonb, uuid)',
    'public.mudar_status_orcamento(uuid, text, uuid)',
    'public.mudar_etapa_pedido(uuid, public.etapa_pedido, boolean, uuid)', 'public.atualizar_pedido(uuid, jsonb, uuid)',
    'public.cancelar_pedido(uuid, text, uuid)', 'public.registrar_recebimento(uuid, jsonb, uuid)',
    'public.cancelar_recebimento(uuid, text, uuid)', 'public.registrar_arquivo(uuid, jsonb, uuid)',
    'public.aprovar_prova(uuid, uuid)', 'public.remover_arquivo(uuid, uuid)', 'public.trocar_fornecedor_item(uuid, jsonb, uuid)',
    'public.mudar_status_compra(uuid, public.status_compra, text, uuid)', 'public.atualizar_compra(uuid, jsonb, uuid)',
    'public.marcar_conta_paga(uuid, date, public.forma_pagamento, uuid)', 'public.reabrir_conta(uuid, uuid)',
    'public.armazenamento_usado()']
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
