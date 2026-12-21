"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Gaveta } from "@/components/Gaveta";
import { paraCampo } from "@/lib/dinheiro";
import { ROTULO_FORMA, ROTULO_MOVIMENTO, brl, nomeMes, somarMeses } from "@/lib/financeiro/textos";
import { dataBR } from "@/lib/orcamento/textos";
import { FORMAS_CONTA } from "@/lib/pedidos/textos";
import { marcarContaPaga, reabrirConta } from "../../terceirizados/actions";
import {
  type Resposta,
  ajustarContaCompra,
  cancelarDespesa,
  cancelarPagamentoDespesa,
  cancelarRetirada,
  pagarDespesa,
  registrarRetirada,
  salvarDespesa,
  salvarDespesaFixa,
} from "../actions";

export type ContaAPagar = {
  origem: "fornecedor" | "despesa";
  id: string;
  descricao: string;
  categoria: string;
  fornecedor: string | null;
  valor: number | null;
  pago: number;
  saldo: number | null;
  vence_em: string | null;
  competencia: string;
  pedido_id: string | null;
  frete: number | null;
  ajuste: number | null;
  custo_previsto: number | null;
  ajuste_motivo: string | null;
};
export type DespesaAberta = {
  id: string;
  descricao: string;
  categoria_id: string;
  tipo: "operacional" | "custo_pedido";
  valor: number | null;
  competencia: string;
  vence_em: string | null;
  forma_prevista: string | null;
  observacao: string | null;
  fixa_id: string | null;
  pedido_numero: string;
};
export type Fixa = {
  id: string;
  descricao: string;
  categoria_id: string;
  categoria_nome: string;
  valor: number | null;
  dia_vencimento: number;
  forma: string | null;
  ativa: boolean;
};
export type Movimento = { tipo: string; id: string; data: string; descricao: string; detalhe: string | null; forma: string; valor: number; pedido_id: string | null; quem: string | null };

const MEIOS_SAIDA = ["pix", "dinheiro", "transferencia", "boleto", "debito", "credito", "outro"];
type Aviso = { tipo: "ok" | "erro"; texto: string } | null;
type Gav =
  | { tipo: "despesa"; d: DespesaAberta | null }
  | { tipo: "pagar"; c: ContaAPagar }
  | { tipo: "ajuste"; c: ContaAPagar }
  | { tipo: "fixa"; f: Fixa | null }
  | { tipo: "retirada" }
  | null;

export function TelaContas(props: {
  contas: ContaAPagar[];
  despesas: DespesaAberta[];
  categorias: { id: string; nome: string }[];
  fixas: Fixa[];
  movimentos: Movimento[];
  socios: string[];
  hoje: string;
  caixaAberto: boolean;
  mes: string;
  abaInicial: string;
}) {
  const { contas, despesas, categorias, fixas, movimentos, socios, hoje, mes } = props;
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [aviso, setAviso] = useState<Aviso>(null);
  const [aba, setAba] = useState(["pagar", "pagos", "fixas", "retiradas"].includes(props.abaInicial) ? props.abaInicial : "pagar");
  const [filtro, setFiltro] = useState("todas");
  const [gav, setGav] = useState<Gav>(null);

  function executar(acao: () => Promise<Resposta>, ok: string, fechar = true) {
    setAviso(null);
    iniciar(async () => {
      const r = await acao();
      if (!r.ok) {
        setAviso({ tipo: "erro", texto: r.erro });
        return;
      }
      setAviso({ tipo: "ok", texto: ok });
      if (fechar) setGav(null);
      router.refresh();
    });
  }

  const semana = (c: ContaAPagar) => c.vence_em !== null && c.vence_em >= hoje && c.vence_em <= somarDias(hoje, 7);
  const vencida = (c: ContaAPagar) => c.vence_em !== null && c.vence_em < hoje;
  const filtradas = contas
    .filter((c) => (filtro === "vencidas" ? vencida(c) : filtro === "semana" ? semana(c) : filtro === "definir" ? c.valor === null : true))
    .sort((x, y) => (x.vence_em ?? "9999").localeCompare(y.vence_em ?? "9999"));
  const totalAberto = contas.reduce((s, c) => s + Number(c.saldo ?? 0), 0);
  const retiradas = movimentos.filter((m) => m.tipo === "retirada");

  return (
    <>
      {aviso && (
        <p className={aviso.tipo === "ok" ? "alert alert-ok" : "alert"} role={aviso.tipo === "ok" ? "status" : "alert"}>
          {aviso.texto}
        </p>
      )}
      <div className="fcards">
        <div className="fcard">
          <small>Em aberto</small>
          <strong>{brl(totalAberto)}</strong>
          <span>{contas.length} conta(s)</span>
        </div>
        <div className={`fcard ${contas.some(vencida) ? "perigo" : ""}`}>
          <small>Vencidas</small>
          <strong>{brl(contas.filter(vencida).reduce((s, c) => s + Number(c.saldo ?? 0), 0))}</strong>
          <span>{contas.filter(vencida).length} conta(s)</span>
        </div>
        <div className="fcard">
          <small>Vencem nesta semana</small>
          <strong>{brl(contas.filter(semana).reduce((s, c) => s + Number(c.saldo ?? 0), 0))}</strong>
          <span>{contas.filter(semana).length} conta(s)</span>
        </div>
        <div className="fcard">
          <small>Sem valor (a definir)</small>
          <strong>{contas.filter((c) => c.valor === null).length}</strong>
          <span>Ex.: DAS MEI. Informe o valor.</span>
        </div>
      </div>

      <section className="surface clienttable">
        <div className="clienttools">
          <div className="fabas" role="tablist" style={{ margin: 0 }}>
            {[
              ["pagar", "A pagar"],
              ["pagos", `Pagos em ${nomeMes(mes)}`],
              ["fixas", "Despesas fixas"],
              ["retiradas", "Retirada dos sócios"],
            ].map(([k, nome]) => (
              <a
                key={k}
                href={`#${k}`}
                role="tab"
                aria-selected={aba === k}
                aria-current={aba === k ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  setAba(k);
                }}
              >
                {nome}
              </a>
            ))}
          </div>
          {aba === "pagar" && (
            <>
              <select aria-label="Filtrar" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
                <option value="todas">Todas em aberto</option>
                <option value="vencidas">Vencidas</option>
                <option value="semana">Vencem nesta semana</option>
                <option value="definir">Sem valor</option>
              </select>
              <button type="button" className="primary" onClick={() => setGav({ tipo: "despesa", d: null })}>
                + Lançar despesa
              </button>
            </>
          )}
          {aba === "fixas" && (
            <button type="button" className="primary" onClick={() => setGav({ tipo: "fixa", f: null })}>
              + Nova despesa fixa
            </button>
          )}
          {aba === "retiradas" && (
            <button type="button" className="primary" onClick={() => setGav({ tipo: "retirada" })}>
              + Registrar retirada
            </button>
          )}
          {(aba === "pagos" || aba === "retiradas") && (
            <span className="fmes" style={{ marginLeft: "auto" }}>
              <Link className="editclient" href={`/financeiro/contas?aba=${aba}&mes=${somarMeses(mes, -1)}`}>
                ← mês anterior
              </Link>
              <Link className="editclient" href={`/financeiro/contas?aba=${aba}&mes=${somarMeses(mes, 1)}`}>
                próximo →
              </Link>
            </span>
          )}
        </div>

        {aba === "pagar" && (
          <div className="tablewrap">
            <table className="ctable">
              <thead>
                <tr>
                  <th>Conta</th>
                  <th>Vence</th>
                  <th>Valor</th>
                  <th>Falta pagar</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtradas.map((c) => {
                  const d = c.origem === "despesa" ? despesas.find((x) => x.id === c.id) : undefined;
                  return (
                    <tr key={`${c.origem}${c.id}`}>
                      <td>
                        <strong>{c.descricao}</strong>
                        <small className="sub">
                          {c.categoria}
                          {c.fornecedor && c.origem === "despesa" ? ` · ${c.fornecedor}` : ""}
                          {d?.tipo === "custo_pedido" ? ` · custo do pedido ${d.pedido_numero}` : ""}
                          {d?.fixa_id ? " · repete todo mês" : ""}
                          {c.origem === "fornecedor" && (Number(c.frete) > 0 || Number(c.ajuste) !== 0)
                            ? ` · previsto ${brl(c.custo_previsto)}${Number(c.frete) > 0 ? ` + frete ${brl(c.frete)}` : ""}${Number(c.ajuste) !== 0 ? ` ${Number(c.ajuste) > 0 ? "+" : "−"} ajuste ${brl(Math.abs(Number(c.ajuste)))}` : ""}`
                            : ""}
                        </small>
                      </td>
                      <td className={vencida(c) ? "atrasado" : undefined}>
                        {c.vence_em ? dataBR(c.vence_em) : "—"}
                        {vencida(c) && <small className="sub">Vencida</small>}
                      </td>
                      <td className="fvalor">{c.valor === null ? <b className="fneg">a definir</b> : brl(c.valor)}</td>
                      <td className="fvalor">
                        {c.saldo === null ? "—" : brl(c.saldo)}
                        {Number(c.pago) > 0 && <small className="sub">pago {brl(c.pago)}</small>}
                      </td>
                      <td>
                        <div className="acoes" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {c.valor !== null && (
                            <button type="button" className="editclient" onClick={() => setGav({ tipo: "pagar", c })}>
                              Pagar
                            </button>
                          )}
                          {d && (
                            <button type="button" className="editclient" onClick={() => setGav({ tipo: "despesa", d })}>
                              {c.valor === null ? "Informar valor" : "Editar"}
                            </button>
                          )}
                          {c.origem === "fornecedor" && (
                            <button type="button" className="editclient" onClick={() => setGav({ tipo: "ajuste", c })}>
                              Frete / ajuste
                            </button>
                          )}
                          {c.origem === "fornecedor" && c.pedido_id && (
                            <Link className="editclient" href={`/pedidos/${c.pedido_id}`}>
                              Pedido
                            </Link>
                          )}
                          {d && Number(c.pago) === 0 && (
                            <button
                              type="button"
                              className="editclient"
                              disabled={pendente}
                              onClick={() => {
                                const m = prompt(`Cancelar "${c.descricao}"? Motivo:`);
                                if (m?.trim()) executar(() => cancelarDespesa(c.id, m), "Despesa cancelada.");
                              }}
                            >
                              Cancelar
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
                {filtradas.length === 0 && (
                  <tr>
                    <td colSpan={5}>{contas.length ? "Nada neste filtro." : "Nenhuma conta em aberto. 🎉"}</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {aba === "pagos" && (
          <div className="tablewrap">
            <table className="ctable">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>O quê</th>
                  <th>Forma</th>
                  <th>Valor</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {movimentos
                  .filter((m) => m.tipo !== "retirada")
                  .sort((x, y) => y.data.localeCompare(x.data))
                  .map((m) => (
                    <tr key={`${m.tipo}${m.id}`}>
                      <td>{dataBR(m.data)}</td>
                      <td>
                        <strong>{m.descricao}</strong>
                        <small className="sub">
                          {ROTULO_MOVIMENTO[m.tipo]}
                          {m.detalhe ? ` · ${m.detalhe}` : ""}
                          {m.quem ? ` · ${m.quem}` : ""}
                        </small>
                      </td>
                      <td>{ROTULO_FORMA[m.forma] ?? m.forma}</td>
                      <td className="fvalor">{brl(m.valor)}</td>
                      <td>
                        <button
                          type="button"
                          className="editclient"
                          disabled={pendente}
                          onClick={() => {
                            if (m.tipo === "fornecedor") {
                              if (confirm("Desfazer o pagamento desta conta do fornecedor?")) executar(() => reabrirConta(m.id), "Pagamento desfeito.");
                              return;
                            }
                            const motivo = prompt("Motivo para desfazer este pagamento:");
                            if (motivo?.trim()) executar(() => cancelarPagamentoDespesa(m.id, motivo), "Pagamento desfeito.");
                          }}
                        >
                          Desfazer
                        </button>
                      </td>
                    </tr>
                  ))}
                {movimentos.filter((m) => m.tipo !== "retirada").length === 0 && (
                  <tr>
                    <td colSpan={5}>Nenhum pagamento em {nomeMes(mes)}.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {aba === "fixas" && (
          <div className="tablewrap">
            <table className="ctable">
              <thead>
                <tr>
                  <th>Despesa</th>
                  <th>Valor</th>
                  <th>Vence todo dia</th>
                  <th>Situação</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {fixas.map((f) => (
                  <tr key={f.id} className={f.ativa ? undefined : "inactive"}>
                    <td>
                      <strong>{f.descricao}</strong>
                      <small className="sub">{f.categoria_nome}</small>
                    </td>
                    <td className="fvalor">{f.valor === null ? "a definir todo mês" : brl(f.valor)}</td>
                    <td>{f.dia_vencimento}</td>
                    <td>{f.ativa ? "Ativa" : "Parada"}</td>
                    <td>
                      <button type="button" className="editclient" onClick={() => setGav({ tipo: "fixa", f })}>
                        Editar
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="hint" style={{ padding: "0 20px 16px" }}>
              Todo mês o sistema cria a conta de cada despesa fixa ativa. Sem valor (como o DAS MEI), a conta nasce “a definir” para você informar.
            </p>
          </div>
        )}

        {aba === "retiradas" && (
          <div className="tablewrap">
            <table className="ctable">
              <thead>
                <tr>
                  <th>Data</th>
                  <th>Sócio</th>
                  <th>Forma</th>
                  <th>Valor</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {retiradas
                  .sort((x, y) => y.data.localeCompare(x.data))
                  .map((m) => (
                    <tr key={m.id}>
                      <td>{dataBR(m.data)}</td>
                      <td>
                        <strong>{m.descricao.replace("Retirada · ", "")}</strong>
                        {m.detalhe && <small className="sub">{m.detalhe}</small>}
                      </td>
                      <td>{ROTULO_FORMA[m.forma] ?? m.forma}</td>
                      <td className="fvalor">{brl(m.valor)}</td>
                      <td>
                        <button
                          type="button"
                          className="editclient"
                          disabled={pendente}
                          onClick={() => {
                            const motivo = prompt("Motivo para desfazer esta retirada:");
                            if (motivo?.trim()) executar(() => cancelarRetirada(m.id, motivo), "Retirada desfeita.");
                          }}
                        >
                          Desfazer
                        </button>
                      </td>
                    </tr>
                  ))}
                {retiradas.length === 0 && (
                  <tr>
                    <td colSpan={5}>Nenhuma retirada em {nomeMes(mes)}.</td>
                  </tr>
                )}
              </tbody>
            </table>
            <p className="hint" style={{ padding: "0 20px 16px" }}>
              Retirada tira dinheiro do caixa, mas não é despesa e não diminui o lucro.{" "}
              {socios.map((s) => `${s}: ${brl(retiradas.filter((r) => r.descricao === `Retirada · ${s}`).reduce((t, r) => t + Number(r.valor), 0))}`).join(" · ")}
            </p>
          </div>
        )}
      </section>

      <Gaveta aberta={gav !== null} aoFechar={() => setGav(null)} rotulo="Financeiro">
        {gav?.tipo === "despesa" && (
          <FormDespesa key={gav.d?.id ?? "nova"} d={gav.d} categorias={categorias} hoje={hoje} pendente={pendente} executar={executar} />
        )}
        {gav?.tipo === "pagar" && <FormPagar key={gav.c.id} c={gav.c} hoje={hoje} caixaAberto={props.caixaAberto} pendente={pendente} executar={executar} />}
        {gav?.tipo === "ajuste" && <FormAjuste key={gav.c.id} c={gav.c} pendente={pendente} executar={executar} />}
        {gav?.tipo === "fixa" && <FormFixa key={gav.f?.id ?? "nova"} f={gav.f} categorias={categorias} pendente={pendente} executar={executar} />}
        {gav?.tipo === "retirada" && <FormRetirada socios={socios} hoje={hoje} pendente={pendente} executar={executar} />}
        {aviso?.tipo === "erro" && gav && (
          <p className="formerror" role="alert">
            {aviso.texto}
          </p>
        )}
      </Gaveta>
    </>
  );
}

function somarDias(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

type Exec = (acao: () => Promise<Resposta>, ok: string, fechar?: boolean) => void;

function Categoria({ categorias, valor, nova, aoMudar }: { categorias: { id: string; nome: string }[]; valor: string; nova: string; aoMudar: (id: string, nova: string) => void }) {
  return (
    <div className="pair">
      <label>
        Categoria
        <select value={valor} onChange={(e) => aoMudar(e.target.value, "")}>
          <option value="">+ Criar categoria nova…</option>
          {categorias.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nome}
            </option>
          ))}
        </select>
      </label>
      {!valor && (
        <label>
          Nome da categoria nova
          <input value={nova} maxLength={60} placeholder="Ex.: Ferramentas" onChange={(e) => aoMudar("", e.target.value)} />
        </label>
      )}
    </div>
  );
}

function FormDespesa({
  d,
  categorias,
  hoje,
  pendente,
  executar,
}: {
  d: DespesaAberta | null;
  categorias: { id: string; nome: string }[];
  hoje: string;
  pendente: boolean;
  executar: Exec;
}) {
  const [c, setC] = useState({
    id: d?.id ?? "",
    descricao: d?.descricao ?? "",
    categoria_id: d?.categoria_id ?? categorias[0]?.id ?? "",
    nova_categoria: "",
    tipo: d?.tipo ?? ("operacional" as "operacional" | "custo_pedido"),
    valor: d?.valor ? paraCampo(d.valor) : "",
    competencia: (d?.competencia ?? hoje).slice(0, 7),
    vence_em: d?.vence_em ?? hoje,
    forma_prevista: d?.forma_prevista ?? "pix",
    observacao: d?.observacao ?? "",
    pedido_numero: d?.pedido_numero ?? "",
    repete: false,
  });
  return (
    <form
      className="fform"
      onSubmit={(e) => {
        e.preventDefault();
        executar(() => salvarDespesa(c as Parameters<typeof salvarDespesa>[0]), d ? "Despesa salva." : "Despesa lançada.");
      }}
    >
      <h2>{d ? (d.valor === null ? "Informar valor" : "Editar despesa") : "Lançar despesa"}</h2>
      <label>
        Nome da despesa
        <input required maxLength={200} value={c.descricao} placeholder="Ex.: Manutenção da plotter" onChange={(e) => setC({ ...c, descricao: e.target.value })} />
      </label>
      <Categoria categorias={categorias} valor={c.categoria_id} nova={c.nova_categoria} aoMudar={(id, nova) => setC({ ...c, categoria_id: id, nova_categoria: nova })} />
      <div className="pair">
        <label>
          Valor (R$)
          <input required inputMode="decimal" value={c.valor} onChange={(e) => setC({ ...c, valor: e.target.value })} />
        </label>
        <label>
          Mês de competência
          <input type="month" required value={c.competencia} onChange={(e) => setC({ ...c, competencia: e.target.value })} />
        </label>
      </div>
      <div className="pair">
        <label>
          Vencimento
          <input type="date" value={c.vence_em} onChange={(e) => setC({ ...c, vence_em: e.target.value })} />
        </label>
        <label>
          Forma de pagamento prevista
          <select value={c.forma_prevista} onChange={(e) => setC({ ...c, forma_prevista: e.target.value })}>
            {MEIOS_SAIDA.map((m) => (
              <option key={m} value={m}>
                {ROTULO_FORMA[m]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Tipo
        <select value={c.tipo} onChange={(e) => setC({ ...c, tipo: e.target.value as typeof c.tipo })}>
          <option value="operacional">Despesa da gráfica (entra no lucro do mês)</option>
          <option value="custo_pedido">Custo extra de um pedido (desconta o lucro daquele pedido)</option>
        </select>
      </label>
      {c.tipo === "custo_pedido" && (
        <label>
          Número do pedido
          <input required placeholder="Ex.: 2026-0001" value={c.pedido_numero} onChange={(e) => setC({ ...c, pedido_numero: e.target.value })} />
        </label>
      )}
      <label>
        Observação
        <textarea rows={2} maxLength={1000} value={c.observacao} onChange={(e) => setC({ ...c, observacao: e.target.value })} />
      </label>
      {!d && (
        <label className="check">
          <input type="checkbox" checked={c.repete} onChange={(e) => setC({ ...c, repete: e.target.checked })} />
          Repete todo mês (aluguel, internet, salário…)
        </label>
      )}
      <div className="acoes">
        <button type="submit" className="primary" disabled={pendente}>
          {pendente ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </form>
  );
}

function FormPagar({
  c,
  hoje,
  caixaAberto,
  pendente,
  executar,
}: {
  c: ContaAPagar;
  hoje: string;
  caixaAberto: boolean;
  pendente: boolean;
  executar: Exec;
}) {
  const fornecedor = c.origem === "fornecedor";
  const [valor, setValor] = useState(paraCampo(c.saldo ?? 0));
  const [pagoEm, setPagoEm] = useState(hoje);
  const [forma, setForma] = useState("pix");
  const [doCaixa, setDoCaixa] = useState(false);
  const usaCaixa = !fornecedor && caixaAberto && forma === "dinheiro" && pagoEm === hoje && doCaixa;
  return (
    <form
      className="fform"
      onSubmit={(e) => {
        e.preventDefault();
        executar(
          () => (fornecedor ? marcarContaPaga(c.id, pagoEm, forma) : pagarDespesa(c.id, { valor, pago_em: pagoEm, forma: forma as "pix", observacao: "", do_caixa: usaCaixa })),
          "Pagamento registrado.",
        );
      }}
    >
      <h2>Pagar conta</h2>
      <p>
        <strong>{c.descricao}</strong>
        <br />
        <small className="hint">Falta pagar {brl(c.saldo)}</small>
      </p>
      <div className="pair">
        <label>
          Valor pago (R$)
          <input required inputMode="decimal" disabled={fornecedor} value={valor} onChange={(e) => setValor(e.target.value)} />
        </label>
        <label>
          Data do pagamento
          <input type="date" required max={hoje} value={pagoEm} onChange={(e) => setPagoEm(e.target.value)} />
        </label>
      </div>
      <label>
        Forma
        <select value={forma} onChange={(e) => setForma(e.target.value)}>
          {(fornecedor ? FORMAS_CONTA.map((f) => f.valor) : MEIOS_SAIDA).map((m) => (
            <option key={m} value={m}>
              {ROTULO_FORMA[m]}
            </option>
          ))}
        </select>
      </label>
      {!fornecedor && forma === "dinheiro" && pagoEm === hoje && (
        <label className="check">
          <input type="checkbox" checked={doCaixa} disabled={!caixaAberto} onChange={(e) => setDoCaixa(e.target.checked)} /> Saiu do dinheiro do caixa
          (gaveta do balcão)
          {!caixaAberto && <small className="hint"> — o caixa está fechado</small>}
        </label>
      )}
      {fornecedor ? (
        <small className="hint">A conta do fornecedor é paga de uma vez. Se ele cobrou diferente, use “Frete / ajuste” antes.</small>
      ) : (
        <small className="hint">Pode pagar uma parte: o que faltar continua em aberto.</small>
      )}
      <div className="acoes">
        <button type="submit" className="primary" disabled={pendente}>
          {pendente ? "Salvando…" : "Registrar pagamento"}
        </button>
      </div>
    </form>
  );
}

function FormAjuste({ c, pendente, executar }: { c: ContaAPagar; pendente: boolean; executar: Exec }) {
  const [frete, setFrete] = useState(paraCampo(c.frete ?? 0));
  const [cobrado, setCobrado] = useState(c.custo_previsto === null ? "" : paraCampo(Number(c.custo_previsto) + Number(c.ajuste ?? 0)));
  const [motivo, setMotivo] = useState(c.ajuste_motivo ?? "");
  const [vence, setVence] = useState(c.vence_em ?? "");
  const previsto = c.custo_previsto === null ? null : Number(c.custo_previsto);
  const cobradoNum = Number((cobrado || "0").replace(/\./g, "").replace(",", "."));
  const ajuste = previsto === null || !cobrado ? 0 : Math.round((cobradoNum - previsto) * 100) / 100;
  return (
    <form
      className="fform"
      onSubmit={(e) => {
        e.preventDefault();
        executar(
          () => ajustarContaCompra(c.id, { frete, ajuste: `${ajuste < 0 ? "-" : ""}${paraCampo(Math.abs(ajuste))}`, ajuste_motivo: motivo, vence_em: vence }),
          "Conta ajustada. O lucro do pedido foi recalculado.",
        );
      }}
    >
      <h2>Frete e valor cobrado</h2>
      <p>
        <strong>{c.descricao}</strong>
        <br />
        <small className="hint">Custo previsto na venda: {previsto === null ? "não informado" : brl(previsto)}</small>
      </p>
      <div className="pair">
        <label>
          Frete (R$)
          <input inputMode="decimal" value={frete} onChange={(e) => setFrete(e.target.value)} />
        </label>
        <label>
          Fornecedor cobrou (sem frete)
          <input inputMode="decimal" disabled={previsto === null} value={cobrado} onChange={(e) => setCobrado(e.target.value)} />
        </label>
      </div>
      {ajuste !== 0 && (
        <label>
          Motivo da diferença ({ajuste > 0 ? "+" : "−"}
          {brl(Math.abs(ajuste))})
          <input required maxLength={300} value={motivo} placeholder="Ex.: material subiu" onChange={(e) => setMotivo(e.target.value)} />
        </label>
      )}
      <label>
        Vencimento da conta
        <input type="date" value={vence} onChange={(e) => setVence(e.target.value)} />
      </label>
      <small className="hint">Frete e diferença descontam o lucro do pedido. Pagar a conta depois não desconta de novo.</small>
      <div className="acoes">
        <button type="submit" className="primary" disabled={pendente}>
          {pendente ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </form>
  );
}

function FormFixa({ f, categorias, pendente, executar }: { f: Fixa | null; categorias: { id: string; nome: string }[]; pendente: boolean; executar: Exec }) {
  const [c, setC] = useState({
    id: f?.id ?? "",
    descricao: f?.descricao ?? "",
    categoria_id: f?.categoria_id ?? categorias[0]?.id ?? "",
    nova_categoria: "",
    valor: f?.valor ? paraCampo(f.valor) : "",
    dia_vencimento: String(f?.dia_vencimento ?? 10),
    forma: f?.forma ?? "pix",
    ativa: f?.ativa ?? true,
  });
  return (
    <form
      className="fform"
      onSubmit={(e) => {
        e.preventDefault();
        executar(() => salvarDespesaFixa(c as Parameters<typeof salvarDespesaFixa>[0]), "Despesa fixa salva.");
      }}
    >
      <h2>{f ? "Editar despesa fixa" : "Nova despesa fixa"}</h2>
      <label>
        Nome
        <input required maxLength={200} value={c.descricao} placeholder="Ex.: Aluguel" onChange={(e) => setC({ ...c, descricao: e.target.value })} />
      </label>
      <Categoria categorias={categorias} valor={c.categoria_id} nova={c.nova_categoria} aoMudar={(id, nova) => setC({ ...c, categoria_id: id, nova_categoria: nova })} />
      <div className="pair">
        <label>
          Valor (R$) — vazio se muda todo mês
          <input inputMode="decimal" value={c.valor} onChange={(e) => setC({ ...c, valor: e.target.value })} />
        </label>
        <label>
          Vence todo dia
          <input inputMode="numeric" required value={c.dia_vencimento} onChange={(e) => setC({ ...c, dia_vencimento: e.target.value })} />
        </label>
      </div>
      <label>
        Forma prevista
        <select value={c.forma} onChange={(e) => setC({ ...c, forma: e.target.value })}>
          {MEIOS_SAIDA.map((m) => (
            <option key={m} value={m}>
              {ROTULO_FORMA[m]}
            </option>
          ))}
        </select>
      </label>
      <label className="check">
        <input type="checkbox" checked={c.ativa} onChange={(e) => setC({ ...c, ativa: e.target.checked })} />
        Ativa (cria a conta todo mês)
      </label>
      <small className="hint">Mudar o valor atualiza também a conta deste mês, se ela ainda não foi paga.</small>
      <div className="acoes">
        <button type="submit" className="primary" disabled={pendente}>
          {pendente ? "Salvando…" : "Salvar"}
        </button>
      </div>
    </form>
  );
}

function FormRetirada({ socios, hoje, pendente, executar }: { socios: string[]; hoje: string; pendente: boolean; executar: Exec }) {
  const [c, setC] = useState({ socio: socios[0] ?? "", valor: "", retirado_em: hoje, forma: "pix", observacao: "" });
  return (
    <form
      className="fform"
      onSubmit={(e) => {
        e.preventDefault();
        executar(() => registrarRetirada(c as Parameters<typeof registrarRetirada>[0]), "Retirada registrada.");
      }}
    >
      <h2>Retirada dos sócios</h2>
      <div className="pair">
        <label>
          Sócio
          <select value={c.socio} onChange={(e) => setC({ ...c, socio: e.target.value })}>
            {socios.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label>
          Valor (R$)
          <input required inputMode="decimal" value={c.valor} onChange={(e) => setC({ ...c, valor: e.target.value })} />
        </label>
      </div>
      <div className="pair">
        <label>
          Data
          <input type="date" required max={hoje} value={c.retirado_em} onChange={(e) => setC({ ...c, retirado_em: e.target.value })} />
        </label>
        <label>
          Forma
          <select value={c.forma} onChange={(e) => setC({ ...c, forma: e.target.value })}>
            {MEIOS_SAIDA.map((m) => (
              <option key={m} value={m}>
                {ROTULO_FORMA[m]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Observação
        <input maxLength={300} value={c.observacao} onChange={(e) => setC({ ...c, observacao: e.target.value })} />
      </label>
      <small className="hint">Sai do caixa, mas não é despesa e não diminui o lucro.</small>
      <div className="acoes">
        <button type="submit" className="primary" disabled={pendente}>
          {pendente ? "Salvando…" : "Registrar retirada"}
        </button>
      </div>
    </form>
  );
}
