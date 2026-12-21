"use client";

import { createClient } from "@supabase/supabase-js";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { paraCampo } from "@/lib/dinheiro";
import { percentual, reais, textoPercentual } from "@/lib/orcamento/numeros";
import { centavos, dataBR } from "@/lib/orcamento/textos";
import {
  EXTENSOES_ARQUIVO,
  type EtapaPedido,
  MEIOS,
  type MeioRecebimento,
  ROTULO_ETAPA,
  ROTULO_FORMA_PAGAMENTO,
  ROTULO_MEIO,
  ROTULO_MENSAGEM,
  ROTULO_STATUS_COMPRA,
  TAMANHO_MAXIMO,
  type TipoMensagem,
  dataHoraBR,
  etapasDo,
  extensao,
  mensagemSugerida,
  pedidoAtrasado,
  proximaEtapa,
  tamanhoArquivo,
} from "@/lib/pedidos/textos";
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from "@/lib/supabase/config";
import {
  type Resposta,
  aprovarProva,
  atualizarPedido,
  cancelarPedido,
  cancelarRecebimento,
  confirmarUpload,
  linkArquivo,
  mensagemCliente,
  mudarEtapa,
  prepararUpload,
  registrarRecebimento,
  removerArquivo,
  trocarFornecedor,
} from "./actions";
import { definirVencimento } from "../financeiro/actions";
import type { Arquivo, PedidoDetalhe } from "./dados";

type Aviso = { tipo: "erro" | "ok"; texto: string } | null;

// Só para enviar ao link assinado do Storage (chave pública, sem sessão).
const storage = () => createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }).storage;

export function DetalhePedido({ pedido: p, dono, hoje }: { pedido: PedidoDetalhe; dono: boolean; hoje: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [aviso, setAviso] = useState<Aviso>(null);
  const cancelado = p.etapa === "cancelado";
  const fechado = cancelado || p.etapa === "entregue";

  const totalC = centavos(p.total);
  const pagoC = centavos(p.pago);
  const faltaC = totalC - pagoC;

  /** Roda uma ação do servidor; avisos que pedem confirmação são perguntados e repetidos. */
  function executar(acao: (confirmar: boolean) => Promise<Resposta>, sucesso?: string, depois?: () => void) {
    setAviso(null);
    iniciar(async () => {
      let r = await acao(false);
      if (!r.ok && r.confirmar) {
        if (!confirm(r.erro)) return;
        r = await acao(true);
      }
      if (!r.ok) {
        setAviso({ tipo: "erro", texto: r.erro });
        return;
      }
      if (sucesso) setAviso({ tipo: "ok", texto: sucesso });
      depois?.();
      router.refresh();
    });
  }

  // ------------------------------------------------------------ etapas
  const lista = etapasDo(p.tem_instalacao);
  const indiceAtual = lista.indexOf(p.etapa);
  const proxima = proximaEtapa(p.etapa, p.tem_instalacao);
  const [etapaEscolhida, setEtapaEscolhida] = useState<EtapaPedido | "">("");

  // ------------------------------------------------------------ custos (dono)
  const custos = p.custos ? Object.values(p.custos) : [];
  const custoTotal = dono && custos.length === p.itens.length && custos.every((c) => c.custo_total !== null)
    ? custos.reduce((s, c) => s + centavos(c.custo_total!), 0n)
    : null;
  // Lucro completo (frete, ajuste do fornecedor, taxa da maquininha e custos extras) vem do banco.
  const l = p.lucro;
  const lucro = l && !l.custo_incompleto ? centavos(l.lucro) : custoTotal === null ? null : totalC - custoTotal;
  const margem = lucro === null ? null : percentual(lucro, totalC);

  // ------------------------------------------------------------ parcelas pagas (em ordem)
  // Parcela paga = o recebido cobre ela e todas as anteriores.
  const parcelas = p.parcelas.map((x, i) => ({
    ...x,
    paga: pagoC >= p.parcelas.slice(0, i + 1).reduce((s, y) => s + centavos(y.valor), 0n),
  }));
  const proximaParcela = parcelas.find((x) => !x.paga);

  // ------------------------------------------------------------ formulários
  const [receb, setReceb] = useState({
    valor: proximaParcela ? paraCampo(Math.min(Number(proximaParcela.valor), Number(faltaC) / 100)) : "",
    meio: "pix" as MeioRecebimento,
    parcelas: 1,
    recebido_em: hoje,
    observacao: "",
  });
  const [dataPrevista, setDataPrevista] = useState(p.data_prevista ?? "");
  const [instalacaoEm, setInstalacaoEm] = useState(p.instalacao_em ? paraLocal(p.instalacao_em) : "");
  const [observacoes, setObservacoes] = useState(p.observacoes ?? "");
  const [nota, setNota] = useState(p.nota_numero ?? "");
  const [tipoMsg, setTipoMsg] = useState<TipoMensagem>(mensagemSugerida(p.etapa, p.tem_instalacao) ?? (p.tem_instalacao ? "pronto_instalacao" : "pronto_retirada"));
  const [textoManual, setTextoManual] = useState<string | null>(null);
  const [trocas, setTrocas] = useState<Record<string, string>>({});

  function avisarCliente() {
    setAviso(null);
    const janela = window.open("", "_blank");
    iniciar(async () => {
      const r = await mensagemCliente(p.id, tipoMsg);
      if (!r.ok) {
        janela?.close();
        setAviso({ tipo: "erro", texto: r.erro });
        return;
      }
      if (r.url && janela) janela.location.href = r.url;
      else {
        janela?.close();
        setTextoManual(r.texto);
      }
    });
  }

  function cancelar() {
    const motivo = prompt(
      p.pago > 0
        ? `Este pedido tem ${reais(pagoC)} recebidos. O valor fica registrado para devolução. Motivo do cancelamento:`
        : "Motivo do cancelamento:",
    );
    if (!motivo?.trim()) return;
    executar(() => cancelarPedido(p.id, motivo), "Pedido cancelado.");
  }

  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">PEDIDOS / ORDEM DE SERVIÇO</span>
          <h1>Pedido {p.numero}</h1>
          <p>
            Do orçamento <Link href={`/orcamentos/${p.orcamento_id}`}>{p.orcamento_numero}</Link> · criado em {dataHoraBR(p.criado_em)}
            {p.criado_por_nome ? ` por ${p.criado_por_nome}` : ""}
          </p>
        </div>
        <span className={`etapapill ${p.etapa}`}>{ROTULO_ETAPA[p.etapa]}</span>
      </div>

      {aviso && <div className={`alert ${aviso.tipo === "erro" ? "alert-erro" : "alert-ok"}`} role="status">{aviso.texto}</div>}
      {cancelado && (
        <div className="alert alert-erro">
          Pedido cancelado em {dataHoraBR(p.cancelado_em!)}: {p.cancelado_motivo}
          {p.pago > 0 && ` · ${reais(pagoC)} recebidos a devolver.`}
        </div>
      )}
      {!fechado && !p.entrada_paga && (
        <div className="alert">Entrada ainda não paga. O sistema avisa antes de mandar para a produção.</div>
      )}

      {!cancelado && (
        <section className="surface pstepper-wrap">
          <ol className="pstepper">
            {lista.map((e, i) => (
              <li key={e} className={i < indiceAtual ? "feito" : i === indiceAtual ? "atual" : ""}>
                <span>{String(i + 1).padStart(2, "0")}</span>
                {ROTULO_ETAPA[e]}
              </li>
            ))}
          </ol>
          <div className="pacoes" style={{ padding: "0 14px 14px" }}>
            {proxima && (
              <button type="button" className="primary" disabled={pendente} onClick={() => executar((c) => mudarEtapa(p.id, proxima, c), `Etapa: ${ROTULO_ETAPA[proxima]}.`)}>
                Avançar para “{ROTULO_ETAPA[proxima]}”
              </button>
            )}
            <select aria-label="Mudar para outra etapa" value={etapaEscolhida} onChange={(e) => setEtapaEscolhida(e.target.value as EtapaPedido)}>
              <option value="">Outra etapa…</option>
              {lista
                .filter((e) => e !== p.etapa)
                .map((e) => (
                  <option key={e} value={e}>
                    {ROTULO_ETAPA[e]}
                  </option>
                ))}
            </select>
            <button
              type="button"
              className="editclient"
              disabled={pendente || !etapaEscolhida}
              onClick={() => etapaEscolhida && executar((c) => mudarEtapa(p.id, etapaEscolhida, c), `Etapa: ${ROTULO_ETAPA[etapaEscolhida]}.`, () => setEtapaEscolhida(""))}
            >
              Mudar
            </button>
          </div>
        </section>
      )}

      <div className="qgrid">
        <div className="qleft">
          <section className="surface qsection">
            <h2>01 · Itens do pedido</h2>
            <p className="hint">
              Cliente: <b>{p.cliente_nome}</b> · {p.tabela_nome}
              {p.cliente_endereco ? ` · ${p.cliente_endereco}` : ""}
            </p>
            {p.itens.map((i) => {
              const c = p.custos?.[i.id];
              const opcoes = p.opcoesFornecedor?.[i.id] ?? [];
              return (
                <div key={i.id} className="qitem">
                  <div>
                    <strong>
                      {i.ordem}. {i.descricao}
                    </strong>
                    <small>{i.medidas_texto}</small>
                    {i.adicionais.length > 0 && (
                      <small>+ {i.adicionais.map((a) => (a.incluso ? `${a.descricao} (inclusa)` : a.descricao)).join(", ")}</small>
                    )}
                    <small>{i.fornecedor_nome ? `Fornecedor: ${i.fornecedor_nome}` : "Produção interna"}</small>
                    {dono && c && (
                      <small className="qcost">
                        Custo {c.custo_total === null ? "não informado" : reais(centavos(c.custo_total))}
                        {c.custo_total_original !== null && c.custo_total_original !== c.custo_total && ` (era ${reais(centavos(c.custo_total_original))})`}
                      </small>
                    )}
                    {dono && !fechado && opcoes.length > 1 && (
                      <div className="pfornecedor">
                        <select
                          aria-label={`Trocar fornecedor de ${i.descricao}`}
                          value={trocas[i.id] ?? c?.produto_custo_id ?? ""}
                          onChange={(e) => setTrocas((t) => ({ ...t, [i.id]: e.target.value }))}
                        >
                          {!c?.produto_custo_id && <option value="">Escolha o fornecedor</option>}
                          {opcoes.map((o) => (
                            <option key={o.id} value={o.id}>
                              {o.rotulo}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="editclient"
                          disabled={pendente || !trocas[i.id] || trocas[i.id] === c?.produto_custo_id}
                          onClick={() =>
                            confirm("Trocar o fornecedor deste item? O custo e o lucro serão recalculados e o pedido ao fornecedor antigo será cancelado.") &&
                            executar(() => trocarFornecedor(i.id, trocas[i.id]), "Fornecedor trocado. Custo e lucro recalculados.")
                          }
                        >
                          Trocar fornecedor
                        </button>
                      </div>
                    )}
                  </div>
                  <strong>{reais(centavos(i.total))}</strong>
                </div>
              );
            })}
          </section>

          <Arquivos pedido={p} tipo="arte" fechado={cancelado} dono={dono} pendente={pendente} executar={executar} setAviso={setAviso} />

          <section className="surface qsection">
            <h2>03 · Pedidos ao fornecedor</h2>
            {p.compras.length === 0 && <p className="hint">Nenhum item terceirizado neste pedido.</p>}
            {p.compras.map((c) => {
              const conta = p.contas?.find((x) => x.compra_id === c.id);
              return (
                <div key={c.id} className="plinha">
                  <div>
                    <strong>{c.fornecedor_nome}</strong>
                    <small>{[...new Set(c.itens.map((x) => x.descricao))].join(", ") || "Sem itens"}</small>
                    <small>
                      {c.prometido_para ? `Prometido para ${dataBR(c.prometido_para)}` : c.status === "a_enviar" ? "Ainda não enviado" : ""}
                      {c.problema && c.status === "problema" ? ` · ${c.problema}` : ""}
                    </small>
                    {dono && conta && (
                      <small className="qcost">
                        Conta: {conta.valor === null ? "custo não informado" : reais(centavos(conta.valor))} · {conta.situacao}
                      </small>
                    )}
                  </div>
                  <div className="acoes">
                    <span className={`etapapill ${c.status}`}>{ROTULO_STATUS_COMPRA[c.status]}</span>
                    <Link className="editclient" href={`/terceirizados?compra=${c.id}`}>
                      Abrir
                    </Link>
                  </div>
                </div>
              );
            })}
          </section>

          <section className="surface qsection">
            <h2>04 · Histórico</h2>
            <div className="phist">
              {p.historico.map((h) => (
                <div key={h.id}>
                  {h.descricao}
                  <small>
                    {dataHoraBR(h.criado_em)}
                    {h.ator_nome ? ` · ${h.ator_nome}` : ""}
                  </small>
                </div>
              ))}
            </div>
          </section>
        </div>

        <section className="surface qsection qsummary">
          <h2>Resumo do pedido</h2>
          <div className="qtotal">
            <small>Total do pedido</small>
            <strong>{reais(totalC)}</strong>
            {centavos(p.desconto) > 0n && (
              <small>
                Subtotal {reais(centavos(p.subtotal))} · desconto {reais(centavos(p.desconto))}
              </small>
            )}
            <small>
              Recebido {reais(pagoC)} · falta {reais(faltaC > 0n ? faltaC : 0n)}
            </small>
          </div>

          {dono && (
            <div className="qprivate">
              <small>EXCLUSIVO DOS DONOS</small>
              <p>
                Custo direto <b>{custoTotal === null ? "incompleto" : reais(custoTotal)}</b>
              </p>
              {l && centavos(l.frete) + centavos(l.ajuste) !== 0n && (
                <p>
                  Frete e ajuste do fornecedor <b>{reais(centavos(l.frete) + centavos(l.ajuste))}</b>
                </p>
              )}
              {l && (centavos(l.taxas) > 0n || l.taxa_pendente) && (
                <p>
                  Taxa da maquininha <b>{l.taxa_pendente ? `${reais(centavos(l.taxas))} + taxa não cadastrada` : reais(centavos(l.taxas))}</b>
                </p>
              )}
              {l && centavos(l.despesas) > 0n && (
                <p>
                  Custos extras do pedido <b>{reais(centavos(l.despesas))}</b>
                </p>
              )}
              <p>
                Lucro bruto <b>{lucro === null ? "—" : reais(lucro)}</b>
              </p>
              <p>
                Margem{" "}
                <b style={{ color: margem === null ? undefined : margem < (p.margem_minima_pct ?? 30) ? "#b42335" : "#24734d" }}>
                  {textoPercentual(margem)}
                </b>
              </p>
            </div>
          )}

          <div className="pbloco">
            <h3>Pagamento · {ROTULO_FORMA_PAGAMENTO[p.forma_pagamento]}</h3>
            <div className="pvalores">
              {parcelas.map((x) => (
                <div key={x.id}>
                  <p className={`pparcela ${x.paga ? "paga" : ""}`}>
                    <span>{x.descricao}</span>
                    <b>
                      {reais(centavos(x.valor))} {x.paga ? "✓" : ""}
                    </b>
                  </p>
                  {!x.paga && !cancelado && (
                    <small className={`hint ${x.vence_em && x.vence_em < hoje ? "danger" : ""}`}>
                      {dono ? (
                        <>
                          Vence em{" "}
                          <input
                            type="date"
                            aria-label={`Vencimento de ${x.descricao}`}
                            defaultValue={x.vence_em ?? ""}
                            disabled={pendente}
                            onBlur={(e) => e.target.value !== (x.vence_em ?? "") && executar(() => definirVencimento(x.id, e.target.value), "Vencimento atualizado.")}
                            style={{ width: "auto", padding: 4, display: "inline-block" }}
                          />
                          {x.vence_em_manual ? " (combinado)" : ""}
                        </>
                      ) : x.vence_em ? (
                        `Vence em ${dataBR(x.vence_em)}${x.vence_em < hoje ? " · atrasada" : ""}`
                      ) : (
                        "Vence na entrega (data ainda não definida)"
                      )}
                    </small>
                  )}
                </div>
              ))}
            </div>
            {p.recebimentos.length > 0 && (
              <div className="pvalores">
                {p.recebimentos.map((r) => (
                  <p key={r.id} className={`precebido ${r.cancelado_em ? "cancelado" : ""}`} title={r.cancelado_motivo ?? undefined}>
                    <span>
                      {dataBR(r.recebido_em)} · {ROTULO_MEIO[r.meio]}
                      {r.meio === "credito" && r.parcelas > 1 ? ` ${r.parcelas}x` : ""}
                      {r.registrado_por_nome ? ` · ${r.registrado_por_nome}` : ""}
                    </span>
                    <span>
                      {reais(centavos(r.valor))}
                      {dono && !r.cancelado_em && (
                        <button
                          type="button"
                          className="linkbutton"
                          style={{ marginLeft: 6 }}
                          onClick={() => {
                            const m = prompt("Motivo para cancelar este recebimento:");
                            if (m?.trim()) executar(() => cancelarRecebimento(p.id, r.id, m), "Recebimento cancelado.");
                          }}
                        >
                          cancelar
                        </button>
                      )}
                    </span>
                  </p>
                ))}
              </div>
            )}
            {!cancelado && faltaC > 0n && (
              <>
                <div className="qfields">
                  <label>
                    Valor recebido
                    <input inputMode="decimal" value={receb.valor} onChange={(e) => setReceb({ ...receb, valor: e.target.value })} />
                  </label>
                  <label>
                    Forma
                    <select value={receb.meio} onChange={(e) => setReceb({ ...receb, meio: e.target.value as MeioRecebimento })}>
                      {MEIOS.map((m) => (
                        <option key={m.valor} value={m.valor}>
                          {m.rotulo}
                        </option>
                      ))}
                    </select>
                  </label>
                  {receb.meio === "credito" && (
                    <label>
                      Parcelas
                      <select value={receb.parcelas} onChange={(e) => setReceb({ ...receb, parcelas: Number(e.target.value) })}>
                        {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n === 1 ? "À vista" : `${n}x`}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <label>
                    Data
                    <input type="date" max={hoje} value={receb.recebido_em} onChange={(e) => setReceb({ ...receb, recebido_em: e.target.value })} />
                  </label>
                </div>
                <button
                  type="button"
                  className="primary"
                  disabled={pendente || !receb.valor}
                  onClick={() => executar(() => registrarRecebimento(p.id, receb), "Recebimento registrado.", () => setReceb((r) => ({ ...r, valor: "", observacao: "" })))}
                >
                  Registrar recebimento
                </button>
                <small className="hint">Só registre quando o dinheiro entrar. Enviar PDF ou mensagem não conta como pagamento.</small>
              </>
            )}
          </div>

          <div className="pbloco">
            <h3>Prazo</h3>
            <small>{p.prazo_texto}</small>
            <div className="qfields">
              <label>
                Entrega prevista
                <input type="date" disabled={fechado} value={dataPrevista} onChange={(e) => setDataPrevista(e.target.value)} />
              </label>
            </div>
            <small className={pedidoAtrasado(p.etapa, p.data_prevista, hoje) ? "hint danger" : "hint"}>
              {p.data_prevista
                ? `${pedidoAtrasado(p.etapa, p.data_prevista, hoje) ? "Atrasado · " : ""}${p.data_prevista_manual ? "Ajustada à mão." : "Calculada pelos dias úteis."}`
                : "Calculada quando a arte for aprovada e a entrada for paga."}
            </small>
            {!fechado && dataPrevista !== (p.data_prevista ?? "") && (
              <button type="button" className="editclient" disabled={pendente} onClick={() => executar(() => atualizarPedido(p.id, { data_prevista: dataPrevista }), "Data prevista salva.")}>
                Salvar data
              </button>
            )}
            {!cancelado && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={p.tem_instalacao}
                  disabled={pendente || fechado}
                  onChange={(e) => executar(() => atualizarPedido(p.id, { tem_instalacao: e.target.checked }))}
                />
                Este pedido tem instalação
              </label>
            )}
            {p.tem_instalacao && !cancelado && (
              <>
                <div className="qfields">
                  <label>
                    Instalação marcada para
                    <input type="datetime-local" disabled={fechado} value={instalacaoEm} onChange={(e) => setInstalacaoEm(e.target.value)} />
                  </label>
                </div>
                {!fechado && instalacaoEm !== (p.instalacao_em ? paraLocal(p.instalacao_em) : "") && (
                  <button type="button" className="editclient" disabled={pendente} onClick={() => executar(() => atualizarPedido(p.id, { instalacao_em: instalacaoEm }), "Instalação salva.")}>
                    Salvar instalação
                  </button>
                )}
              </>
            )}
          </div>

          {!cancelado && (
            <div className="pbloco">
              <h3>Avisar o cliente</h3>
              <select aria-label="Mensagem" value={tipoMsg} onChange={(e) => setTipoMsg(e.target.value as TipoMensagem)}>
                {(Object.keys(ROTULO_MENSAGEM) as TipoMensagem[])
                  .filter((t) => p.tem_instalacao || (t !== "instalacao" && t !== "pronto_instalacao"))
                  .map((t) => (
                    <option key={t} value={t}>
                      {ROTULO_MENSAGEM[t]}
                    </option>
                  ))}
              </select>
              <button type="button" className="editclient" disabled={pendente} onClick={avisarCliente}>
                Abrir WhatsApp com a mensagem
              </button>
            </div>
          )}

          <div className="pbloco">
            <h3>Observações</h3>
            <textarea rows={3} maxLength={2000} disabled={cancelado} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
            {observacoes !== (p.observacoes ?? "") && (
              <button type="button" className="editclient" disabled={pendente} onClick={() => executar(() => atualizarPedido(p.id, { observacoes }), "Observações salvas.")}>
                Salvar observações
              </button>
            )}
          </div>

          <div className="pbloco">
            <h3>Nota fiscal (MEI)</h3>
            <div className="qfields">
              <label>
                Número da nota
                <input maxLength={60} disabled={cancelado} value={nota} onChange={(e) => setNota(e.target.value)} />
              </label>
            </div>
            {nota !== (p.nota_numero ?? "") && (
              <button type="button" className="editclient" disabled={pendente} onClick={() => executar(() => atualizarPedido(p.id, { nota_numero: nota }), "Número da nota salvo.")}>
                Salvar número
              </button>
            )}
            <Arquivos pedido={p} tipo="nota" fechado={cancelado} dono={dono} pendente={pendente} executar={executar} setAviso={setAviso} compacto />
          </div>

          <div className="pbloco">
            <Link className="editclient qbutton" href={`/orcamentos/novo?de=${p.orcamento_id}`}>
              Duplicar orçamento
            </Link>
            {!fechado && (
              <button type="button" className="editclient" disabled={pendente} onClick={cancelar}>
                Cancelar pedido
              </button>
            )}
            <Link href="/pedidos" className="hint">
              ← Voltar para a lista
            </Link>
          </div>
        </section>
      </div>

      {textoManual !== null && (
        <dialog open className="clientdialog" aria-label="Mensagem para o WhatsApp">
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
            <div className="formnote">O cliente não tem um WhatsApp válido cadastrado. Copie o texto e envie pela conversa.</div>
            <textarea rows={10} readOnly value={textoManual} />
            <div className="formactions">
              <button type="button" className="primary" onClick={() => navigator.clipboard?.writeText(textoManual)}>
                Copiar texto
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}

/** "2026-12-20T13:00:00+00:00" → "2026-12-20T10:00" (horário da Bahia, UTC−3). */
function paraLocal(iso: string) {
  const d = new Date(new Date(iso).getTime() - 3 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
}

function Arquivos({
  pedido: p,
  tipo,
  fechado,
  dono,
  pendente,
  executar,
  setAviso,
  compacto = false,
}: {
  pedido: PedidoDetalhe;
  tipo: "arte" | "nota";
  fechado: boolean;
  dono: boolean;
  pendente: boolean;
  executar: (acao: (confirmar: boolean) => Promise<Resposta>, sucesso?: string) => void;
  setAviso: (a: Aviso) => void;
  compacto?: boolean;
}) {
  const router = useRouter();
  const entrada = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState<string | null>(null);
  const arquivos = p.arquivos.filter((a) => a.tipo === tipo);

  async function enviar(lista: FileList | null) {
    if (!lista?.length) return;
    setAviso(null);
    for (const arquivo of Array.from(lista)) {
      if (!EXTENSOES_ARQUIVO.includes(extensao(arquivo.name))) {
        setAviso({ tipo: "erro", texto: `${arquivo.name}: tipo não aceito. Use ${EXTENSOES_ARQUIVO.join(", ")}.` });
        continue;
      }
      if (arquivo.size > TAMANHO_MAXIMO) {
        setAviso({ tipo: "erro", texto: `${arquivo.name}: passa de 50 MB.` });
        continue;
      }
      setEnviando(arquivo.name);
      const prep = await prepararUpload(p.id, arquivo.name, arquivo.size);
      if (!prep.ok) {
        setAviso({ tipo: "erro", texto: prep.erro });
        continue;
      }
      const { error } = await storage().from("pedidos").uploadToSignedUrl(prep.caminho, prep.token, arquivo, { contentType: arquivo.type || undefined });
      if (error) {
        setAviso({ tipo: "erro", texto: `${arquivo.name}: o envio falhou. Tente de novo.` });
        continue;
      }
      const r = await confirmarUpload(p.id, prep.caminho, arquivo.name, tipo);
      if (!r.ok) setAviso({ tipo: "erro", texto: r.erro });
    }
    setEnviando(null);
    if (entrada.current) entrada.current.value = "";
    router.refresh();
  }

  async function abrir(a: Arquivo, modo: "ver" | "baixar") {
    const janela = window.open("", "_blank");
    const r = await linkArquivo(a.id, modo);
    if (!r.ok) {
      janela?.close();
      setAviso({ tipo: "erro", texto: r.erro });
      return;
    }
    if (janela) janela.location.href = r.url;
  }

  const corpo = (
    <>
      {!fechado && (
        <div className="pupload">
          <input
            ref={entrada}
            type="file"
            multiple={tipo === "arte"}
            aria-label={tipo === "arte" ? "Enviar arte" : "Enviar PDF da nota"}
            accept={EXTENSOES_ARQUIVO.map((e) => `.${e}`).join(",")}
            disabled={enviando !== null}
            onChange={(e) => enviar(e.target.files)}
          />
          <small>{enviando ? `Enviando ${enviando}…` : "Até 50 MB por arquivo (PDF, JPG, PNG, AI, CDR, PSD, ZIP…)."}</small>
        </div>
      )}
      {arquivos.length === 0 && <p className="hint">{tipo === "arte" ? "Nenhuma arte enviada ainda." : "Nenhum PDF de nota anexado."}</p>}
      {arquivos.map((a) => (
        <div key={a.id} className="plinha">
          <div>
            <strong style={{ wordBreak: "break-all" }}>{a.nome}</strong>
            <small>
              {tamanhoArquivo(a.tamanho)} · {dataHoraBR(a.criado_em)}
              {a.enviado_por_nome ? ` · ${a.enviado_por_nome}` : ""}
            </small>
            {a.prova_aprovada && <span className="pprova">✓ Prova aprovada pelo cliente{a.aprovada_em ? ` em ${dataHoraBR(a.aprovada_em)}` : ""}</span>}
          </div>
          <div className="acoes">
            <button type="button" className="editclient" onClick={() => abrir(a, "ver")}>
              Ver
            </button>
            <button type="button" className="editclient" onClick={() => abrir(a, "baixar")}>
              Baixar
            </button>
            {tipo === "arte" && !a.prova_aprovada && !fechado && (
              <button
                type="button"
                className="editclient"
                disabled={pendente}
                onClick={() => confirm(`Confirmar que o cliente aprovou “${a.nome}”?`) && executar(() => aprovarProva(p.id, a.id), "Prova aprovada registrada.")}
              >
                Cliente aprovou
              </button>
            )}
            {!fechado && (!a.prova_aprovada || dono) && (
              <button
                type="button"
                className="editclient"
                disabled={pendente}
                onClick={() => confirm(`Remover “${a.nome}”?`) && executar(() => removerArquivo(p.id, a.id), "Arquivo removido.")}
              >
                Remover
              </button>
            )}
          </div>
        </div>
      ))}
    </>
  );

  if (compacto) return corpo;
  return (
    <section className="surface qsection">
      <h2>02 · Artes</h2>
      <p className="hint">Guarde aqui os arquivos e marque a prova que o cliente aprovou. A data de entrega é calculada a partir dessa aprovação.</p>
      {corpo}
    </section>
  );
}
