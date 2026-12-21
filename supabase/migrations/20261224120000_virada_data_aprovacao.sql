-- Dia da virada: lançar pedidos que já estavam em andamento com a data REAL em que o cliente aprovou.
--   p.aprovado_em (opcional, 'AAAA-MM-DD'): a venda conta nesse dia (pedidos.criado_em), no mês certo do MEI.
--   Só o dono informa data anterior a hoje; no máximo 1 ano para trás; nunca no futuro.
--   O número do pedido segue o ano da data de aprovação.

create or replace function public.aprovar_orcamento(p_id uuid, p jsonb, p_ator uuid) returns jsonb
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
  v_data date;
  v_quando timestamptz;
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

  -- Data real da aprovação (pedidos lançados depois, no dia da virada).
  v_data := coalesce(nullif(p ->> 'aprovado_em', '')::date, v_hoje);
  if v_data > v_hoje then
    raise exception 'A data em que o cliente aprovou não pode ser no futuro.' using errcode = '23514';
  end if;
  if v_data < v_hoje - 366 then
    raise exception 'A data em que o cliente aprovou pode voltar no máximo um ano.' using errcode = '23514';
  end if;
  if v_data < v_hoje and v_perfil <> 'dono' then
    raise exception 'Só o dono pode lançar um pedido com data de aprovação anterior a hoje.' using errcode = '42501';
  end if;
  v_quando := case when v_data = v_hoje then now() else (v_data + time '12:00') at time zone 'America/Bahia' end;

  update public.orcamentos set status = 'aprovado', decidido_em = now(), decidido_por = p_ator where id = p_id;

  insert into public.pedido_contadores as c (ano, ultimo) values (extract(year from v_data)::integer, 1)
  on conflict (ano) do update set ultimo = c.ultimo + 1
  returning ultimo into v_seq;

  insert into public.pedidos (
    ano, sequencial, orcamento_id, orcamento_numero, cliente_id, cliente_nome, cliente_whatsapp, cliente_endereco,
    tabela_preco_id, tabela_nome, forma_pagamento, subtotal, desconto, prazo_dias, prazo_texto, observacoes,
    tem_instalacao, criado_por, atualizado_por, criado_em)
  values (
    extract(year from v_data)::integer, v_seq, p_id, v_o.numero, v_o.cliente_id, v_o.cliente_nome, v_o.cliente_whatsapp,
    v_o.cliente_endereco, v_o.tabela_preco_id, v_o.tabela_nome, v_forma, v_o.subtotal, v_o.desconto, v_o.prazo_dias,
    v_o.prazo_texto, v_o.observacoes,
    exists (select 1 from public.orcamento_itens where orcamento_id = p_id and com_aplicacao), p_ator, p_ator, v_quando)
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

  perform public.registrar_historico(v_pid, null, 'aguardando_arte', 'Pedido criado a partir do orçamento ' || v_o.numero || '.'
    || case when v_data < v_hoje then ' Cliente aprovou em ' || to_char(v_data, 'DD/MM/YYYY') || ' (lançado depois).' else '' end);
  return jsonb_build_object('id', v_pid, 'numero', v_numero, 'existente', false);
end $$;


revoke all on function public.aprovar_orcamento(uuid, jsonb, uuid) from public, anon, authenticated;
grant execute on function public.aprovar_orcamento(uuid, jsonb, uuid) to service_role;
