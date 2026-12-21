"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { Gaveta } from "@/components/Gaveta";
import type { FormaLaser } from "@/lib/calculo/laser";
import { formatarReais, normalizarDecimal, paraCampo } from "@/lib/dinheiro";
import {
  type Contexto,
  type ItemCalculado,
  type ItemEntrada,
  type ProdutoOrc,
  aplicacaoDisponivel,
  calcularItem,
  totalizar,
} from "@/lib/orcamento/calculo";
import { decimalParaInt, numeroBase, numeroMedida, percentual, reais, textoPercentual } from "@/lib/orcamento/numeros";
import { CONDICOES, type Condicao, ROTULO_SITUACAO, ROTULO_UNIDADE, dataBR, hojeBahia, textoPrazo } from "@/lib/orcamento/textos";
import { FORMAS_PAGAMENTO, type FormaPagamentoPedido } from "@/lib/pedidos/textos";
import { aprovarOrcamento, criarClienteRapido, mudarStatusOrcamento, prepararWhatsApp, salvarOrcamento } from "./actions";
import type { DadosEditor, ItemInicial, OrcamentoInicial } from "./tipos";

type Travado = { preco_unitario: string; adicionais: Record<string, string> };
type ItemForm = {
  chave: string;
  id: string | null;
  produto_id: string;
  largura: string;
  altura: string;
  quantidade: string;
  adicionais: Record<string, string>;
  com_aplicacao: boolean;
  so_area_peca: boolean;
  custo_id: string | null;
  aplicacao_custo_id: string | null;
  forma_laser: FormaLaser | null;
  minutos_corte: string;
  travado: Travado | null;
};

const ROTULO_FORMA: Record<FormaLaser, string> = {
  na_casa: "Na casa (nossa laser)",
  material_minutos: "Levar material + minutos",
  pronto: "Produto pronto",
};

let contador = 0;
const novaChave = () => `i${Date.now()}-${contador++}`;

function itemVazio(): ItemForm {
  return {
    chave: novaChave(),
    id: null,
    produto_id: "",
    largura: "",
    altura: "",
    quantidade: "1",
    adicionais: {},
    com_aplicacao: false,
    so_area_peca: false,
    custo_id: null,
    aplicacao_custo_id: null,
    forma_laser: null,
    minutos_corte: "",
    travado: null,
  };
}

function quantidadeAdicional(a: ItemInicial["adicionais"][number]) {
  if (a.unidade === "m2") return "";
  if (a.unidade === "milheiro") return String(Math.round(a.base * 1000));
  if (a.unidade === "unidade") return String(Math.round(a.base));
  return paraCampo(a.base, 4);
}

function deInicial(i: ItemInicial): ItemForm {
  const comuns = i.adicionais.filter((a) => !a.incluso);
  return {
    chave: novaChave(),
    id: i.id,
    produto_id: i.produto_id,
    largura: i.largura_m ? paraCampo(i.largura_m, 4) : "",
    altura: i.altura_m ? paraCampo(i.altura_m, 4) : "",
    quantidade: String(i.quantidade),
    adicionais: Object.fromEntries(comuns.map((a) => [a.produto_id, quantidadeAdicional(a)])),
    com_aplicacao: i.com_aplicacao,
    so_area_peca: Boolean(i.escolhas?.so_area_peca),
    custo_id: i.escolhas?.custo_id ?? null,
    aplicacao_custo_id: i.escolhas?.aplicacao_custo_id ?? null,
    forma_laser: i.escolhas?.forma_laser ?? null,
    minutos_corte: i.escolhas?.minutos_corte ? paraCampo(i.escolhas.minutos_corte, 2) : "",
    travado: {
      preco_unitario: Number(i.preco_unitario).toFixed(2),
      adicionais: Object.fromEntries(comuns.map((a) => [a.produto_id, Number(a.preco_unitario).toFixed(2)])),
    },
  };
}

function paraEntrada(f: ItemForm, travar: boolean): ItemEntrada | string {
  const medidaOk = (v: string) => (v.trim() === "" ? "" : normalizarDecimal(v, 4));
  const largura = medidaOk(f.largura);
  const altura = medidaOk(f.altura);
  if (largura === null || altura === null) return "Medida inválida. Use metros, por exemplo 2,40.";
  if (!/^\d{1,6}$/.test(f.quantidade.trim())) return "Quantidade deve ser um número inteiro.";
  return {
    produto_id: f.produto_id,
    largura,
    altura,
    quantidade: Number(f.quantidade.trim()),
    adicionais: Object.entries(f.adicionais).map(([produto_id, quantidade]) => ({ produto_id, quantidade: quantidade.trim().replace(",", ".") })),
    com_aplicacao: f.com_aplicacao,
    so_area_peca: f.so_area_peca,
    custo_id: f.custo_id,
    aplicacao_custo_id: f.aplicacao_custo_id,
    forma_laser: f.forma_laser,
    minutos_corte: f.minutos_corte.trim() === "" ? "" : (normalizarDecimal(f.minutos_corte, 2) ?? ""),
    travado: travar ? f.travado : null,
  };
}

function resumoItem(r: ItemCalculado) {
  const partes: string[] = [];
  if (r.largura && r.altura) partes.push(`${numeroMedida(r.largura)} × ${numeroMedida(r.altura)} m`);
  else if (r.largura) partes.push(`${numeroMedida(r.largura)} m`);
  partes.push(`${r.quantidade} ${r.quantidade > 1 ? "peças" : "peça"}`);
  partes.push(`${numeroBase(r.base, r.unidade === "milheiro" ? 3 : r.unidade === "unidade" ? 0 : 2)} ${ROTULO_UNIDADE[r.unidade]}`);
  return partes.join(" · ");
}

export function EditorOrcamento({
  dados,
  inicial,
  copia = null,
  usuarioNome,
}: {
  dados: DadosEditor;
  inicial: OrcamentoInicial | null;
  copia?: OrcamentoInicial | null;
  usuarioNome: string;
}) {
  const router = useRouter();
  // Duplicar: tudo do orçamento de origem vira um rascunho novo, com os preços de hoje.
  const base = inicial ?? copia;
  const dono = dados.perfil === "dono";
  const somenteLeitura = inicial !== null && !["rascunho", "enviado"].includes(inicial.status);
  const [pendente, iniciar] = useTransition();

  const [clientes, setClientes] = useState(dados.clientes);
  const [clienteId, setClienteId] = useState(base?.cliente_id ?? "");
  const [tabelaId, setTabelaId] = useState(base?.tabela_id ?? "");
  const [itens, setItens] = useState<ItemForm[]>(
    () => inicial?.itens.map(deInicial) ?? copia?.itens.map((i) => ({ ...deInicial(i), id: null, travado: null })) ?? [],
  );
  const [rascunho, setRascunho] = useState<ItemForm>(itemVazio);
  const [editando, setEditando] = useState<number | null>(null);
  const [validade, setValidade] = useState(String(inicial ? Math.max(1, diasDe(inicial)) : dados.config.validade_padrao_dias));
  const [prazo, setPrazo] = useState(base?.prazo_dias === null || base?.prazo_dias === undefined ? "" : String(base.prazo_dias));
  const [condicao, setCondicao] = useState<Condicao>(base?.condicao ?? "padrao");
  const [condicaoTexto, setCondicaoTexto] = useState(base?.condicao_texto ?? "");
  const [observacoes, setObservacoes] = useState(base ? (base.observacoes ?? "") : dados.config.observacoes_padrao);
  const [desconto, setDesconto] = useState(base && base.desconto > 0 ? paraCampo(base.desconto) : "");
  const [descontoMotivo, setDescontoMotivo] = useState(base?.desconto_motivo ?? "");
  const [atualizarPrecos, setAtualizarPrecos] = useState(false);
  const [sujo, setSujo] = useState(inicial === null);
  const [mensagem, setMensagem] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);
  const [clienteRapido, setClienteRapido] = useState(false);
  const [textoManual, setTextoManual] = useState<string | null>(null);
  const [aprovando, setAprovando] = useState(false);
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamentoPedido>(base?.condicao === "cartao" ? "cartao" : "metade");
  const [dataAprovacao, setDataAprovacao] = useState(() => hojeBahia());

  const mudou = () => {
    setSujo(true);
    setMensagem(null);
  };

  const tabela = dados.tabelas.find((t) => t.id === tabelaId);
  const cliente = clientes.find((c) => c.id === clienteId);
  const travar = inicial !== null && !atualizarPrecos && tabelaId === inicial.tabela_id;

  const ctx: Contexto | null = useMemo(() => {
    if (!tabela) return null;
    return {
      produtos: Object.fromEntries(dados.produtos.map((p) => [p.id, p])),
      tabela: { id: tabela.id, nome: tabela.nome, inclui_aplicacao: tabela.inclui_aplicacao },
      laser: { largura_cm: dados.config.laser_largura_max_cm, altura_cm: dados.config.laser_altura_max_cm },
      custo: dados.custo,
    };
  }, [tabela, dados]);

  const calcular = (f: ItemForm) => {
    if (!ctx || !f.produto_id) return null;
    const entrada = paraEntrada(f, travar);
    if (typeof entrada === "string") return { ok: false as const, erro: entrada };
    return calcularItem(ctx, entrada);
  };

  const calculados = itens.map(calcular);
  const validos = calculados.filter((r): r is ItemCalculado => r?.ok === true);
  const descontoNormalizado = desconto.trim() === "" ? "0" : normalizarDecimal(desconto, 2);
  const descontoCentavos = decimalParaInt(descontoNormalizado, 2) ?? 0n;
  const totais = totalizar(validos, descontoCentavos, dados.margem_minima_pct ?? "30");
  const previa = calcular(rascunho);

  const precosMudaram =
    travar &&
    itens.some((f) => {
      const p = dados.produtos.find((x) => x.id === f.produto_id);
      return f.travado && p && p.precos[tabelaId] !== undefined && p.precos[tabelaId] !== f.travado.preco_unitario;
    });

  const produtosPrincipais = dados.produtos
    .filter((p) => p.papel === "principal" && p.ativo)
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const produtoAtual = dados.produtos.find((p) => p.id === rascunho.produto_id);
  const adicionaisDisponiveis = dados.produtos.filter(
    (p) => p.papel === "adicional" && p.ativo && tabela && p.precos[tabela.id] !== undefined && (p.unidade !== "m2" || produtoAtual?.unidade === "m2"),
  );
  const aplicacao = ctx ? aplicacaoDisponivel(ctx) : undefined;
  const mostraAplicacao = Boolean(tabela?.inclui_aplicacao && produtoAtual?.unidade === "m2");

  function alterarRascunho(mudanca: Partial<ItemForm>) {
    setRascunho((r) => ({ ...r, ...mudanca }));
  }

  function escolherProduto(id: string) {
    const p = dados.produtos.find((x) => x.id === id);
    setRascunho((r) => ({
      ...itemVazio(),
      chave: r.chave,
      id: r.id,
      produto_id: id,
      quantidade: r.quantidade,
      com_aplicacao: Boolean(tabela?.inclui_aplicacao && p?.unidade === "m2"),
    }));
  }

  function escolherCliente(id: string) {
    const c = clientes.find((x) => x.id === id);
    setClienteId(id);
    mudou();
    if (!c || c.tabela_preco_id === tabelaId) return;
    const nova = dados.tabelas.find((t) => t.id === c.tabela_preco_id && t.ativa);
    if (!nova) return;
    if (!tabelaId || itens.length === 0 || confirm(`${c.nome} usa a tabela "${nova.nome}". Trocar a tabela e recalcular os preços?`)) {
      trocarTabela(nova.id, false);
    }
  }

  function trocarTabela(id: string, perguntar = true) {
    if (perguntar && itens.length > 0 && !confirm("Trocar a tabela recalcula os preços de todos os itens. Continuar?")) return;
    const nova = dados.tabelas.find((t) => t.id === id);
    setTabelaId(id);
    setRascunho((r) => ({ ...r, com_aplicacao: Boolean(nova?.inclui_aplicacao && produtoAtual?.unidade === "m2"), adicionais: {} }));
    mudou();
  }

  function confirmarItem() {
    if (!previa?.ok) {
      setMensagem({ tipo: "erro", texto: previa?.erro ?? "Escolha um produto." });
      return;
    }
    if (editando === null) setItens((l) => [...l, { ...rascunho, travado: null }]);
    else setItens((l) => l.map((x, i) => (i === editando ? rascunho : x)));
    setRascunho({ ...itemVazio(), produto_id: rascunho.produto_id, com_aplicacao: rascunho.com_aplicacao });
    setEditando(null);
    mudou();
  }

  function editarItem(i: number) {
    setRascunho(itens[i]);
    setEditando(i);
    document.getElementById("produto-medidas")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function removerItem(i: number) {
    setItens((l) => l.filter((_, j) => j !== i));
    if (editando === i) {
      setEditando(null);
      setRascunho(itemVazio());
    }
    mudou();
  }

  function salvar() {
    setMensagem(null);
    const invalido = calculados.findIndex((r) => !r?.ok);
    if (invalido >= 0) {
      setMensagem({ tipo: "erro", texto: `Item ${invalido + 1}: ${calculados[invalido] && !calculados[invalido]!.ok ? calculados[invalido]!.erro : "revise"}` });
      return;
    }
    const payload = {
      id: inicial?.id ?? null,
      versao: inicial?.versao ?? null,
      cliente_id: clienteId,
      tabela_id: tabelaId,
      itens: itens.map((f) => {
        const e = paraEntrada(f, false) as ItemEntrada;
        return {
          id: f.id,
          produto_id: f.produto_id,
          largura: f.largura.trim(),
          altura: f.altura.trim(),
          quantidade: e.quantidade,
          adicionais: e.adicionais,
          com_aplicacao: e.com_aplicacao,
          so_area_peca: e.so_area_peca,
          custo_id: e.custo_id,
          aplicacao_custo_id: e.aplicacao_custo_id,
          forma_laser: e.forma_laser,
          minutos_corte: f.minutos_corte.trim(),
        };
      }),
      validade_dias: Number(validade) || 0,
      prazo_dias: prazo.trim() === "" ? null : Number(prazo),
      condicao,
      condicao_texto: condicaoTexto,
      observacoes,
      desconto: desconto.trim(),
      desconto_motivo: descontoMotivo,
      atualizar_precos: atualizarPrecos,
    };
    iniciar(async () => {
      const r = await salvarOrcamento(JSON.stringify(payload));
      if (!r.ok) {
        setMensagem({ tipo: "erro", texto: r.erro });
        return;
      }
      setSujo(false);
      setMensagem({
        tipo: "ok",
        texto: r.pendente
          ? `Orçamento ${r.numero} salvo. O desconto precisa de liberação do dono antes do envio.`
          : `Orçamento ${r.numero} salvo.`,
      });
      if (!inicial) router.replace(`/orcamentos/${r.id}`);
      else router.refresh();
    });
  }

  function aprovar() {
    if (!inicial) return;
    iniciar(async () => {
      const r = await aprovarOrcamento(inicial.id, formaPagamento, dono ? dataAprovacao : undefined);
      if (!r.ok) {
        setAprovando(false);
        setMensagem({ tipo: "erro", texto: r.erro });
        return;
      }
      router.push(`/pedidos/${r.pedidoId}`);
    });
  }

  function acao(tipo: "recusar" | "cancelar" | "liberar_desconto") {
    const perguntas = {
      recusar: "Marcar este orçamento como recusado pelo cliente?",
      cancelar: "Cancelar este orçamento?",
      liberar_desconto: "Liberar o desconto deste orçamento?",
    };
    if (!inicial || !confirm(perguntas[tipo])) return;
    iniciar(async () => {
      const r = await mudarStatusOrcamento(inicial.id, tipo);
      if (!r.ok) setMensagem({ tipo: "erro", texto: r.erro });
      else router.refresh();
    });
  }

  function whatsapp() {
    if (!inicial) return;
    const janela = window.open("", "_blank");
    iniciar(async () => {
      const r = await prepararWhatsApp(inicial.id);
      if (!r.ok) {
        janela?.close();
        setMensagem({ tipo: "erro", texto: r.erro });
        return;
      }
      if (r.url && janela) {
        janela.location.href = r.url;
      } else {
        janela?.close();
        setTextoManual(r.texto);
      }
      router.refresh();
    });
  }

  const salvo = inicial !== null && !sujo;
  const bloqueadoPorDesconto = inicial?.desconto_pendente ?? false;
  const podeEnviar = salvo && !bloqueadoPorDesconto && !somenteLeitura && inicial?.situacao !== "vencido";
  const margem = totais.lucro === null ? null : percentual(totais.lucro, totais.total);
  const semCusto = validos.filter((r) => r.custo?.custo_total === null).length;

  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">COMERCIAL / {inicial ? "PROPOSTA" : "NOVA PROPOSTA"}</span>
          <h1>{inicial ? `Orçamento ${inicial.numero}` : "Novo orçamento"}</h1>
          <p>
            {inicial
              ? `Emitido em ${dataBR(inicial.emissao)} · válido até ${dataBR(inicial.validade_ate)}`
              : "Monte propostas com preços automáticos e medidas precisas."}
          </p>
        </div>
        <span className="ghost">
          {inicial ? ROTULO_SITUACAO[inicial.situacao] : "Rascunho"} · {inicial?.criado_por_nome ?? usuarioNome}
        </span>
      </div>

      {mensagem && <div className={`alert ${mensagem.tipo === "erro" ? "alert-erro" : "alert-ok"}`} role="status">{mensagem.texto}</div>}
      {inicial?.situacao === "vencido" && (
        <div className="alert alert-erro">Este orçamento venceu em {dataBR(inicial.validade_ate)}. Salve de novo para renovar a validade a partir de hoje.</div>
      )}
      {bloqueadoPorDesconto && (
        <div className="alert alert-erro">
          O desconto deste orçamento precisa de liberação do dono antes de gerar o PDF ou enviar ao cliente.
        </div>
      )}

      <div className="qgrid">
        <div className="qleft">
          <section className="surface qsection">
            <h2>01 · Cliente e condição comercial</h2>
            <div className="qclient">
              <label>
                Cliente
                <select value={clienteId} disabled={somenteLeitura} onChange={(e) => escolherCliente(e.target.value)}>
                  <option value="">Selecione o cliente</option>
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>
              {!somenteLeitura && (
                <button type="button" className="editclient" onClick={() => setClienteRapido(true)}>
                  + Novo cliente rápido
                </button>
              )}
            </div>
            <label>
              Tabela de preço
              <select value={tabelaId} disabled={somenteLeitura} onChange={(e) => trocarTabela(e.target.value)}>
                <option value="">Selecione a tabela</option>
                {dados.tabelas.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                    {!t.ativa ? " (inativa)" : ""}
                  </option>
                ))}
              </select>
            </label>
            {cliente && tabela && (
              <div className="formnote">
                {cliente.tabela_preco_id === tabela.id ? (
                  <>
                    Tabela vinculada: <b>{tabela.nome}</b>
                  </>
                ) : (
                  <>
                    Tabela trocada neste orçamento: <b>{tabela.nome}</b> (o cliente usa outra)
                  </>
                )}
                {tabela.inclui_aplicacao && " · aplicação inclusa no preço"}
              </div>
            )}
          </section>

          {!somenteLeitura && (
            <section className="surface qsection" id="produto-medidas">
              <h2>02 · Produto e medidas</h2>
              {!tabela ? (
                <p className="hint">Escolha o cliente e a tabela de preço para ver os produtos.</p>
              ) : (
                <>
                  <label>
                    Produto
                    <select value={rascunho.produto_id} onChange={(e) => escolherProduto(e.target.value)}>
                      <option value="">Selecione o produto</option>
                      {produtosPrincipais.map((p) => {
                        const semPreco = p.precos[tabela.id] === undefined;
                        return (
                          <option key={p.id} value={p.id} disabled={semPreco}>
                            {p.nome} · {ROTULO_UNIDADE[p.unidade]}
                            {semPreco ? " — sem preço nesta tabela" : ` · ${reais(decimalParaInt(p.precos[tabela.id], 2) ?? 0n)}`}
                          </option>
                        );
                      })}
                    </select>
                  </label>

                  {produtoAtual && dono && (
                    <FonteCusto produto={produtoAtual} dados={dados} valor={rascunho.custo_id} aoMudar={(custo_id) => alterarRascunho({ custo_id })} />
                  )}

                  {produtoAtual && (
                    <div className="qfields">
                      {(produtoAtual.unidade === "m2" || produtoAtual.unidade === "metro_linear" || produtoAtual.usa_laser) && (
                        <label>
                          {produtoAtual.unidade === "metro_linear" ? "Comprimento (m)" : "Largura (m)"}
                          <input inputMode="decimal" placeholder="0,00" value={rascunho.largura} onChange={(e) => alterarRascunho({ largura: e.target.value })} />
                        </label>
                      )}
                      {(produtoAtual.unidade === "m2" || produtoAtual.usa_laser || (produtoAtual.unidade === "metro_linear" && produtoAtual.larguras_padrao.length > 0)) && (
                        <label>
                          {produtoAtual.unidade === "metro_linear" ? "Largura da peça (m)" : "Altura (m)"}
                          <input inputMode="decimal" placeholder="0,00" value={rascunho.altura} onChange={(e) => alterarRascunho({ altura: e.target.value })} />
                        </label>
                      )}
                      <label>
                        Quantidade (peças)
                        <input inputMode="numeric" value={rascunho.quantidade} onChange={(e) => alterarRascunho({ quantidade: e.target.value })} />
                      </label>
                    </div>
                  )}

                  {produtoAtual && mostraAplicacao && (
                    <label className="check">
                      <input type="checkbox" checked={rascunho.com_aplicacao} onChange={(e) => alterarRascunho({ com_aplicacao: e.target.checked })} />
                      Com aplicação (inclusa no preço da tabela, R$ 0,00 a mais para o cliente)
                    </label>
                  )}
                  {produtoAtual && mostraAplicacao && rascunho.com_aplicacao && dono && (
                    aplicacao ? (
                      <FonteCusto
                        produto={aplicacao}
                        dados={dados}
                        rotulo="Quem aplica / custo da aplicação"
                        valor={rascunho.aplicacao_custo_id}
                        aoMudar={(aplicacao_custo_id) => alterarRascunho({ aplicacao_custo_id })}
                      />
                    ) : (
                      <p className="hint danger">Cadastre um produto com o papel “Aplicação” para o custo do instalador entrar no lucro.</p>
                    )
                  )}

                  {produtoAtual && adicionaisDisponiveis.length > 0 && (
                    <>
                      <h3>Serviços adicionais</h3>
                      <small>Preços da tabela {tabela.nome}. Selecione apenas serviços não incluídos.</small>
                      <div className="qextras">
                        {adicionaisDisponiveis.map((a) => {
                          const marcado = a.id in rascunho.adicionais;
                          return (
                            <label key={a.id}>
                              <input
                                type="checkbox"
                                checked={marcado}
                                onChange={(e) => {
                                  const proximos = { ...rascunho.adicionais };
                                  if (e.target.checked) proximos[a.id] = "";
                                  else delete proximos[a.id];
                                  alterarRascunho({ adicionais: proximos });
                                }}
                              />
                              {a.nome}
                              <b>
                                {reais(decimalParaInt(a.precos[tabela.id], 2) ?? 0n)}/{ROTULO_UNIDADE[a.unidade]}
                              </b>
                              {marcado && a.unidade !== "m2" && (
                                <input
                                  className="qextra-qtd"
                                  inputMode="decimal"
                                  aria-label={`Quantidade de ${a.nome}`}
                                  placeholder={a.unidade === "metro_linear" ? "metros" : "quantidade"}
                                  value={rascunho.adicionais[a.id]}
                                  onChange={(e) => alterarRascunho({ adicionais: { ...rascunho.adicionais, [a.id]: e.target.value } })}
                                />
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </>
                  )}

                  {produtoAtual && dono && produtoAtual.unidade === "m2" && produtoAtual.cobrar_area_consumida && previa?.ok && previa.area_consumida !== null && (
                    <label className="check">
                      <input type="checkbox" checked={rascunho.so_area_peca} onChange={(e) => alterarRascunho({ so_area_peca: e.target.checked })} />
                      Cobrar só a área do adesivo neste item (exceção liberada pelo dono)
                    </label>
                  )}

                  {produtoAtual?.usa_laser && dono && previa?.ok && previa.custo?.laser && (
                    <PainelLaser
                      item={previa}
                      minutos={rascunho.minutos_corte}
                      padraoMinutos={produtoAtual.tempo_corte_min}
                      escolhida={rascunho.forma_laser}
                      aoMudarMinutos={(minutos_corte) => alterarRascunho({ minutos_corte })}
                      aoEscolher={(forma_laser) => alterarRascunho({ forma_laser })}
                    />
                  )}

                  {produtoAtual && <LinhaPrevia previa={previa} dono={dono} />}

                  <div className="qactions">
                    {editando !== null && (
                      <button
                        type="button"
                        className="editclient"
                        onClick={() => {
                          setEditando(null);
                          setRascunho(itemVazio());
                        }}
                      >
                        Cancelar edição
                      </button>
                    )}
                    <button type="button" className="primary" disabled={!previa?.ok} onClick={confirmarItem}>
                      {editando === null ? "+ Adicionar item" : `Salvar alteração do item ${editando + 1}`}
                    </button>
                  </div>
                </>
              )}
            </section>
          )}

          <section className="surface qsection">
            <h2>03 · Itens da proposta</h2>
            {precosMudaram && !somenteLeitura && (
              <div className="formnote">
                Os preços do catálogo mudaram desde que este orçamento foi salvo. Os itens continuam com os preços salvos.{" "}
                <button
                  type="button"
                  className="linkbutton"
                  onClick={() => {
                    if (confirm("Atualizar todos os itens para os preços atuais da tabela?")) {
                      setAtualizarPrecos(true);
                      mudou();
                    }
                  }}
                >
                  Atualizar preços
                </button>
              </div>
            )}
            {itens.length === 0 && <p>Nenhum item adicionado.</p>}
            {itens.map((f, i) => {
              const r = calculados[i];
              const produto = dados.produtos.find((p) => p.id === f.produto_id);
              return (
                <div key={f.chave} className={`qitem${editando === i ? " editing" : ""}`}>
                  <div>
                    <b>
                      {i + 1}. {produto?.nome ?? inicial?.itens.find((x) => x.id === f.id)?.descricao ?? "Produto"}
                    </b>
                    {r?.ok ? (
                      <>
                        <small>{resumoItem(r)}</small>
                        {r.adicionais.length > 0 && (
                          <small>{r.adicionais.map((a) => (a.incluso ? `${a.descricao} (inclusa)` : a.descricao)).join(", ")}</small>
                        )}
                        {dono && r.custo && (
                          <small className="qcost">
                            Custo {r.custo.custo_total === null ? "não informado" : reais(r.custo.custo_total)}
                            {r.custo.fornecedor_nome ? ` · ${r.custo.fornecedor_nome}` : ""}
                            {r.custo.forma_laser ? ` · ${ROTULO_FORMA[r.custo.forma_laser]}` : ""}
                          </small>
                        )}
                      </>
                    ) : (
                      <small className="danger">{r && !r.ok ? r.erro : "Item inválido"}</small>
                    )}
                  </div>
                  <b>{r?.ok ? reais(r.total) : "—"}</b>
                  {!somenteLeitura && (
                    <div className="qitemactions">
                      <button type="button" className="editclient" onClick={() => editarItem(i)}>
                        Editar
                      </button>
                      <button type="button" className="editclient" onClick={() => removerItem(i)}>
                        Remover
                      </button>
                    </div>
                  )}
                </div>
              );
            })}

            <div className="qfields">
              <label>
                Prazo (dias úteis)
                <input inputMode="numeric" placeholder="a combinar" disabled={somenteLeitura} value={prazo} onChange={(e) => { setPrazo(e.target.value.replace(/\D/g, "")); mudou(); }} />
              </label>
              <label>
                Validade (dias)
                <input inputMode="numeric" disabled={somenteLeitura} value={validade} onChange={(e) => { setValidade(e.target.value.replace(/\D/g, "")); mudou(); }} />
              </label>
            </div>
            <small className="hint">
              Prazo no PDF: {somenteLeitura && inicial ? inicial.prazo_texto : textoPrazo(dados.config.prazo_padrao_texto, prazo === "" ? null : Number(prazo))}
            </small>
            <label>
              Condição de pagamento
              <select value={condicao} disabled={somenteLeitura} onChange={(e) => { setCondicao(e.target.value as Condicao); mudou(); }}>
                {CONDICOES.map((c) => (
                  <option key={c.valor} value={c.valor}>
                    {c.rotulo}
                  </option>
                ))}
              </select>
            </label>
            {condicao === "outra" && (
              <label>
                Descreva a condição
                <textarea rows={2} maxLength={500} disabled={somenteLeitura} value={condicaoTexto} onChange={(e) => { setCondicaoTexto(e.target.value); mudou(); }} />
              </label>
            )}
            <div className="qfields">
              <label>
                Desconto (R$)
                <input inputMode="decimal" placeholder="0,00" disabled={somenteLeitura} value={desconto} onChange={(e) => { setDesconto(e.target.value); mudou(); }} />
              </label>
              <label className="qwide">
                Motivo do desconto
                <input maxLength={300} disabled={somenteLeitura || descontoCentavos === 0n} value={descontoMotivo} onChange={(e) => { setDescontoMotivo(e.target.value); mudou(); }} />
              </label>
            </div>
            {!dono && descontoCentavos > 0n && (
              <small className="hint">Descontos que reduzem demais o valor precisam de liberação do dono.</small>
            )}
            <label>
              Observações (saem no PDF)
              <textarea rows={3} maxLength={2000} disabled={somenteLeitura} value={observacoes} onChange={(e) => { setObservacoes(e.target.value); mudou(); }} />
            </label>
          </section>
        </div>

        <section className="surface qsection qsummary">
          <h2>Resumo do orçamento</h2>
          <p>{cliente?.nome ?? inicial?.cliente_nome ?? "Selecione um cliente"}</p>
          <span className="pricepill">{tabela?.nome ?? inicial?.tabela_nome ?? "Sem tabela"}</span>
          <div className="qtotal">
            <small>Total da proposta</small>
            <strong>{reais(totais.total)}</strong>
            {totais.desconto > 0n && (
              <small>
                Subtotal {reais(totais.subtotal)} · desconto {reais(totais.desconto)}
              </small>
            )}
            <small>{itens.length} item(ns) adicionados</small>
          </div>
          {dono && (
            <div className="qprivate">
              <small>EXCLUSIVO DOS DONOS · ESTIMATIVA</small>
              <p>
                Custo direto <b>{totais.custo === null ? (validos.length ? `${reais(totais.custoConhecido)}+` : "—") : reais(totais.custo)}</b>
              </p>
              <p>
                Lucro bruto <b>{totais.lucro === null ? "—" : reais(totais.lucro)}</b>
              </p>
              <p>
                Margem{" "}
                <b style={{ color: margem === null ? undefined : totais.abaixoDoMinimo ? "#b42335" : "#24734d" }}>{textoPercentual(margem)}</b>
              </p>
              {semCusto > 0 && <span className="hint danger">Custo não informado em {semCusto} item(ns): lucro incompleto.</span>}
              {totais.abaixoDoMinimo && <span className="hint danger">Margem abaixo de {Number(dados.margem_minima_pct ?? 30)}%.</span>}
            </div>
          )}
          {!somenteLeitura && (
            <button type="button" className="primary" disabled={pendente || itens.length === 0 || !clienteId || !tabelaId || (!sujo && inicial !== null)} onClick={salvar}>
              {pendente ? "Salvando..." : sujo || !inicial ? "Salvar orçamento" : "Orçamento salvo"}
            </button>
          )}
          {inicial && (
            <>
              {salvo && !bloqueadoPorDesconto ? (
                <Link className="editclient qbutton" href={`/orcamentos/${inicial.id}/pdf`} target="_blank" prefetch={false}>
                  Gerar PDF
                </Link>
              ) : (
                <button type="button" className="editclient" disabled>
                  Gerar PDF
                </button>
              )}
              <button type="button" className="editclient" disabled={!podeEnviar || pendente} onClick={whatsapp}>
                Enviar pelo WhatsApp
              </button>
              {sujo && <small className="hint">Salve as alterações para gerar o PDF e enviar.</small>}
              {dono && bloqueadoPorDesconto && !sujo && (
                <button type="button" className="primary" disabled={pendente} onClick={() => acao("liberar_desconto")}>
                  Liberar desconto
                </button>
              )}
              {!somenteLeitura && salvo && (
                <div className="qstatus">
                  <button type="button" className="editclient" disabled={pendente || bloqueadoPorDesconto || inicial.situacao === "vencido"} onClick={() => setAprovando(true)}>
                    Cliente aprovou
                  </button>
                  <button type="button" className="editclient" disabled={pendente} onClick={() => acao("recusar")}>
                    Recusado
                  </button>
                  <button type="button" className="editclient" disabled={pendente} onClick={() => acao("cancelar")}>
                    Cancelar
                  </button>
                </div>
              )}
              {inicial.pedido && (
                <Link className="primary qbutton" href={`/pedidos/${inicial.pedido.id}`}>
                  Ver pedido {inicial.pedido.numero}
                </Link>
              )}
              <Link className="editclient qbutton" href={`/orcamentos/novo?de=${inicial.id}`}>
                Duplicar orçamento
              </Link>
            </>
          )}
          <small>PDF e mensagem não incluem custos ou margens.</small>
          <Link href="/orcamentos" className="hint">
            ← Voltar para a lista
          </Link>
        </section>
      </div>

      <Gaveta aberta={clienteRapido} aoFechar={() => setClienteRapido(false)} rotulo="Novo cliente rápido">
        <ClienteRapido
          tabelas={dados.tabelas.filter((t) => t.ativa)}
          tabelaSugerida={tabelaId}
          aoFechar={() => setClienteRapido(false)}
          aoCriar={(c) => {
            setClientes((l) => [...l, c].sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
            setClienteRapido(false);
            setClienteId(c.id);
            if (c.tabela_preco_id !== tabelaId) trocarTabela(c.tabela_preco_id, itens.length > 0);
            mudou();
          }}
        />
      </Gaveta>

      <Gaveta aberta={aprovando} aoFechar={() => setAprovando(false)} rotulo="Cliente aprovou">
        <div className="clientform">
          <div className="formtop">
            <div>
              <span className="eyebrow">ORÇAMENTO {inicial?.numero} / APROVAÇÃO</span>
              <h2>Cliente aprovou</h2>
            </div>
            <button type="button" className="editclient" aria-label="Fechar" onClick={() => setAprovando(false)}>
              ✕
            </button>
          </div>
          <div className="formnote">
            O orçamento vira pedido com os itens e preços de hoje ({reais(totais.total)}). Depois de aprovado, os itens não mudam: para alterar, cancele o pedido e
            use “Duplicar orçamento”.
          </div>
          <fieldset className="qformas">
            <legend>Como o cliente vai pagar?</legend>
            {FORMAS_PAGAMENTO.map((f) => (
              <label key={f.valor} className={formaPagamento === f.valor ? "ativa" : ""}>
                <input type="radio" name="forma" value={f.valor} checked={formaPagamento === f.valor} onChange={() => setFormaPagamento(f.valor)} />
                <span>
                  <b>{f.rotulo}</b>
                  <small>{f.detalhe}</small>
                </span>
              </label>
            ))}
          </fieldset>
          {dono && (
            <label>
              <span>Data em que o cliente aprovou</span>
              <input type="date" value={dataAprovacao} max={hojeBahia()} onChange={(e) => setDataAprovacao(e.target.value)} />
              <small className="hint">
                {dataAprovacao && dataAprovacao < hojeBahia()
                  ? `A venda vai contar em ${dataBR(dataAprovacao)}, no mês certo do MEI. Lance os pagamentos já recebidos com a data real.`
                  : "Deixe hoje. Mude só para pedidos que já estavam em andamento antes do sistema."}
              </small>
            </label>
          )}
          <div className="formactions">
            <button type="button" className="editclient" onClick={() => setAprovando(false)}>
              Voltar
            </button>
            <button type="button" className="primary" disabled={pendente} onClick={aprovar}>
              {pendente ? "Criando pedido..." : "Aprovar e criar pedido"}
            </button>
          </div>
        </div>
      </Gaveta>

      <Gaveta aberta={textoManual !== null} aoFechar={() => setTextoManual(null)} rotulo="Mensagem para o WhatsApp">
        <div className="clientform">
          <div className="formtop">
            <div>
              <span className="eyebrow">WHATSAPP</span>
              <h2>Mensagem pronta</h2>
            </div>
            <button type="button" className="editclient" aria-label="Fechar" onClick={() => setTextoManual(null)}>
              ✕
            </button>
          </div>
          <div className="formnote">O cliente não tem um WhatsApp válido cadastrado. Copie o texto, envie pela conversa e anexe o PDF.</div>
          <textarea rows={14} readOnly value={textoManual ?? ""} />
          <div className="formactions">
            <button type="button" className="primary" onClick={() => navigator.clipboard?.writeText(textoManual ?? "")}>
              Copiar texto
            </button>
          </div>
        </div>
      </Gaveta>
    </>
  );
}

function diasDe(o: OrcamentoInicial) {
  return Math.round((Date.parse(`${o.validade_ate}T00:00:00Z`) - Date.parse(`${o.emissao}T00:00:00Z`)) / 86400000);
}

function FonteCusto({
  produto,
  dados,
  valor,
  aoMudar,
  rotulo = "Fornecedor / custo",
}: {
  produto: ProdutoOrc;
  dados: DadosEditor;
  valor: string | null;
  aoMudar: (id: string | null) => void;
  rotulo?: string;
}) {
  const custos = dados.custo?.custos[produto.id] ?? [];
  if (custos.length === 0) return <p className="hint danger">Sem custo cadastrado para {produto.nome}.</p>;
  const padrao = custos.find((c) => c.padrao);
  const nome = (fornecedorId: string | null) =>
    fornecedorId ? (dados.custo?.fornecedores[fornecedorId]?.nome ?? "Fornecedor") : "Produção interna / equipe";
  return (
    <label>
      {rotulo}
      <select value={valor ?? padrao?.id ?? ""} onChange={(e) => aoMudar(e.target.value === padrao?.id ? null : e.target.value)}>
        {custos.map((c) => (
          <option key={c.id} value={c.id}>
            {nome(c.fornecedor_id)} · {c.custo === null ? "custo não informado" : `${formatarReais(c.custo, true)}/${ROTULO_UNIDADE[produto.unidade]}`}
            {c.padrao ? " (padrão)" : ""}
          </option>
        ))}
      </select>
    </label>
  );
}

function LinhaPrevia({ previa, dono }: { previa: ReturnType<typeof calcularItem> | null; dono: boolean }) {
  if (!previa) return <div className="qlive"><span>Preencha as medidas e a quantidade.</span></div>;
  if (!previa.ok) return <div className="qlive"><span>{previa.erro}</span></div>;
  const unidade = ROTULO_UNIDADE[previa.unidade];
  const casas = previa.unidade === "milheiro" ? 3 : previa.unidade === "unidade" ? 0 : 2;
  return (
    <>
      {previa.area_consumida !== null && previa.area_pecas !== null && previa.bobina !== null && (
        <div className="qbobina">
          Bobina {numeroMedida(previa.bobina)} m{previa.faixas && previa.faixas > 1 ? ` · ${previa.faixas} faixas (emenda)` : ""} · área do adesivo {numeroBase(previa.area_pecas)} m² ·
          consumida {numeroBase(previa.area_consumida)} m² · sobra {numeroBase(previa.area_consumida - previa.area_pecas)} m²
          {previa.cobrou_area_consumida
            ? ` (${reais((previa.preco_unitario * (previa.area_consumida - previa.area_pecas) * 2n + 100_000_000n) / 200_000_000n)} cobrados)`
            : previa.cobrou_area_consumida === false
              ? " · cobrando só a área do adesivo"
              : ""}
        </div>
      )}
      <div className="qlive">
        <span>
          {numeroBase(previa.base, casas)} {unidade} × {reais(previa.preco_unitario)}
          {previa.total_adicionais > 0n ? ` + adicionais ${reais(previa.total_adicionais)}` : ""}
          {dono && previa.custo ? ` · custo ${previa.custo.custo_total === null ? "não informado" : reais(previa.custo.custo_total)}` : ""}
        </span>
        <strong>{reais(previa.total)}</strong>
      </div>
    </>
  );
}

function PainelLaser({
  item,
  minutos,
  padraoMinutos,
  escolhida,
  aoMudarMinutos,
  aoEscolher,
}: {
  item: ItemCalculado;
  minutos: string;
  padraoMinutos: string | null;
  escolhida: FormaLaser | null;
  aoMudarMinutos: (v: string) => void;
  aoEscolher: (f: FormaLaser | null) => void;
}) {
  const laser = item.custo!.laser!;
  return (
    <div className="qprivate">
      <small>CORTE A LASER · SÓ DONOS</small>
      <p>
        {laser.cabe ? "Cabe na nossa laser: produção na casa." : `Não cabe na nossa laser. Terceirizado: ${laser.fornecedor_nome ?? "cadastre um fornecedor de corte a laser"}.`}
      </p>
      {!laser.cabe && (
        <>
          <label>
            Minutos de corte por peça
            <input inputMode="decimal" placeholder={padraoMinutos ? paraCampo(padraoMinutos, 2) : "do programa da laser"} value={minutos} onChange={(e) => aoMudarMinutos(e.target.value)} />
          </label>
          {laser.opcoes.map((o) => (
            <label key={o.forma} className="check">
              <input type="radio" name="forma-laser" checked={(escolhida ?? laser.sugerida) === o.forma} onChange={() => aoEscolher(o.forma === laser.sugerida ? null : o.forma)} />
              {ROTULO_FORMA[o.forma]}: {o.custoCentavos === null ? o.motivoSemCusto : reais(o.custoCentavos)}
              {laser.sugerida === o.forma && <b> · mais barato</b>}
            </label>
          ))}
        </>
      )}
    </div>
  );
}

function ClienteRapido({
  tabelas,
  tabelaSugerida,
  aoFechar,
  aoCriar,
}: {
  tabelas: { id: string; nome: string }[];
  tabelaSugerida: string;
  aoFechar: () => void;
  aoCriar: (c: { id: string; nome: string; whatsapp: string | null; tabela_preco_id: string }) => void;
}) {
  const [nome, setNome] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [tabela, setTabela] = useState(tabelaSugerida || tabelas[0]?.id || "");
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, iniciar] = useTransition();
  return (
    <form
      className="clientform"
      onSubmit={(e) => {
        e.preventDefault();
        iniciar(async () => {
          const r = await criarClienteRapido({ nome, whatsapp, tabela_preco_id: tabela });
          if (r.ok) aoCriar(r.cliente);
          else setErro(r.erro);
        });
      }}
    >
      <div className="formtop">
        <div>
          <span className="eyebrow">ORÇAMENTO / CADASTRO RÁPIDO</span>
          <h2>Novo cliente</h2>
        </div>
        <button type="button" className="editclient" aria-label="Fechar" onClick={aoFechar}>
          ✕
        </button>
      </div>
      <div className="formnote">Cadastro rápido. Os demais dados podem ser completados depois em Cadastros › Clientes.</div>
      <label>
        Nome / razão social *
        <input required maxLength={200} value={nome} onChange={(e) => setNome(e.target.value)} />
      </label>
      <label>
        WhatsApp
        <input inputMode="tel" maxLength={30} placeholder="(79) 99999-9999" value={whatsapp} onChange={(e) => setWhatsapp(e.target.value)} />
      </label>
      <label>
        Tabela de preço *
        <select required value={tabela} onChange={(e) => setTabela(e.target.value)}>
          {tabelas.map((t) => (
            <option key={t.id} value={t.id}>
              {t.nome}
            </option>
          ))}
        </select>
      </label>
      {erro && <p className="formerror">{erro}</p>}
      <div className="formactions">
        <button type="button" className="editclient" onClick={aoFechar}>
          Cancelar
        </button>
        <button type="submit" className="primary" disabled={enviando}>
          {enviando ? "Salvando..." : "Cadastrar e usar"}
        </button>
      </div>
    </form>
  );
}
