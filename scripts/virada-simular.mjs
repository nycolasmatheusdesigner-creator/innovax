// DIA DA VIRADA — simulação da limpeza dos dados de teste. SÓ LÊ: não apaga nada.
// Mostra o que supabase/virada/limpeza.sql vai apagar, o que fica e quais arquivos saem do Storage.
// Uso:  npm run virada:simular
// Arquivos de arte (só depois da confirmação do dono):
//       npm run virada:simular -- --apagar-arquivos CONFIRMO
import { createClient } from "@supabase/supabase-js";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});
if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.includes("yffqxjklmsvyngnwpcoq")) {
  console.error("Projeto inesperado no .env.local (esperado: Sistema Innovax). Nada foi feito.");
  process.exit(1);
}

const SAI = ["clientes", "orcamentos", "orcamento_itens", "orcamento_item_adicionais", "orcamento_item_custos", "orcamento_contadores",
  "pedidos", "pedido_itens", "pedido_item_adicionais", "pedido_item_custos", "pedido_parcelas", "pedido_recebimentos",
  "recebimento_taxas", "pedido_arquivos", "pedido_historico", "pedido_contadores", "compras", "compra_itens", "compra_item_custos",
  "contas_pagar", "despesas", "despesa_pagamentos", "retiradas_socios", "caixa_sessoes", "caixa_movimentos", "vendas_balcao",
  "venda_itens", "venda_item_custos", "venda_pagamentos", "venda_pagamento_taxas", "auditoria"];
const FICA = ["usuarios", "tabelas_preco", "produtos", "produto_precos", "produto_custos", "produto_faixas", "produto_larguras",
  "produto_composicao", "materiais", "fornecedores", "fornecedor_custos", "configuracoes", "taxas_maquininha",
  "categorias_despesa", "despesas_fixas"];
const TESTE = ["Dono Teste", "Atendente Teste"];

async function contar(t) {
  const { count, error } = await admin.from(t).select("*", { count: "exact", head: true });
  if (error) throw new Error(`${t}: ${error.message}`);
  return count;
}
const lista = async (t, col) => ((await admin.from(t).select(col)).data ?? []).map((l) => l[col]);

console.log("SIMULAÇÃO — nada foi apagado.\n\nVAI APAGAR (linhas):");
let total = 0;
for (const t of SAI) {
  const n = await contar(t);
  total += n;
  if (n) console.log(`  ${t.padEnd(26)} ${n}`);
}
console.log(`  ${"TOTAL".padEnd(26)} ${total}`);

const { data: orc } = await admin.from("orcamento_contadores").select("ano, ultimo");
const { data: ped } = await admin.from("pedido_contadores").select("ano, ultimo");
const { data: cx } = await admin.from("caixa_sessoes").select("numero").order("numero", { ascending: false }).limit(1);
const { data: vd } = await admin.from("vendas_balcao").select("numero").order("numero", { ascending: false }).limit(1);
console.log("\nNUMERAÇÃO QUE VOLTA PARA O 1:");
console.log(`  orçamentos: ${orc.map((c) => `${c.ano} está em ${c.ultimo}`).join(", ") || "—"}`);
console.log(`  pedidos:    ${ped.map((c) => `${c.ano} está em ${c.ultimo}`).join(", ") || "—"}`);
console.log(`  caixa nº ${cx[0]?.numero ?? "—"} e venda nº ${vd[0]?.numero ?? "—"} → o próximo será o nº 1`);

console.log("\nFICA (linhas):");
for (const t of FICA) console.log(`  ${t.padEnd(26)} ${await contar(t)}`);
console.log(`  fornecedores: ${(await lista("fornecedores", "nome")).join(" | ")}`);
console.log(`  produtos: ${(await lista("produtos", "nome")).join(" | ")}`);
console.log(`  despesas fixas: ${(await lista("despesas_fixas", "descricao")).join(" | ") || "—"}`);
const categorias = await lista("categorias_despesa", "nome");
console.log(`  categoria que sai: ${categorias.includes("Ferramentas") ? "Ferramentas" : "— (já não existe)"}`);

const { data: usuarios } = await admin.from("usuarios").select("nome, perfil, ativo");
console.log("\nLOGINS:");
for (const u of usuarios) {
  const acao = TESTE.includes(u.nome) ? (u.ativo ? "SERÁ BLOQUEADO" : "já bloqueado") : "fica";
  console.log(`  ${u.nome.padEnd(20)} ${u.perfil.padEnd(10)} ${acao}`);
}
const reais = usuarios.filter((u) => !TESTE.includes(u.nome) && u.ativo && u.perfil === "dono");
if (!reais.length) console.log("  ⚠ Nenhum dono real ativo ainda: convide os donos ANTES da limpeza.");

const caminhos = await lista("pedido_arquivos", "caminho");
console.log(`\nARQUIVOS NO STORAGE (bucket pedidos) QUE SAEM: ${caminhos.length}`);
for (const c of caminhos) console.log(`  ${c}`);

if (process.argv.includes("--apagar-arquivos")) {
  if (process.argv.at(-1) !== "CONFIRMO") {
    console.error("\nPara apagar os arquivos, rode com: --apagar-arquivos CONFIRMO");
    process.exit(1);
  }
  if (caminhos.length) {
    const { error } = await admin.storage.from("pedidos").remove(caminhos);
    if (error) throw error;
  }
  console.log(`\n${caminhos.length} arquivo(s) apagado(s) do Storage.`);
} else {
  console.log("\nPróximos passos (só com a confirmação do dono):");
  console.log("  1. npm run virada:simular -- --apagar-arquivos CONFIRMO");
  console.log("  2. bash scripts/supabase.sh db query --remote --yes -f supabase/virada/limpeza.sql");
}
