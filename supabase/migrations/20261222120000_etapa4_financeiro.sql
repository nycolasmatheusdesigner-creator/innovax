-- INNOVAX · Etapa 4 · Financeiro e lucro.
-- Mesmo modelo das etapas 2 e 3: o servidor grava pelas funções abaixo, que só a chave secreta (service_role)
-- executa. Despesas, retiradas, taxas da maquininha e relatórios são só do dono. A atendente vê apenas a lista
-- de quem está devendo (cliente, valor, vencimento), sem custo nem lucro.
--
-- Regras de conta (docs/telas/.../02-regras-de-negocio.md):
--   Venda conta no dia em que o cliente aprovou (pedidos.criado_em); pedido cancelado sai.
--   Lucro do pedido = vendido − custo dos itens − frete − ajuste do fornecedor − taxa da maquininha − despesas ligadas ao pedido.
--   Lucro do mês = lucro dos pedidos do mês − despesas operacionais com competência no mês.
--   Pagar a conta do fornecedor é saída de caixa, mas não desconta o lucro de novo (o custo já está no pedido).
--   Retirada dos sócios sai do caixa, mas não é despesa nem desconta lucro.
--   Cartão (débito ou crédito) conta como recebido no dia, já com a taxa descontada.

-- ---------------------------------------------------------------- tipos
create type public.tipo_despesa as enum ('operacional', 'custo_pedido');

-- ---------------------------------------------------------------- configurações
alter table public.configuracoes
  -- Limite anual do MEI. Confira o valor vigente; muda por lei.
  add column limite_mei numeric(14, 2) not null default 81000 check (limite_mei > 0),
  add column socios text[] not null default array['Álvaro', 'Nycolas']
    check (cardinality(socios) between 1 and 10),
  add column msg_cobranca text not null default
    'Olá, {cliente}! Passando para lembrar do pagamento de {valor} do pedido {numero}, com vencimento em {data}. Qualquer dúvida, estou à disposição.'
    check (length(msg_cobranca) <= 1000);

-- Só o dono lê e altera. Taxas vazias = ainda não cadastradas (o lucro avisa).
-- credito_parcelado: {"2": 4.59, "3": 5.2, ...} (número de parcelas → %).
create table public.taxas_maquininha (
  id smallint primary key default 1 check (id = 1),
  debito_pct numeric(6, 3) check (debito_pct between 0 and 100),
  credito_vista_pct numeric(6, 3) check (credito_vista_pct between 0 and 100),
  credito_parcelado jsonb not null default '{}' check (jsonb_typeof(credito_parcelado) = 'object'),
  atualizado_em timestamptz not null default now()
);
insert into public.taxas_maquininha (id) values (1);
create trigger taxas_maquininha_atualizado before update on public.taxas_maquininha
  for each row execute function public.tocar_atualizado_em();

-- ---------------------------------------------------------------- recebimentos: parcelas do cartão e taxa
alter table public.pedido_recebimentos
  add column parcelas smallint not null default 1 check (parcelas between 1 and 12),
  add constraint pedido_recebimentos_parcelas_credito check (meio = 'credito' or parcelas = 1);

-- Só o dono lê. taxa_pct nula = taxa não cadastrada na hora do recebimento.
create table public.recebimento_taxas (
  recebimento_id uuid primary key references public.pedido_recebimentos (id) on delete cascade,
  pedido_id uuid not null references public.pedidos (id) on delete cascade,
  taxa_pct numeric(6, 3),
  taxa_valor numeric(14, 2) not null default 0 check (taxa_valor >= 0)
);
create index recebimento_taxas_pedido_idx on public.recebimento_taxas (pedido_id);

-- ---------------------------------------------------------------- parcelas: vencimento
-- Vencimento: entrada = dia da aprovação; restante = dia da entrega (ou a data prevista). O dono pode mudar.
alter table public.pedido_parcelas add column vence_em_manual date;

-- ---------------------------------------------------------------- contas dos fornecedores: frete e ajuste
alter table public.contas_pagar
  add column custo_previsto numeric(14, 2),
  add column frete numeric(14, 2) not null default 0 check (frete >= 0),
  add column ajuste numeric(14, 2) not null default 0,
  add column ajuste_motivo text check (length(ajuste_motivo) <= 300);
update public.contas_pagar set custo_previsto = valor;

-- ---------------------------------------------------------------- despesas
create table public.categorias_despesa (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(btrim(nome)) between 1 and 60),
  criado_em timestamptz not null default now()
);
create unique index categorias_despesa_nome_unico on public.categorias_despesa (lower(btrim(nome)));
insert into public.categorias_despesa (nome) values
  ('Aluguel'), ('Energia'), ('Internet e telefone'), ('Salários'), ('Impostos'), ('Manutenção'),
  ('Material de escritório'), ('Combustível'), ('Frete'), ('Sistema e assinaturas'), ('Marketing'), ('Outros');

-- Despesas que repetem todo mês. Valor vazio = a definir a cada mês (ex.: DAS do MEI).
create table public.despesas_fixas (
  id uuid primary key default gen_random_uuid(),
  descricao text not null check (length(btrim(descricao)) between 1 and 200),
  categoria_id uuid not null references public.categorias_despesa (id),
  valor numeric(14, 2) check (valor > 0),
  dia_vencimento smallint not null default 10 check (dia_vencimento between 1 and 28),
  forma public.meio_recebimento,
  fornecedor_id uuid references public.fornecedores (id),
  ativa boolean not null default true,
  inicio date not null default date_trunc('month', public.hoje_bahia())::date check (extract(day from inicio) = 1),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create trigger despesas_fixas_atualizado before update on public.despesas_fixas
  for each row execute function public.tocar_atualizado_em();
insert into public.despesas_fixas (descricao, categoria_id, valor, dia_vencimento, forma)
  select 'DAS MEI', id, null, 20, 'pix' from public.categorias_despesa where nome = 'Impostos';

create table public.despesas (
  id uuid primary key default gen_random_uuid(),
  descricao text not null check (length(btrim(descricao)) between 1 and 200),
  categoria_id uuid not null references public.categorias_despesa (id),
  tipo public.tipo_despesa not null default 'operacional',
  valor numeric(14, 2) check (valor > 0),
  competencia date not null check (extract(day from competencia) = 1),
  vence_em date,
  forma_prevista public.meio_recebimento,
  observacao text check (length(observacao) <= 1000),
  fornecedor_id uuid references public.fornecedores (id),
  pedido_id uuid references public.pedidos (id),
  fixa_id uuid references public.despesas_fixas (id) on delete set null,
  cancelada_em timestamptz,
  cancelada_por uuid references public.usuarios (id),
  cancelada_motivo text check (length(cancelada_motivo) <= 300),
  criado_por uuid references public.usuarios (id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (fixa_id, competencia),
  check (tipo <> 'custo_pedido' or pedido_id is not null),
  check (valor is not null or fixa_id is not null)
);
create index despesas_competencia_idx on public.despesas (competencia);
create index despesas_pedido_idx on public.despesas (pedido_id) where pedido_id is not null;
create trigger despesas_atualizado before update on public.despesas
  for each row execute function public.tocar_atualizado_em();

create table public.despesa_pagamentos (
  id uuid primary key default gen_random_uuid(),
  despesa_id uuid not null references public.despesas (id) on delete cascade,
  valor numeric(14, 2) not null check (valor > 0),
  pago_em date not null,
  forma public.meio_recebimento not null,
  observacao text check (length(observacao) <= 300),
  registrado_por uuid not null references public.usuarios (id),
  criado_em timestamptz not null default now(),
  cancelado_em timestamptz,
  cancelado_por uuid references public.usuarios (id),
  cancelado_motivo text check (length(cancelado_motivo) <= 300)
);
create index despesa_pagamentos_despesa_idx on public.despesa_pagamentos (despesa_id);
create index despesa_pagamentos_data_idx on public.despesa_pagamentos (pago_em);

-- ---------------------------------------------------------------- retiradas dos sócios
create table public.retiradas_socios (
  id uuid primary key default gen_random_uuid(),
  socio text not null check (length(btrim(socio)) between 1 and 60),
  valor numeric(14, 2) not null check (valor > 0),
  retirado_em date not null,
  forma public.meio_recebimento not null,
  observacao text check (length(observacao) <= 300),
  registrado_por uuid not null references public.usuarios (id),
  criado_em timestamptz not null default now(),
  cancelado_em timestamptz,
  cancelado_por uuid references public.usuarios (id),
  cancelado_motivo text check (length(cancelado_motivo) <= 300)
);
create index retiradas_socios_data_idx on public.retiradas_socios (retirado_em);

-- ---------------------------------------------------------------- auditoria
create trigger taxas_maquininha_auditoria after update on public.taxas_maquininha
  for each row execute function public.registrar_auditoria();
create trigger despesas_auditoria after insert or update or delete on public.despesas
  for each row execute function public.registrar_auditoria();
create trigger despesas_fixas_auditoria after insert or update or delete on public.despesas_fixas
  for each row execute function public.registrar_auditoria();
create trigger despesa_pagamentos_auditoria after insert or update or delete on public.despesa_pagamentos
  for each row execute function public.registrar_auditoria();
create trigger retiradas_socios_auditoria after insert or update or delete on public.retiradas_socios
  for each row execute function public.registrar_auditoria();
create trigger pedido_parcelas_auditoria after update on public.pedido_parcelas
  for each row execute function public.registrar_auditoria();

-- ---------------------------------------------------------------- privilégios (só o dono lê; ninguém grava direto)
do $$
declare t text;
begin
  foreach t in array array['taxas_maquininha', 'recebimento_taxas', 'categorias_despesa', 'despesas_fixas', 'despesas',
                           'despesa_pagamentos', 'retiradas_socios']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.eh_dono()))', t || '_ler', t);
  end loop;
end $$;
-- Taxas: o dono altera pela tela de Configurações (mesmo modelo de configuracoes).
grant update (debito_pct, credito_vista_pct, credito_parcelado) on public.taxas_maquininha to authenticated;
create policy taxas_maquininha_alterar on public.taxas_maquininha for update to authenticated
  using ((select public.eh_dono())) with check ((select public.eh_dono()));

-- ================================================================ funções
create function public.dia_bahia(p timestamptz) returns date
language sql immutable set search_path = '' as $$
  select (p at time zone 'America/Bahia')::date
$$;

-- Taxa da maquininha para o meio e o número de parcelas (nula = não cadastrada; zero para Pix, dinheiro etc.).
create function public.taxa_cartao(p_meio public.meio_recebimento, p_parcelas integer) returns numeric
language sql stable set search_path = '' as $$
  select case
    when p_meio = 'debito' then t.debito_pct
    when p_meio = 'credito' and coalesce(p_parcelas, 1) <= 1 then t.credito_vista_pct
    when p_meio = 'credito' then nullif(t.credito_parcelado ->> p_parcelas::text, '')::numeric
    else 0 end
  from public.taxas_maquininha t where t.id = 1
$$;

-- Vencimento efetivo de uma parcela.
create function public.parcela_vencimento(p_quando text, p_manual date, p_criado timestamptz, p_entregue timestamptz, p_prevista date)
returns date language sql immutable set search_path = '' as $$
  select coalesce(p_manual, case when p_quando = 'aprovacao' then public.dia_bahia(p_criado)
                                 else coalesce(public.dia_bahia(p_entregue), p_prevista) end)
$$;

-- ---------------------------------------------------------------- recebimento com taxa (substitui a da etapa 3)
-- p: {valor, meio, parcelas, recebido_em, observacao}
create or replace function public.registrar_recebimento(p_pedido uuid, p jsonb, p_ator uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.pedidos;
  v_valor numeric := (p ->> 'valor')::numeric;
  v_meio public.meio_recebimento := (p ->> 'meio')::public.meio_recebimento;
  v_parcelas integer := coalesce(nullif(p ->> 'parcelas', '')::integer, 1);
  v_data date := coalesce(nullif(p ->> 'recebido_em', '')::date, public.hoje_bahia());
  v_taxa numeric;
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
  if v_meio is null then
    raise exception 'Informe a forma de pagamento.' using errcode = '23514';
  end if;
  if v_meio <> 'credito' then v_parcelas := 1; end if;
  if v_parcelas not between 1 and 12 then
    raise exception 'Parcelas do cartão: de 1 a 12.' using errcode = '23514';
  end if;
  insert into public.pedido_recebimentos (pedido_id, valor, meio, parcelas, recebido_em, observacao, registrado_por)
  values (p_pedido, v_valor, v_meio, v_parcelas, v_data, nullif(btrim(p ->> 'observacao'), ''), p_ator)
  returning id into v_id;
  if v_meio in ('debito', 'credito') then
    v_taxa := public.taxa_cartao(v_meio, v_parcelas);
    insert into public.recebimento_taxas (recebimento_id, pedido_id, taxa_pct, taxa_valor)
    values (v_id, p_pedido, v_taxa, coalesce(round(v_valor * v_taxa / 100, 2), 0));
  end if;
  perform public.registrar_historico(p_pedido, null, null,
    'Recebido ' || public.reais_br(v_valor) || case when v_meio = 'credito' and v_parcelas > 1 then ' no crédito em ' || v_parcelas || 'x' else '' end || '.');
  perform public.recalcular_previsao(p_pedido);
  return v_id;
end $$;

-- ---------------------------------------------------------------- conta do fornecedor: custo previsto + frete + ajuste
create or replace function public.atualizar_conta_compra(p_compra uuid) returns void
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
  if v_desconhecido then v_soma := null; end if;
  select numero into v_ped from public.pedidos where id = v_c.pedido_id;
  insert into public.contas_pagar (compra_id, fornecedor_id, fornecedor_nome, descricao, custo_previsto, valor)
  values (p_compra, v_c.fornecedor_id, v_c.fornecedor_nome, 'Pedido ' || v_ped || ' · ' || v_c.fornecedor_nome, v_soma, v_soma)
  on conflict (compra_id) do update set
    custo_previsto = excluded.custo_previsto,
    valor = excluded.custo_previsto + public.contas_pagar.frete + public.contas_pagar.ajuste
  where public.contas_pagar.situacao = 'aberta' and public.contas_pagar.custo_previsto is distinct from excluded.custo_previsto;
end $$;

-- p: {frete, ajuste, ajuste_motivo, vence_em}. Só o dono; só conta aberta.
create function public.ajustar_conta_compra(p_id uuid, p jsonb, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.contas_pagar;
  v_frete numeric;
  v_ajuste numeric;
  v_ped uuid;
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode ajustar contas.' using errcode = '42501';
  end if;
  select * into v from public.contas_pagar where id = p_id for update;
  if not found then
    raise exception 'Conta não encontrada.' using errcode = 'P0002';
  end if;
  if v.situacao <> 'aberta' then
    raise exception 'Só dá para ajustar conta em aberto. Desfaça o pagamento antes.' using errcode = '55000';
  end if;
  v_frete := coalesce(nullif(p ->> 'frete', '')::numeric, v.frete);
  v_ajuste := coalesce(nullif(p ->> 'ajuste', '')::numeric, v.ajuste);
  if v_frete < 0 then
    raise exception 'O frete não pode ser negativo.' using errcode = '23514';
  end if;
  if v_ajuste <> 0 and length(btrim(coalesce(p ->> 'ajuste_motivo', v.ajuste_motivo, ''))) = 0 then
    raise exception 'Explique o motivo do ajuste (ex.: fornecedor cobrou a mais).' using errcode = '23514';
  end if;
  if v.custo_previsto is not null and v.custo_previsto + v_frete + v_ajuste < 0 then
    raise exception 'O valor final da conta não pode ficar negativo.' using errcode = '23514';
  end if;
  update public.contas_pagar set
    frete = v_frete,
    ajuste = v_ajuste,
    ajuste_motivo = case when v_ajuste = 0 then null else coalesce(nullif(btrim(p ->> 'ajuste_motivo'), ''), ajuste_motivo) end,
    vence_em = case when p ? 'vence_em' then nullif(p ->> 'vence_em', '')::date else vence_em end,
    valor = custo_previsto + v_frete + v_ajuste
  where id = p_id;
  select pedido_id into v_ped from public.compras where id = v.compra_id;
  if v_ped is not null and (v_frete <> v.frete or v_ajuste <> v.ajuste) then
    perform public.registrar_historico(v_ped, null, null, 'Conta do fornecedor ' || v.fornecedor_nome || ' ajustada (frete/valor cobrado).');
  end if;
end $$;

-- ---------------------------------------------------------------- vencimento de parcela (fiado / crediário)
create function public.definir_vencimento_parcela(p_parcela uuid, p_data date, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.pedido_parcelas;
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode mudar o vencimento.' using errcode = '42501';
  end if;
  select * into v from public.pedido_parcelas where id = p_parcela for update;
  if not found then
    raise exception 'Parcela não encontrada.' using errcode = 'P0002';
  end if;
  update public.pedido_parcelas set vence_em_manual = p_data where id = p_parcela;
  perform public.registrar_historico(v.pedido_id, null, null, case when p_data is null
    then 'Vencimento de "' || v.descricao || '" volta ao padrão.'
    else 'Vencimento de "' || v.descricao || '" mudado para ' || to_char(p_data, 'DD/MM/YYYY') || '.' end);
end $$;

-- ---------------------------------------------------------------- contas a receber (sem custo: a atendente também vê)
-- Saldo de cada parcela: o recebido cobre as parcelas em ordem.
create function public.contas_receber(p_ref date) returns table (
  parcela_id uuid, pedido_id uuid, numero text, cliente_id uuid, cliente_nome text, cliente_whatsapp text, etapa public.etapa_pedido,
  descricao text, valor numeric, saldo numeric, vence_em date, vencimento_manual boolean, atrasado boolean, dias_atraso integer)
language sql stable set search_path = '' as $$
  with base as (
    select pa.id, pa.pedido_id, pa.descricao, pa.valor, pa.vence_em_manual,
           sum(pa.valor) over (partition by pa.pedido_id order by pa.ordem) as acumulado,
           public.parcela_vencimento(pa.quando, pa.vence_em_manual, p.criado_em, p.entregue_em, p.data_prevista) as vence,
           public.pedido_pago(p.id) as pago,
           p.numero, p.cliente_id, p.cliente_nome, p.cliente_whatsapp, p.etapa
    from public.pedido_parcelas pa join public.pedidos p on p.id = pa.pedido_id
    where p.etapa <> 'cancelado'
  ), saldo as (
    select *, valor - greatest(0, least(valor, pago - (acumulado - valor))) as aberto from base
  )
  select id, pedido_id, numero, cliente_id, cliente_nome, cliente_whatsapp, etapa, descricao, valor, aberto, vence,
         vence_em_manual is not null, vence is not null and vence < p_ref,
         case when vence is not null and vence < p_ref then p_ref - vence else 0 end
  from saldo where aberto > 0
  order by vence nulls last, numero
$$;

-- ---------------------------------------------------------------- lucro dos pedidos
-- Uma linha por pedido aprovado no período (não cancelado). p_fim é inclusivo.
create function public.lucros_pedidos(p_inicio date, p_fim date) returns table (
  pedido_id uuid, numero text, dia date, cliente_id uuid, cliente_nome text, tabela_nome text, total numeric,
  custo_itens numeric, custo_incompleto boolean, frete numeric, ajuste numeric, taxas numeric, taxa_pendente boolean,
  despesas numeric, lucro numeric)
language sql stable set search_path = '' as $$
  select p.id, p.numero, public.dia_bahia(p.criado_em), p.cliente_id, p.cliente_nome, p.tabela_nome, p.total,
         coalesce(ci.custo, 0), coalesce(ci.incompleto, true),
         coalesce(cp.frete, 0), coalesce(cp.ajuste, 0), coalesce(tx.taxas, 0), coalesce(tx.pendente, false),
         coalesce(dp.valor, 0),
         p.total - coalesce(ci.custo, 0) - coalesce(cp.frete, 0) - coalesce(cp.ajuste, 0) - coalesce(tx.taxas, 0) - coalesce(dp.valor, 0)
  from public.pedidos p
  left join lateral (
    select sum(k.custo_total) as custo, bool_or(k.custo_total is null) or count(k.item_id) < (select count(*) from public.pedido_itens i where i.pedido_id = p.id) as incompleto
    from public.pedido_item_custos k where k.pedido_id = p.id) ci on true
  left join lateral (
    select sum(c.frete) as frete, sum(c.ajuste) as ajuste
    from public.contas_pagar c join public.compras co on co.id = c.compra_id
    where co.pedido_id = p.id and c.situacao <> 'cancelada') cp on true
  left join lateral (
    select sum(t.taxa_valor) as taxas, bool_or(t.taxa_pct is null) as pendente
    from public.recebimento_taxas t join public.pedido_recebimentos r on r.id = t.recebimento_id
    where t.pedido_id = p.id and r.cancelado_em is null) tx on true
  left join lateral (
    select sum(d.valor) as valor from public.despesas d
    where d.pedido_id = p.id and d.tipo = 'custo_pedido' and d.cancelada_em is null) dp on true
  where p.etapa <> 'cancelado' and public.dia_bahia(p.criado_em) between p_inicio and p_fim
$$;

-- Lucro de um pedido (tela do pedido, só o dono).
create function public.lucro_pedido(p_pedido uuid) returns jsonb
language sql stable set search_path = '' as $$
  select to_jsonb(l) from public.pedidos p
  cross join lateral public.lucros_pedidos(public.dia_bahia(p.criado_em), public.dia_bahia(p.criado_em)) l
  where p.id = p_pedido and l.pedido_id = p_pedido
$$;

-- ---------------------------------------------------------------- movimentos de caixa (entradas e saídas com data)
-- tipo: recebimento | fornecedor | despesa | retirada. valor sempre positivo; taxa só em recebimento.
create function public.movimentos_caixa(p_inicio date, p_fim date) returns table (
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

-- ---------------------------------------------------------------- contas a pagar (fornecedores + despesas)
create function public.contas_a_pagar() returns table (
  origem text, id uuid, descricao text, categoria text, fornecedor text, valor numeric, pago numeric, saldo numeric,
  vence_em date, competencia date, pedido_id uuid, frete numeric, ajuste numeric, custo_previsto numeric, ajuste_motivo text)
language sql stable set search_path = '' as $$
  select 'fornecedor', c.id, c.descricao, 'Fornecedores', c.fornecedor_nome, c.valor, 0::numeric, c.valor,
         coalesce(c.vence_em, co.prometido_para), date_trunc('month', public.dia_bahia(c.criado_em))::date, co.pedido_id,
         c.frete, c.ajuste, c.custo_previsto, c.ajuste_motivo
  from public.contas_pagar c left join public.compras co on co.id = c.compra_id
  where c.situacao = 'aberta'
  union all
  select 'despesa', d.id, d.descricao, cat.nome, f.nome, d.valor, coalesce(g.pago, 0), d.valor - coalesce(g.pago, 0),
         d.vence_em, d.competencia, d.pedido_id, null, null, null, null
  from public.despesas d join public.categorias_despesa cat on cat.id = d.categoria_id
  left join public.fornecedores f on f.id = d.fornecedor_id
  left join lateral (select sum(valor) as pago from public.despesa_pagamentos where despesa_id = d.id and cancelado_em is null) g on true
  where d.cancelada_em is null and (d.valor is null or d.valor > coalesce(g.pago, 0))
$$;

-- ---------------------------------------------------------------- despesas fixas → despesas do mês
create function public.gerar_despesas_fixas(p_competencia date) returns integer
language plpgsql set search_path = '' as $$
declare
  v_mes date := date_trunc('month', p_competencia)::date;
  v_n integer;
begin
  insert into public.despesas (descricao, categoria_id, valor, competencia, vence_em, forma_prevista, fornecedor_id, fixa_id)
  select f.descricao, f.categoria_id, f.valor, v_mes, v_mes + (f.dia_vencimento - 1), f.forma, f.fornecedor_id, f.id
  from public.despesas_fixas f
  where f.ativa and f.inicio <= v_mes
  on conflict (fixa_id, competencia) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create function public.categoria_despesa(p_id uuid, p_nova text) returns uuid
language plpgsql set search_path = '' as $$
declare v uuid;
begin
  if nullif(btrim(coalesce(p_nova, '')), '') is not null then
    select id into v from public.categorias_despesa where lower(btrim(nome)) = lower(btrim(p_nova));
    if v is null then
      insert into public.categorias_despesa (nome) values (btrim(p_nova)) returning id into v;
    end if;
    return v;
  end if;
  if p_id is null or not exists (select 1 from public.categorias_despesa where id = p_id) then
    raise exception 'Escolha ou crie uma categoria.' using errcode = '23514';
  end if;
  return p_id;
end $$;

-- p: {id?, descricao, categoria_id | nova_categoria, tipo, valor, competencia, vence_em, forma_prevista, observacao,
--     fornecedor_id, pedido_id, repete (cria despesa fixa), dia_vencimento}
create function public.salvar_despesa(p jsonb, p_ator uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_atual public.despesas;
  v_cat uuid;
  v_valor numeric := nullif(p ->> 'valor', '')::numeric;
  v_comp date := date_trunc('month', coalesce(nullif(p ->> 'competencia', '')::date, public.hoje_bahia()))::date;
  v_tipo public.tipo_despesa := coalesce(nullif(p ->> 'tipo', ''), 'operacional')::public.tipo_despesa;
  v_pedido uuid := nullif(p ->> 'pedido_id', '')::uuid;
  v_fixa uuid;
  v_pago numeric;
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode lançar despesas.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p ->> 'descricao', ''))) = 0 then
    raise exception 'Dê um nome para a despesa.' using errcode = '23514';
  end if;
  if v_valor is not null and v_valor <= 0 then
    raise exception 'O valor precisa ser maior que zero.' using errcode = '23514';
  end if;
  if v_tipo = 'custo_pedido' and v_pedido is null then
    raise exception 'Escolha o pedido desse custo.' using errcode = '23514';
  end if;
  v_cat := public.categoria_despesa(nullif(p ->> 'categoria_id', '')::uuid, p ->> 'nova_categoria');

  if v_id is null then
    if v_valor is null then
      raise exception 'Informe o valor.' using errcode = '23514';
    end if;
    if coalesce((p ->> 'repete')::boolean, false) then
      insert into public.despesas_fixas (descricao, categoria_id, valor, dia_vencimento, forma, fornecedor_id, inicio)
      values (btrim(p ->> 'descricao'), v_cat, v_valor,
              coalesce(nullif(p ->> 'dia_vencimento', '')::smallint, least(28, extract(day from coalesce(nullif(p ->> 'vence_em', '')::date, public.hoje_bahia())))::smallint),
              nullif(p ->> 'forma_prevista', '')::public.meio_recebimento, nullif(p ->> 'fornecedor_id', '')::uuid, v_comp)
      returning id into v_fixa;
    end if;
    insert into public.despesas (descricao, categoria_id, tipo, valor, competencia, vence_em, forma_prevista, observacao,
                                 fornecedor_id, pedido_id, fixa_id, criado_por)
    values (btrim(p ->> 'descricao'), v_cat, v_tipo, v_valor, v_comp, nullif(p ->> 'vence_em', '')::date,
            nullif(p ->> 'forma_prevista', '')::public.meio_recebimento, nullif(btrim(p ->> 'observacao'), ''),
            nullif(p ->> 'fornecedor_id', '')::uuid, v_pedido, v_fixa, p_ator)
    returning id into v_id;
  else
    select * into v_atual from public.despesas where id = v_id for update;
    if not found then
      raise exception 'Despesa não encontrada.' using errcode = 'P0002';
    end if;
    if v_atual.cancelada_em is not null then
      raise exception 'Despesa cancelada não pode ser alterada.' using errcode = '55000';
    end if;
    select coalesce(sum(valor), 0) into v_pago from public.despesa_pagamentos where despesa_id = v_id and cancelado_em is null;
    if v_valor is null and v_pago > 0 then
      raise exception 'Informe o valor.' using errcode = '23514';
    end if;
    if v_valor is not null and v_valor < v_pago then
      raise exception 'O valor não pode ser menor do que já foi pago (%).', public.reais_br(v_pago) using errcode = '23514';
    end if;
    update public.despesas set descricao = btrim(p ->> 'descricao'), categoria_id = v_cat, tipo = v_tipo, valor = v_valor,
      competencia = v_comp, vence_em = nullif(p ->> 'vence_em', '')::date,
      forma_prevista = nullif(p ->> 'forma_prevista', '')::public.meio_recebimento,
      observacao = nullif(btrim(p ->> 'observacao'), ''), fornecedor_id = nullif(p ->> 'fornecedor_id', '')::uuid, pedido_id = v_pedido
    where id = v_id;
  end if;
  return v_id;
end $$;

create function public.cancelar_despesa(p_id uuid, p_motivo text, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.despesas;
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode cancelar despesas.' using errcode = '42501';
  end if;
  select * into v from public.despesas where id = p_id for update;
  if not found then
    raise exception 'Despesa não encontrada.' using errcode = 'P0002';
  end if;
  if v.cancelada_em is not null then return; end if;
  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo.' using errcode = '23514';
  end if;
  if exists (select 1 from public.despesa_pagamentos where despesa_id = p_id and cancelado_em is null) then
    raise exception 'Essa despesa tem pagamento registrado. Desfaça os pagamentos antes.' using errcode = '55000';
  end if;
  update public.despesas set cancelada_em = now(), cancelada_por = p_ator, cancelada_motivo = btrim(p_motivo) where id = p_id;
end $$;

-- p: {valor, pago_em, forma, observacao}
create function public.pagar_despesa(p_id uuid, p jsonb, p_ator uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v public.despesas;
  v_valor numeric := nullif(p ->> 'valor', '')::numeric;
  v_data date := coalesce(nullif(p ->> 'pago_em', '')::date, public.hoje_bahia());
  v_pago numeric;
  v_novo uuid;
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode pagar despesas.' using errcode = '42501';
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
  insert into public.despesa_pagamentos (despesa_id, valor, pago_em, forma, observacao, registrado_por)
  values (p_id, v_valor, v_data, coalesce(nullif(p ->> 'forma', ''), 'pix')::public.meio_recebimento, nullif(btrim(p ->> 'observacao'), ''), p_ator)
  returning id into v_novo;
  return v_novo;
end $$;

create function public.cancelar_pagamento_despesa(p_id uuid, p_motivo text, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode desfazer pagamentos.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo.' using errcode = '23514';
  end if;
  update public.despesa_pagamentos set cancelado_em = now(), cancelado_por = p_ator, cancelado_motivo = btrim(p_motivo)
  where id = p_id and cancelado_em is null;
end $$;

-- p: {id?, descricao, categoria_id | nova_categoria, valor, dia_vencimento, forma, fornecedor_id, ativa}
create function public.salvar_despesa_fixa(p jsonb, p_ator uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_cat uuid;
  v_valor numeric := nullif(p ->> 'valor', '')::numeric;
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode alterar despesas fixas.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p ->> 'descricao', ''))) = 0 then
    raise exception 'Dê um nome para a despesa.' using errcode = '23514';
  end if;
  if v_valor is not null and v_valor <= 0 then
    raise exception 'O valor precisa ser maior que zero (ou deixe em branco).' using errcode = '23514';
  end if;
  v_cat := public.categoria_despesa(nullif(p ->> 'categoria_id', '')::uuid, p ->> 'nova_categoria');
  if v_id is null then
    insert into public.despesas_fixas (descricao, categoria_id, valor, dia_vencimento, forma, fornecedor_id, ativa)
    values (btrim(p ->> 'descricao'), v_cat, v_valor, coalesce(nullif(p ->> 'dia_vencimento', '')::smallint, 10),
            nullif(p ->> 'forma', '')::public.meio_recebimento, nullif(p ->> 'fornecedor_id', '')::uuid,
            coalesce((p ->> 'ativa')::boolean, true))
    returning id into v_id;
  else
    update public.despesas_fixas set descricao = btrim(p ->> 'descricao'), categoria_id = v_cat, valor = v_valor,
      dia_vencimento = coalesce(nullif(p ->> 'dia_vencimento', '')::smallint, dia_vencimento),
      forma = nullif(p ->> 'forma', '')::public.meio_recebimento, fornecedor_id = nullif(p ->> 'fornecedor_id', '')::uuid,
      ativa = coalesce((p ->> 'ativa')::boolean, ativa)
    where id = v_id;
    if not found then
      raise exception 'Despesa fixa não encontrada.' using errcode = 'P0002';
    end if;
    -- O mês atual ainda sem pagamento acompanha o novo valor.
    update public.despesas d set valor = v_valor, descricao = btrim(p ->> 'descricao'), categoria_id = v_cat
    where d.fixa_id = v_id and d.competencia = date_trunc('month', public.hoje_bahia())::date and d.cancelada_em is null
      and (v_valor is not null or d.valor is null)
      and not exists (select 1 from public.despesa_pagamentos g where g.despesa_id = d.id and g.cancelado_em is null);
  end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------- retiradas
-- p: {socio, valor, retirado_em, forma, observacao}
create function public.registrar_retirada(p jsonb, p_ator uuid) returns uuid
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
  v_valor numeric := nullif(p ->> 'valor', '')::numeric;
  v_data date := coalesce(nullif(p ->> 'retirado_em', '')::date, public.hoje_bahia());
  v_id uuid;
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode registrar retiradas.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.configuracoes where id = 1 and btrim(p ->> 'socio') = any (socios)) then
    raise exception 'Escolha um dos sócios cadastrados.' using errcode = '23514';
  end if;
  if v_valor is null or v_valor <= 0 then
    raise exception 'Informe um valor maior que zero.' using errcode = '23514';
  end if;
  if v_data > public.hoje_bahia() then
    raise exception 'A data não pode ser no futuro.' using errcode = '23514';
  end if;
  insert into public.retiradas_socios (socio, valor, retirado_em, forma, observacao, registrado_por)
  values (btrim(p ->> 'socio'), v_valor, v_data, coalesce(nullif(p ->> 'forma', ''), 'pix')::public.meio_recebimento,
          nullif(btrim(p ->> 'observacao'), ''), p_ator)
  returning id into v_id;
  return v_id;
end $$;

create function public.cancelar_retirada(p_id uuid, p_motivo text, p_ator uuid) returns void
language plpgsql set search_path = '' as $$
declare
  v_perfil public.perfil_usuario := public.assumir_ator(p_ator);
begin
  if v_perfil <> 'dono' then
    raise exception 'Somente um dono pode desfazer retiradas.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Informe o motivo.' using errcode = '23514';
  end if;
  update public.retiradas_socios set cancelado_em = now(), cancelado_por = p_ator, cancelado_motivo = btrim(p_motivo)
  where id = p_id and cancelado_em is null;
end $$;

-- ---------------------------------------------------------------- resumo de um período (painel e financeiro)
-- Lucro dos pedidos do período; despesas operacionais só entram em períodos de mês inteiro (p_com_despesas).
create function public.resumo_periodo(p_inicio date, p_fim date, p_com_despesas boolean) returns jsonb
language sql stable set search_path = '' as $$
  with l as (select * from public.lucros_pedidos(p_inicio, p_fim)),
  d as (
    select coalesce(sum(valor), 0) as valor, count(*) filter (where valor is null) as a_definir
    from public.despesas
    where p_com_despesas and tipo = 'operacional' and cancelada_em is null and competencia between date_trunc('month', p_inicio)::date and p_fim),
  m as (select * from public.movimentos_caixa(p_inicio, p_fim))
  select jsonb_build_object(
    'pedidos', (select count(*) from l),
    'vendido', (select coalesce(sum(total), 0) from l),
    'custo_itens', (select coalesce(sum(custo_itens), 0) from l),
    'frete', (select coalesce(sum(frete + ajuste), 0) from l),
    'taxas', (select coalesce(sum(taxas), 0) from l),
    'despesas_pedidos', (select coalesce(sum(despesas), 0) from l),
    'lucro_pedidos', (select coalesce(sum(lucro), 0) from l),
    'custo_incompleto', (select count(*) filter (where custo_incompleto) from l),
    'taxa_pendente', (select count(*) filter (where taxa_pendente) from l),
    'despesas_operacionais', (select valor from d),
    'despesas_a_definir', (select a_definir from d),
    'lucro', (select coalesce(sum(lucro), 0) from l) - (select valor from d),
    'recebido', (select coalesce(sum(valor), 0) from m where tipo = 'recebimento'),
    'taxas_recebidas', (select coalesce(sum(taxa), 0) from m where tipo = 'recebimento'),
    'entradas', (select coalesce(sum(valor - taxa), 0) from m where tipo = 'recebimento'),
    'saidas_fornecedores', (select coalesce(sum(valor), 0) from m where tipo = 'fornecedor'),
    'saidas_despesas', (select coalesce(sum(valor), 0) from m where tipo = 'despesa'),
    'retiradas', (select coalesce(sum(valor), 0) from m where tipo = 'retirada'),
    'saidas', (select coalesce(sum(valor), 0) from m where tipo <> 'recebimento'))
$$;

-- ---------------------------------------------------------------- painel do financeiro (um mês)
create function public.financeiro_mes(p_mes date) returns jsonb
language plpgsql stable set search_path = '' as $$
declare
  v_ini date := date_trunc('month', p_mes)::date;
  v_fim date := (date_trunc('month', p_mes) + interval '1 month - 1 day')::date;
  v_ant_ini date := (date_trunc('month', p_mes) - interval '1 month')::date;
  v_ant_fim date := (date_trunc('month', p_mes) - interval '1 day')::date;
  v_hoje date := public.hoje_bahia();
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
                   select i.produto_id, max(i.descricao) as nome, count(*) as itens, sum(i.total) as vendido,
                          sum(k.custo_total) as custo, sum(i.total) - sum(k.custo_total) as lucro,
                          bool_or(k.custo_total is null) as incompleto
                   from public.pedido_itens i join public.pedidos p on p.id = i.pedido_id
                   left join public.pedido_item_custos k on k.item_id = i.id
                   where p.etapa <> 'cancelado' and public.dia_bahia(p.criado_em) between v_ini and v_fim
                   group by i.produto_id order by lucro desc nulls last limit 10) r),
    'origem', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from (
                 select case when i.fornecedor_id is null then 'casa' else 'terceirizado' end as origem,
                        sum(i.total) as vendido, sum(i.total) - sum(k.custo_total) as lucro
                 from public.pedido_itens i join public.pedidos p on p.id = i.pedido_id
                 left join public.pedido_item_custos k on k.item_id = i.id
                 where p.etapa <> 'cancelado' and public.dia_bahia(p.criado_em) between v_ini and v_fim
                 group by 1) r),
    'tabelas', (select coalesce(jsonb_agg(to_jsonb(r) order by r.vendido desc), '[]') from (
                  select tabela_nome as nome, count(*) as pedidos, sum(total) as vendido, sum(lucro) as lucro
                  from public.lucros_pedidos(v_ini, v_fim) group by tabela_nome) r),
    'clientes', (select coalesce(jsonb_agg(to_jsonb(r) order by r.vendido desc), '[]') from (
                   select cliente_id, max(cliente_nome) as nome, count(*) as pedidos, sum(total) as vendido, sum(lucro) as lucro
                   from public.lucros_pedidos(v_ini, v_fim) group by cliente_id order by sum(total) desc limit 10) r),
    'retiradas', (select coalesce(jsonb_agg(jsonb_build_object('socio', s.socio, 'valor', coalesce(x.valor, 0)) order by s.ordem), '[]')
                  from public.configuracoes c cross join lateral unnest(c.socios) with ordinality as s(socio, ordem)
                  left join lateral (select sum(valor) as valor from public.retiradas_socios r
                                     where r.cancelado_em is null and r.socio = s.socio and r.retirado_em between v_ini and v_fim) x on true
                  where c.id = 1),
    'mei', (select jsonb_build_object('ano', extract(year from v_ini)::integer, 'limite', c.limite_mei,
                     'vendido', (select coalesce(sum(total), 0) from public.lucros_pedidos(date_trunc('year', v_ini)::date,
                                                                   (date_trunc('year', v_ini) + interval '1 year - 1 day')::date)))
            from public.configuracoes c where c.id = 1),
    'equilibrio', (select case when (v_atual ->> 'vendido')::numeric > 0 and (v_atual ->> 'lucro_pedidos')::numeric > 0
                               then round((v_atual ->> 'despesas_operacionais')::numeric
                                          / ((v_atual ->> 'lucro_pedidos')::numeric / (v_atual ->> 'vendido')::numeric), 2) end))
  into v_res;
  return v_res;
end $$;

-- ---------------------------------------------------------------- execução só pelo servidor
do $$
declare f text;
begin
  foreach f in array array[
    'public.dia_bahia(timestamptz)', 'public.taxa_cartao(public.meio_recebimento, integer)',
    'public.parcela_vencimento(text, date, timestamptz, timestamptz, date)',
    'public.registrar_recebimento(uuid, jsonb, uuid)', 'public.atualizar_conta_compra(uuid)',
    'public.ajustar_conta_compra(uuid, jsonb, uuid)', 'public.definir_vencimento_parcela(uuid, date, uuid)',
    'public.contas_receber(date)', 'public.lucros_pedidos(date, date)', 'public.lucro_pedido(uuid)',
    'public.movimentos_caixa(date, date)', 'public.contas_a_pagar()', 'public.gerar_despesas_fixas(date)',
    'public.categoria_despesa(uuid, text)', 'public.salvar_despesa(jsonb, uuid)', 'public.cancelar_despesa(uuid, text, uuid)',
    'public.pagar_despesa(uuid, jsonb, uuid)', 'public.cancelar_pagamento_despesa(uuid, text, uuid)',
    'public.salvar_despesa_fixa(jsonb, uuid)', 'public.registrar_retirada(jsonb, uuid)', 'public.cancelar_retirada(uuid, text, uuid)',
    'public.resumo_periodo(date, date, boolean)', 'public.financeiro_mes(date)']
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
