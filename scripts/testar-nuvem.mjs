// Testa as permissões (RLS) direto no banco da nuvem, entrando com os logins de teste
// (scripts/logins-teste.json, criado por `npm run usuarios:teste`). Só faz leituras e
// tentativas de escrita que DEVEM falhar; se alguma passar, desfaz com a chave secreta.
// Uso: npm run test:nuvem
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publica = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const secreta = process.env.SUPABASE_SECRET_KEY;
const logins = JSON.parse(await readFile(new URL("./logins-teste.json", import.meta.url), "utf8"));
const opcoes = { auth: { autoRefreshToken: false, persistSession: false } };
const admin = createClient(url, secreta, opcoes);

const TABELAS = ["usuarios", "tabelas_preco", "clientes", "fornecedores", "fornecedor_custos", "materiais", "produtos",
  "produto_precos", "produto_custos", "produto_composicao", "produto_larguras", "configuracoes", "auditoria",
  "orcamentos", "orcamento_itens", "orcamento_item_adicionais", "orcamento_item_custos", "orcamento_contadores",
  "pedidos", "pedido_itens", "pedido_item_adicionais", "pedido_item_custos", "pedido_parcelas", "pedido_recebimentos",
  "pedido_arquivos", "pedido_historico", "pedido_contadores", "compras", "compra_itens", "compra_item_custos", "contas_pagar",
  "taxas_maquininha", "recebimento_taxas", "categorias_despesa", "despesas_fixas", "despesas", "despesa_pagamentos", "retiradas_socios",
  "produto_faixas", "caixa_sessoes", "caixa_movimentos", "vendas_balcao", "venda_itens", "venda_item_custos", "venda_pagamentos",
  "venda_pagamento_taxas"];
const CUSTOS = ["produto_custos", "fornecedor_custos", "materiais", "produto_composicao", "auditoria",
  "orcamento_item_custos", "orcamento_contadores",
  "pedido_item_custos", "compra_item_custos", "contas_pagar", "pedido_contadores",
  "taxas_maquininha", "recebimento_taxas", "categorias_despesa", "despesas_fixas", "despesas", "despesa_pagamentos", "retiradas_socios",
  "venda_item_custos", "venda_pagamento_taxas"];

let ok = 0, falhas = 0;
const conferir = (nome, passou, detalhe = "") => {
  if (passou) ok++; else falhas++;
  console.log(`${passou ? "  ✓" : "  ✗"} ${nome}${!passou && detalhe ? ` — ${detalhe}` : ""}`);
};
async function entrar(perfil) {
  const c = createClient(url, publica, opcoes);
  const l = logins.find((x) => x.perfil === perfil);
  const { error } = await c.auth.signInWithPassword({ email: l.email, password: l.senha });
  if (error) throw new Error(`login ${perfil}: ${error.message}`);
  return c;
}
const contar = async (c, t) => {
  const { data, error } = await c.from(t).select("*");
  return error ? { n: 0, erro: error.message } : { n: data.length, data };
};

console.log("Sem login (anônimo):");
const anonimo = createClient(url, publica, opcoes);
for (const t of TABELAS) {
  const r = await contar(anonimo, t);
  conferir(`não lê ${t}`, r.n === 0, `${r.n} linhas`);
}

console.log("Atendente:");
const at = await entrar("atendente");
for (const t of CUSTOS) {
  const r = await contar(at, t);
  conferir(`não vê ${t} (custo/lucro)`, r.n === 0, `${r.n} linhas visíveis`);
}
for (const [t, min] of [["tabelas_preco", 4], ["fornecedores", 2], ["produtos", 1], ["produto_precos", 4], ["produto_larguras", 3], ["configuracoes", 1]]) {
  const r = await contar(at, t);
  conferir(`lê ${t}`, r.n >= min, r.erro ?? `${r.n} linhas`);
}
{
  const r = await contar(at, "usuarios");
  conferir("vê só o próprio usuário", r.n === 1, `${r.n} linhas`);
  const p = await contar(at, "produtos");
  conferir("produto chega sem campo de custo", p.data?.every((x) => !Object.keys(x).some((k) => /custo|lucro|margem_lucro/.test(k))));
}
{
  const { error } = await at.from("tabelas_preco").insert({ nome: "__teste_rls__" });
  conferir("não cria tabela de preço", !!error);
  if (!error) await admin.from("tabelas_preco").delete().eq("nome", "__teste_rls__");
}
{
  const { data: prod } = await admin.from("produtos").select("id,nome").limit(1).single();
  const { data, error } = await at.from("produtos").update({ nome: "__alterado__" }).eq("id", prod.id).select();
  conferir("não altera produto", !!error || data.length === 0);
  if (!error && data.length) await admin.from("produtos").update({ nome: prod.nome }).eq("id", prod.id);
  const rpc = await at.rpc("salvar_produto", { p: { id: prod.id, nome: "x", unidade: "m2", tipo: "terceirizado" } });
  conferir("não salva produto pela função", !!rpc.error);
  const preco = await at.from("produto_precos").delete().eq("produto_id", prod.id).select();
  conferir("não apaga preços", !!preco.error || preco.data.length === 0);
  const custo = await at.from("produto_custos").insert({ produto_id: prod.id, custo: 1 });
  conferir("não grava custo", !!custo.error);
}
{
  const { data, error } = await at.from("configuracoes").update({ margem_minima_pct: 0 }).eq("id", 1).select();
  conferir("não altera configurações", !!error || data.length === 0);
  if (!error && data.length) await admin.from("configuracoes").update({ margem_minima_pct: 30 }).eq("id", 1);
}
{
  // Etapa 2: orçamento só é gravado pelo servidor (chave secreta), nunca direto pelo navegador.
  const { data: cli } = await admin.from("clientes").select("id").limit(1).single();
  const { data: tab } = await admin.from("tabelas_preco").select("id").limit(1).single();
  const ins = await at.from("orcamentos").insert({ ano: 2099, sequencial: 1, cliente_id: cli?.id, tabela_preco_id: tab?.id,
    cliente_nome: "x", tabela_nome: "x", emissao: "2099-01-01", validade_ate: "2099-01-08", prazo_texto: "x", subtotal: 1 }).select();
  conferir("não cria orçamento direto no banco", !!ins.error);
  if (!ins.error && ins.data?.length) await admin.from("orcamentos").delete().eq("ano", 2099);
  const upd = await at.from("orcamentos").update({ desconto_pendente: false }).neq("id", "00000000-0000-0000-0000-000000000000").select();
  conferir("não altera orçamento direto (ex.: liberar desconto)", !!upd.error || upd.data.length === 0);
  for (const [fn, args] of [["salvar_orcamento", { p: {}, p_ator: logins[0].id ?? null }],
    ["mudar_status_orcamento", { p_id: "00000000-0000-0000-0000-000000000000", p_acao: "liberar_desconto", p_ator: null }],
    ["assumir_ator", { p_ator: null }]]) {
    const r = await at.rpc(fn, args);
    conferir(`não executa ${fn}`, !!r.error);
  }
  const c = await contar(at, "orcamentos");
  conferir("lê orçamentos (equipe)", !c.erro, c.erro);
}

{
  // Etapa 3: pedidos, recebimentos, compras e contas só mudam pelo servidor.
  const zero = "00000000-0000-0000-0000-000000000000";
  const upd = await at.from("pedidos").update({ observacoes: "x" }).neq("id", zero).select();
  conferir("não altera pedido direto", !!upd.error || upd.data.length === 0);
  const rec = await at.from("pedido_recebimentos").insert({ pedido_id: zero, valor: 1, meio: "pix" });
  conferir("não registra recebimento direto", !!rec.error);
  const cmp = await at.from("compras").update({ status: "chegou" }).neq("id", zero).select();
  conferir("não altera pedido ao terceirizado direto", !!cmp.error || cmp.data.length === 0);
  for (const [fn, args] of [["aprovar_orcamento", { p_id: zero, p: {}, p_ator: null }],
    ["mudar_etapa_pedido", { p_id: zero, p_etapa: "entregue", p_confirmar: true, p_ator: null }],
    ["registrar_recebimento", { p_id: zero, p: {}, p_ator: null }],
    ["trocar_fornecedor_item", { p_item: zero, p: {}, p_ator: null }],
    ["marcar_conta_paga", { p_id: zero, p: {}, p_ator: null }],
    ["armazenamento_usado", {}]]) {
    const r = await at.rpc(fn, args);
    conferir(`não executa ${fn}`, !!r.error);
  }
  const lista = await at.storage.from("pedidos").list("", { limit: 5 });
  conferir("não lista arquivos das artes direto", !!lista.error || (lista.data ?? []).length === 0);
  const up = await at.storage.from("pedidos").upload(`teste-rls-${Date.now()}.pdf`, new Blob(["x"]), { contentType: "application/pdf" });
  conferir("não envia arquivo direto para a pasta das artes", !!up.error);
  if (!up.error) await admin.storage.from("pedidos").remove([up.data.path]);
  const ped = await contar(at, "pedidos");
  conferir("lê pedidos (equipe)", !ped.erro, ped.erro);
}

{
  // Etapa 4: financeiro só pelo servidor e só para o dono.
  const zero = "00000000-0000-0000-0000-000000000000";
  for (const [fn, args] of [["financeiro_mes", { p_mes: "2026-12-01" }], ["contas_receber", { p_ref: "2026-12-20" }],
    ["lucro_pedido", { p_pedido: zero }], ["salvar_despesa", { p: {}, p_ator: null }], ["registrar_retirada", { p: {}, p_ator: null }],
    ["movimentos_caixa", { p_inicio: "2026-12-01", p_fim: "2026-12-31" }], ["gerar_despesas_fixas", { p_competencia: "2026-12-01" }]]) {
    const r = await at.rpc(fn, args);
    conferir(`não executa ${fn}`, !!r.error);
  }
  const tx = await at.from("taxas_maquininha").update({ debito_pct: 0 }).eq("id", 1).select();
  conferir("não altera taxas da maquininha", !!tx.error || tx.data.length === 0);
  const dp = await at.from("despesas").insert({ descricao: "x", categoria_id: zero, valor: 1, competencia: "2026-12-01" });
  conferir("não lança despesa direto", !!dp.error);
}

{
  // Etapa 5: a atendente opera o caixa só pelo servidor e não vê custos das vendas.
  const zero = "00000000-0000-0000-0000-000000000000";
  for (const t of ["produto_faixas", "caixa_sessoes", "caixa_movimentos", "vendas_balcao", "venda_itens", "venda_pagamentos"]) {
    const r = await contar(at, t);
    conferir(`lê ${t} (equipe)`, !r.erro, r.erro);
  }
  for (const [fn, args] of [["finalizar_venda", { p: {}, p_ator: null }], ["abrir_caixa", { p_fundo: 0, p_ator: null }],
    ["fechar_caixa", { p: {}, p_ator: null }], ["movimentar_caixa", { p: {}, p_ator: null }],
    ["cancelar_venda", { p_id: zero, p_motivo: "x", p_ator: null }], ["caixa_situacao", {}], ["lucros_balcao", { p_inicio: "2026-12-01", p_fim: "2026-12-31" }]]) {
    const r = await at.rpc(fn, args);
    conferir(`não executa ${fn}`, !!r.error);
  }
  const cx = await at.from("caixa_sessoes").insert({ aberto_por: zero, fundo: 0 });
  conferir("não abre caixa direto na tabela", !!cx.error);
  const { data: xerox } = await at.from("produtos").select("id").eq("nome", "Xerox P&B").maybeSingle();
  const { data: tab } = await at.from("tabelas_preco").select("id").limit(1).single();
  const fx = await at.from("produto_faixas").insert({ produto_id: xerox?.id ?? zero, tabela_id: tab?.id ?? zero, a_partir_de: 99999, preco: 0.01 });
  conferir("não cadastra faixa de preço", !!fx.error);
}

console.log("Dono:");
const dono = await entrar("dono");
for (const [t, min] of [["produto_custos", 2], ["fornecedor_custos", 2], ["auditoria", 1], ["usuarios", 2]]) {
  const r = await contar(dono, t);
  conferir(`vê ${t}`, r.n >= min, r.erro ?? `${r.n} linhas`);
}
{
  const { data } = await dono.from("produto_custos").select("custo,padrao,fornecedores(nome)");
  const padrao = data?.find((x) => x.padrao && x.fornecedores?.nome);
  conferir("custo padrão do adesivo = R$ 30 (Gráfica Inovar)", padrao?.fornecedores?.nome === "Gráfica Inovar" && Number(padrao.custo) === 30);
  const { data: precos } = await dono.from("produto_precos").select("preco,tabelas_preco(nome),produtos!inner(nome)").eq("produtos.nome", "Adesivo vinil impresso");
  const mapa = Object.fromEntries((precos ?? []).map((p) => [p.tabelas_preco.nome, Number(p.preco)]));
  conferir("preços 55 / 80 / 100 / 110", mapa["Revenda"] === 55 && mapa["Cliente final sem aplicação"] === 80 &&
    mapa["Cliente final com aplicação"] === 100 && mapa["Cliente final com urgência"] === 110, JSON.stringify(mapa));
  const { data: conf, error } = await dono.from("configuracoes").update({ margem_minima_pct: 30 }).eq("id", 1).select();
  conferir("altera configurações", !error && conf.length === 1, error?.message);
  const c = await contar(dono, "orcamento_item_custos");
  conferir("lê custos do orçamento", !c.erro, c.erro);
  const r = await dono.rpc("salvar_orcamento", { p: {}, p_ator: null });
  conferir("nem o dono executa salvar_orcamento direto (só o servidor)", !!r.error);
  for (const t of ["pedido_item_custos", "compra_item_custos", "contas_pagar"]) {
    const x = await contar(dono, t);
    conferir(`lê ${t}`, !x.erro, x.erro);
  }
  const m = await dono.rpc("marcar_conta_paga", { p_id: "00000000-0000-0000-0000-000000000000", p: {}, p_ator: null });
  conferir("nem o dono marca conta paga direto (só o servidor)", !!m.error);
  const { data: cf } = await dono.from("configuracoes").select("msg_entregue,armazenamento_limite_mb").eq("id", 1).single();
  conferir("mensagens e limite de armazenamento nas configurações", !!cf?.msg_entregue && Number(cf?.armazenamento_limite_mb) > 0);
  const { data: fixa } = await dono.from("despesas_fixas").select("descricao, valor, dia_vencimento").eq("descricao", "DAS MEI");
  conferir("DAS MEI cadastrado como despesa fixa (valor em branco, dia 20)", fixa?.length === 1 && fixa[0].valor === null && fixa[0].dia_vencimento === 20);
  const { data: tx } = await dono.from("taxas_maquininha").select("debito_pct").eq("id", 1);
  conferir("dono lê as taxas da maquininha", tx?.length === 1);
  const { data: c2 } = await dono.from("configuracoes").select("limite_mei, socios").eq("id", 1).single();
  conferir("limite do MEI e sócios nas configurações", Number(c2?.limite_mei) > 0 && c2?.socios?.includes("Nycolas") && c2?.socios?.includes("Álvaro"));
  const { data: balcao } = await dono.from("produtos").select("nome").eq("venda_rapida", true).eq("unidade", "unidade");
  const nomesBalcao = (balcao ?? []).map((x) => x.nome);
  conferir("serviços do balcão cadastrados (xerox, impressão, plastificação, encadernação, digitalização)",
    ["Xerox P&B", "Xerox colorida", "Impressão P&B", "Impressão colorida", "Plastificação A4", "Encadernação", "Digitalização"].every((n) => nomesBalcao.includes(n)),
    nomesBalcao.join(", "));
  const { data: c3 } = await dono.from("configuracoes").select("tabela_balcao_id, tabelas_preco!configuracoes_tabela_balcao_id_fkey(nome)").eq("id", 1).single();
  conferir("tabela do balcão = Cliente final sem aplicação", c3?.tabelas_preco?.nome === "Cliente final sem aplicação", JSON.stringify(c3));
  const vc = await contar(dono, "venda_item_custos");
  conferir("dono lê custos das vendas do balcão", !vc.erro, vc.erro);
  const ab = await dono.rpc("abrir_caixa", { p_fundo: 0, p_ator: null });
  conferir("nem o dono abre o caixa direto (só o servidor)", !!ab.error);
  const r2 = await dono.rpc("financeiro_mes", { p_mes: "2026-12-01" });
  conferir("nem o dono chama o relatório direto (só o servidor)", !!r2.error);
}

console.log(`\n${ok} de ${ok + falhas} testes passaram.`);
process.exit(falhas ? 1 : 0);
