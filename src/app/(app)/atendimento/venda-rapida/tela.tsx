"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition } from "react";
import { Gaveta } from "@/components/Gaveta";
import { brl } from "@/lib/financeiro/textos";
import {
  MEIOS_PDV,
  QTD_MAXIMA,
  ROTULO_MEIO_PDV,
  calcularLinhas,
  centavosDigitados,
  conferir,
  precoUnitario,
  proximaFaixa,
  quantidadeDigitada,
  type MeioPdv,
  type Pagamento,
  type Servico,
} from "@/lib/pdv/carrinho";
import { abrirCaixa, cancelarVenda, fecharCaixa, finalizarVenda, movimentarCaixa } from "./actions";

export type Situacao = {
  sessao: null | {
    id: string;
    numero: number;
    aberto_em: string;
    aberto_por: string;
    fundo: number;
    esperado: number;
    vendas: number;
    vendido: number;
    formas: Record<string, number>;
    dinheiro_vendas: number;
    dinheiro_pedidos: number;
    suprimentos: number;
    sangrias: number;
    despesas: number;
  };
  ultimo: null | { numero: number; fechado_em: string; contado: number; diferenca: number };
};

export type VendaLista = {
  id: string;
  numero: number;
  cliente_nome: string;
  total: number;
  desconto: number;
  troco: number;
  dinheiro_recebido: number | null;
  criado_em: string;
  cancelada_em: string | null;
  cancelada_motivo: string | null;
  quem: string;
  itens: { descricao: string; quantidade: number; preco_unitario: number; total: number; ordem: number }[];
  pagamentos: { meio: string; valor: number; parcelas: number }[];
};

export type CaixaFechado = {
  id: string;
  numero: number;
  aberto_em: string;
  fechado_em: string;
  aberto_por: string;
  fechado_por: string;
  fundo: number;
  esperado: number;
  contado: number;
  diferenca: number;
  justificativa: string | null;
};

type Props = {
  perfil: "dono" | "atendente";
  situacao: Situacao;
  servicos: Servico[];
  tabelaBalcao: string | null;
  tabelas: Record<string, string>;
  clientes: { id: string; nome: string; tabela: string }[];
  vendas: VendaLista[];
  historico: CaixaFechado[];
  sessaoAberta: boolean;
};

type Linha = { id: string; qtd: string };
type Janela = null | "abrir" | "fechar" | "suprimento" | "sangria" | { cancelar: VendaLista };
type Aviso = null | { tipo: "ok" | "erro"; texto: string };

const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Bahia" });
const diaHora = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Bahia" });
const reais = (centavos: number) => brl(centavos / 100);
const novaChave = () => crypto.randomUUID();

export function TelaVendaRapida(props: Props) {
  const { situacao, servicos, tabelaBalcao, tabelas, clientes } = props;
  const sessao = situacao.sessao;
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [aviso, setAviso] = useState<Aviso>(null);
  const [janela, setJanela] = useState<Janela>(null);
  const [busca, setBusca] = useState("");

  // Carrinho
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [clienteId, setClienteId] = useState("");
  const [descontoTexto, setDescontoTexto] = useState("");
  const [dividir, setDividir] = useState(false);
  const [meio, setMeio] = useState<MeioPdv>("pix");
  const [parcelas, setParcelas] = useState(1);
  const [partes, setPartes] = useState<Record<MeioPdv, string>>({ pix: "", dinheiro: "", debito: "", credito: "" });
  const [recebidoTexto, setRecebidoTexto] = useState("");
  const tentativa = useRef<{ assinatura: string; chave: string } | null>(null);

  const porId = useMemo(() => new Map(servicos.map((s) => [s.id, s])), [servicos]);
  const cliente = clientes.find((c) => c.id === clienteId) ?? null;
  const tabelaCliente = cliente?.tabela ?? null;
  const balcao = tabelaBalcao ?? "";

  const carrinho = linhas.flatMap((l) => {
    const s = porId.get(l.id);
    const q = quantidadeDigitada(l.qtd);
    return s ? [{ servico: s, quantidade: q ?? 0, valida: q !== null }] : [];
  });
  const calculadas = calcularLinhas(
    carrinho.map((c) => ({ servico: c.servico, quantidade: Math.max(c.quantidade, 1) })),
    tabelaCliente,
    balcao,
  );
  const desconto = centavosDigitados(descontoTexto);
  const subtotalPrevio = calculadas.reduce((s, l) => s + l.total, 0);
  const totalPrevio = subtotalPrevio - (desconto ?? 0);
  const pagamentos: Pagamento[] = dividir
    ? MEIOS_PDV.flatMap((m) => {
        const v = centavosDigitados(partes[m]);
        return v ? [{ meio: m, valor: v, parcelas: m === "credito" ? parcelas : 1 }] : v === null ? [{ meio: m, valor: -1, parcelas: 1 }] : [];
      })
    : [{ meio, valor: Math.max(totalPrevio, 0), parcelas: meio === "credito" ? parcelas : 1 }];
  const temDinheiro = pagamentos.some((p) => p.meio === "dinheiro" && p.valor > 0);
  const recebido = temDinheiro ? centavosDigitados(recebidoTexto) : null;
  const conf = conferir(calculadas, desconto, pagamentos, recebido);
  const qtdInvalida = carrinho.some((c) => !c.valida);
  const erroCarrinho = !sessao
    ? "Abra o caixa para finalizar."
    : !tabelaBalcao
      ? "Escolha a tabela de preço do balcão em Configurações."
      : qtdInvalida
        ? `Quantidade de 1 a ${QTD_MAXIMA.toLocaleString("pt-BR")}.`
        : conf.erro;

  // Serviços com preço primeiro; os sem preço ficam no fim, desabilitados.
  const visiveis = servicos
    .filter((s) => s.nome.toLocaleLowerCase("pt-BR").includes(busca.trim().toLocaleLowerCase("pt-BR")))
    .sort((x, y) => Number(precoUnitario(x.precos[balcao], 1) === null) - Number(precoUnitario(y.precos[balcao], 1) === null));
  const itensNoCarrinho = carrinho.reduce((s, c) => s + (c.valida ? c.quantidade : 0), 0);

  function executar<T>(acao: () => Promise<{ ok: true; dados?: T } | { ok: false; erro: string }>, depois?: (dados?: T) => void) {
    setAviso(null);
    iniciar(async () => {
      const r = await acao();
      if (!r.ok) {
        setAviso({ tipo: "erro", texto: r.erro });
        return;
      }
      setJanela(null);
      depois?.(r.dados);
      router.refresh();
    });
  }

  function adicionar(id: string) {
    setLinhas((atual) => {
      const i = atual.findIndex((l) => l.id === id);
      if (i < 0) return [...atual, { id, qtd: "1" }];
      return atual.map((l, j) => (j === i ? { ...l, qtd: String(Math.min((quantidadeDigitada(l.qtd) ?? 0) + 1, QTD_MAXIMA)) } : l));
    });
  }
  function somar(id: string, n: number) {
    setLinhas((atual) =>
      atual.flatMap((l) => {
        if (l.id !== id) return [l];
        const q = (quantidadeDigitada(l.qtd) ?? 1) + n;
        return q < 1 ? [] : [{ ...l, qtd: String(Math.min(q, QTD_MAXIMA)) }];
      }),
    );
  }
  function digitar(id: string, texto: string) {
    setLinhas((atual) => atual.map((l) => (l.id === id ? { ...l, qtd: texto.replace(/\D/g, "").slice(0, 6) } : l)));
  }
  function limpar() {
    setLinhas([]);
    setClienteId("");
    setDescontoTexto("");
    setDividir(false);
    setMeio("pix");
    setParcelas(1);
    setPartes({ pix: "", dinheiro: "", debito: "", credito: "" });
    setRecebidoTexto("");
    tentativa.current = null;
  }

  function finalizar() {
    if (erroCarrinho) return;
    const dados = {
      cliente_id: clienteId,
      desconto: conf.desconto,
      total: conf.total,
      dinheiro_recebido: temDinheiro ? recebido : null,
      itens: calculadas.map((l) => ({ produto_id: l.servico.id, quantidade: l.quantidade })),
      pagamentos: pagamentos.filter((p) => p.valor > 0),
    };
    // A mesma venda reenviada (clique duplo, internet lenta) usa a mesma chave: o banco não duplica.
    const assinatura = JSON.stringify(dados);
    if (tentativa.current?.assinatura !== assinatura) tentativa.current = { assinatura, chave: novaChave() };
    const chave = tentativa.current.chave;
    executar(
      () => finalizarVenda({ ...dados, chave }),
      (v) => {
        limpar();
        if (v)
          setAviso({
            tipo: "ok",
            texto: `Venda nº ${v.numero} registrada: ${brl(v.total)}${v.troco > 0 ? ` · troco ${brl(v.troco)}` : ""}.`,
          });
      },
    );
  }

  const podeCancelar = (v: VendaLista) => !v.cancelada_em && (props.sessaoAberta || props.perfil === "dono");

  return (
    <>
      <div className="intro">
        <div>
          <span className="eyebrow">INNOVAX / ATENDIMENTO</span>
          <h1>Venda rápida</h1>
          <p>Atendimento de balcão · registre serviços em poucos cliques.</p>
        </div>
        <div className="hero-actions">
          <button type="button" className="primary" onClick={() => setJanela(sessao ? "fechar" : "abrir")}>
            {sessao ? "Fechar caixa" : "Abrir caixa"}
          </button>
        </div>
      </div>

      <div className="metrics pdvmetrics">
        <div className="metric">
          <small>Caixa</small>
          <strong className={sessao ? "pdvaberto" : undefined}>{sessao ? "Aberto" : "Fechado"}</strong>
          <span>{sessao ? `${sessao.aberto_por} · desde ${hora(sessao.aberto_em)}` : "Abra para vender"}</span>
        </div>
        <div className="metric">
          <small>Vendas da sessão</small>
          <strong>{sessao?.vendas ?? 0}</strong>
          <span>{sessao ? `Caixa nº ${sessao.numero}` : " "}</span>
        </div>
        <div className="metric">
          <small>Dinheiro esperado</small>
          <strong>{brl(sessao?.esperado ?? 0)}</strong>
          <span>Na gaveta (Pix e cartão fora)</span>
        </div>
        <div className="metric">
          <small>Total vendido</small>
          <strong>{brl(sessao?.vendido ?? 0)}</strong>
          <span>
            {sessao && Object.keys(sessao.formas).length
              ? Object.entries(sessao.formas)
                  .map(([m, v]) => `${ROTULO_MEIO_PDV[m as MeioPdv] ?? m} ${brl(v)}`)
                  .join(" · ")
              : " "}
          </span>
        </div>
      </div>

      {aviso && !janela && (
        <p className={`alert ${aviso.tipo === "ok" ? "alert-ok pdvsucesso" : ""}`} role={aviso.tipo === "erro" ? "alert" : "status"}>
          {aviso.texto}
        </p>
      )}
      {!tabelaBalcao && <p className="alert">Escolha a tabela de preço do balcão em Cadastros → Configurações.</p>}

      <div className="pdvgrid">
        <section className="surface">
          <div className="surface-head">
            <h2>Serviços rápidos</h2>
            <span className="tag">Catálogo</span>
          </div>
          <input
            className="pdvinput"
            placeholder="Buscar serviço..."
            aria-label="Buscar serviço"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
          <div className="servicegrid">
            {visiveis.map((s) => {
              const p = s.precos[balcao];
              const preco = precoUnitario(p, 1);
              const faixa = p?.faixas.length ? [...p.faixas].sort((a, b) => a.a_partir_de - b.a_partir_de)[0] : null;
              return (
                <button key={s.id} type="button" className="service" disabled={preco === null} onClick={() => adicionar(s.id)}>
                  <small>{s.categoria ?? "Balcão"}</small>
                  <b>{s.nome}</b>
                  <strong>{preco === null ? "Sem preço" : reais(preco)}</strong>
                  <span>
                    {preco === null
                      ? "Cadastre o preço em Produtos"
                      : faixa
                        ? `+ Adicionar · ${faixa.a_partir_de}+ un.: ${brl(faixa.preco)}`
                        : "+ Adicionar"}
                  </span>
                </button>
              );
            })}
            {visiveis.length === 0 && (
              <p className="hint">{servicos.length ? "Nenhum serviço com esse nome." : "Nenhum serviço marcado como venda rápida em Produtos."}</p>
            )}
          </div>

          <div className="surface-head">
            <h2>Movimentações de caixa</h2>
          </div>
          <div className="pdvmov">
            <button type="button" className="primary" disabled={!sessao} onClick={() => setJanela("suprimento")}>
              + Suprimento
            </button>
            <button type="button" className="editclient" disabled={!sessao} onClick={() => setJanela("sangria")}>
              − Sangria
            </button>
          </div>
          {sessao && <Gavetinha s={sessao} />}
          {situacao.ultimo && (
            <p className="hint">
              Último fechamento (caixa nº {situacao.ultimo.numero}, {diaHora(situacao.ultimo.fechado_em)}): contado {brl(situacao.ultimo.contado)} ·
              diferença {brl(situacao.ultimo.diferenca)}
            </p>
          )}
        </section>

        <section className="surface pdvcarrinho">
          <div className="surface-head">
            <h2>Carrinho</h2>
            <span className="tag">{itensNoCarrinho} {itensNoCarrinho === 1 ? "item" : "itens"}</span>
          </div>
          <label className="pdvlabel">
            Cliente (opcional)
            <select className="pdvinput" value={clienteId} onChange={(e) => setClienteId(e.target.value)}>
              <option value="">Consumidor final</option>
              {clientes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </select>
          </label>
          {cliente && <p className="hint pdvnota">Usa os preços da tabela {tabelas[cliente.tabela] ?? "do cliente"} quando houver; senão, os do balcão.</p>}

          {calculadas.length === 0 && <p className="hint">Nenhum serviço adicionado.</p>}
          {calculadas.map((l, i) => {
            const linha = linhas.find((x) => x.id === l.servico.id)!;
            const valida = carrinho[i]?.valida;
            const prox = proximaFaixa(l.servico.precos[l.tabela ?? balcao], l.quantidade);
            return (
              <div key={l.servico.id} className="cartrow">
                <div>
                  <b>{l.servico.nome}</b>
                  <small>
                    {l.preco === null ? "Sem preço" : `${reais(l.preco)} / un.`}
                    {l.tabela && l.tabela !== balcao ? ` · ${tabelas[l.tabela] ?? "tabela do cliente"}` : ""}
                    {prox ? ` · a partir de ${prox.a_partir_de}: ${brl(prox.preco)}` : ""}
                  </small>
                </div>
                <div className="pdvqty">
                  <button type="button" aria-label={`Tirar um de ${l.servico.nome}`} onClick={() => somar(l.servico.id, -1)}>
                    −
                  </button>
                  <input
                    inputMode="numeric"
                    aria-label={`Quantidade de ${l.servico.nome}`}
                    aria-invalid={!valida}
                    value={linha.qtd}
                    onChange={(e) => digitar(l.servico.id, e.target.value)}
                    onFocus={(e) => e.target.select()}
                  />
                  <button type="button" aria-label={`Somar um em ${l.servico.nome}`} onClick={() => somar(l.servico.id, 1)}>
                    +
                  </button>
                </div>
                <b className="pdvvalor">{valida ? reais(l.total) : "—"}</b>
              </div>
            );
          })}

          <label className="pdvlabel">
            Desconto (R$)
            <input className="pdvinput" inputMode="decimal" placeholder="0,00" value={descontoTexto} onChange={(e) => setDescontoTexto(e.target.value)} />
          </label>

          <div className="pdvlabel">
            <span>Pagamento</span>
            <div className="pdvmeios" role="group" aria-label="Forma de pagamento">
              {MEIOS_PDV.map((m) => (
                <button key={m} type="button" aria-pressed={!dividir && meio === m} onClick={() => {
                    setDividir(false);
                    setMeio(m);
                  }}>
                  {ROTULO_MEIO_PDV[m]}
                </button>
              ))}
              <button type="button" aria-pressed={dividir} onClick={() => setDividir(true)}>
                Dividir
              </button>
            </div>
          </div>

          {dividir && (
            <div className="pdvsplit">
              {MEIOS_PDV.map((m) => (
                <label key={m}>
                  <span>{ROTULO_MEIO_PDV[m]}</span>
                  <input
                    className="pdvinput"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={partes[m]}
                    onChange={(e) => setPartes({ ...partes, [m]: e.target.value })}
                  />
                </label>
              ))}
              {conf.falta !== 0 && totalPrevio > 0 && (
                <small className={conf.falta < 0 ? "danger" : undefined}>
                  {conf.falta > 0 ? `Falta ${reais(conf.falta)}` : `Passou ${reais(-conf.falta)}`}
                </small>
              )}
            </div>
          )}

          {pagamentos.some((p) => p.meio === "credito" && p.valor > 0) && (
            <label className="pdvlabel">
              Parcelas no crédito
              <select className="pdvinput" value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))}>
                {Array.from({ length: 12 }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n === 1 ? "À vista" : `${n}x`}
                  </option>
                ))}
              </select>
            </label>
          )}

          {temDinheiro && (
            <label className="pdvlabel">
              Valor recebido em dinheiro
              <input
                className="pdvinput"
                inputMode="decimal"
                placeholder={reais(conf.dinheiro)}
                value={recebidoTexto}
                onChange={(e) => setRecebidoTexto(e.target.value)}
              />
              <span className="pdvtroco">Troco: {reais(conf.troco)}</span>
            </label>
          )}

          <div className="pdvtotal">
            {(conf.desconto > 0 || calculadas.length > 1) && (
              <small>
                Subtotal {reais(conf.subtotal)}
                {conf.desconto > 0 ? ` · desconto ${reais(conf.desconto)}` : ""}
              </small>
            )}
            <small>Total a pagar</small>
            <strong>{reais(Math.max(conf.total, 0))}</strong>
          </div>
          <button type="button" className="primary finish" disabled={pendente || Boolean(erroCarrinho)} onClick={finalizar}>
            {pendente ? "Registrando…" : "Finalizar venda"}
          </button>
          <small className={`pdvnota ${erroCarrinho && calculadas.length ? "danger" : ""}`}>
            {erroCarrinho && (calculadas.length || !sessao) ? erroCarrinho : "Recebimento registrado uma única vez."}
          </small>
          {calculadas.length > 0 && (
            <button type="button" className="text-action" onClick={limpar}>
              Limpar carrinho
            </button>
          )}
        </section>
      </div>

      <section className="surface pdvlista">
        <div className="surface-head">
          <h2>{props.sessaoAberta ? "Vendas desta sessão" : "Vendas do último caixa"}</h2>
          <span className="tag">{props.vendas.filter((v) => !v.cancelada_em).length} venda(s)</span>
        </div>
        {props.vendas.length === 0 && <p className="hint">Nenhuma venda registrada.</p>}
        {props.vendas.map((v) => (
          <div key={v.id} className={`cartrow ${v.cancelada_em ? "pdvcancelada" : ""}`}>
            <div>
              <b>
                Venda nº {v.numero} · {v.cliente_nome}
              </b>
              <small>
                {v.itens.map((i) => `${i.quantidade}× ${i.descricao}`).join(", ")}
              </small>
              <small>
                {v.quem} · {v.pagamentos.map((p) => `${ROTULO_MEIO_PDV[p.meio as MeioPdv] ?? p.meio}${p.parcelas > 1 ? ` ${p.parcelas}x` : ""} ${brl(p.valor)}`).join(" + ")} ·{" "}
                {hora(v.criado_em)}
                {Number(v.troco) > 0 ? ` · troco ${brl(v.troco)}` : ""}
                {Number(v.desconto) > 0 ? ` · desconto ${brl(v.desconto)}` : ""}
              </small>
              {v.cancelada_em && <small className="danger">Cancelada: {v.cancelada_motivo}</small>}
            </div>
            <div className="pdvacoes">
              <b>{brl(v.total)}</b>
              {podeCancelar(v) && (
                <button type="button" className="text-action" onClick={() => setJanela({ cancelar: v })}>
                  Cancelar
                </button>
              )}
            </div>
          </div>
        ))}
      </section>

      {props.historico.length > 0 && (
        <section className="surface clienttable pdvhistorico">
          <div className="clienttools">
            <h2>Caixas fechados</h2>
          </div>
          <div className="tablewrap">
            <table className="ctable">
              <thead>
                <tr>
                  <th>Caixa</th>
                  <th>Abertura</th>
                  <th>Fechamento</th>
                  <th>Fundo</th>
                  <th>Esperado</th>
                  <th>Contado</th>
                  <th>Diferença</th>
                </tr>
              </thead>
              <tbody>
                {props.historico.map((h) => (
                  <tr key={h.id}>
                    <td>nº {h.numero}</td>
                    <td>
                      {diaHora(h.aberto_em)}
                      <small className="sub">{h.aberto_por}</small>
                    </td>
                    <td>
                      {diaHora(h.fechado_em)}
                      <small className="sub">{h.fechado_por}</small>
                    </td>
                    <td>{brl(h.fundo)}</td>
                    <td>{brl(h.esperado)}</td>
                    <td>{brl(h.contado)}</td>
                    <td className={h.diferenca !== 0 ? "danger" : undefined}>
                      {brl(h.diferenca)}
                      {h.justificativa && <small className="sub">{h.justificativa}</small>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <Gaveta aberta={janela !== null} aoFechar={() => setJanela(null)} rotulo="Caixa">
        {janela === "abrir" && <FormAbrir pendente={pendente} erro={aviso} executar={(c) => executar(() => abrirCaixa(c))} fechar={() => setJanela(null)} />}
        {(janela === "suprimento" || janela === "sangria") && (
          <FormMovimento
            tipo={janela}
            disponivel={sessao?.esperado ?? 0}
            pendente={pendente}
            erro={aviso}
            executar={(valor, motivo) =>
              executar(
                () => movimentarCaixa({ tipo: janela, valor, motivo }),
                () => setAviso({ tipo: "ok", texto: `${janela === "suprimento" ? "Suprimento" : "Sangria"} de ${reais(valor)} registrado.` }),
              )
            }
            fechar={() => setJanela(null)}
          />
        )}
        {janela === "fechar" && sessao && (
          <FormFechar
            s={sessao}
            pendente={pendente}
            erro={aviso}
            executar={(contado, justificativa) =>
              executar(
                () => fecharCaixa(contado, justificativa),
                (f) =>
                  f &&
                  setAviso({
                    tipo: "ok",
                    texto: `Caixa fechado. Esperado ${brl(f.esperado)}, contado ${brl(f.contado)}${f.diferenca !== 0 ? `, diferença ${brl(f.diferenca)}` : ", sem diferença"}.`,
                  }),
              )
            }
            fechar={() => setJanela(null)}
          />
        )}
        {janela && typeof janela === "object" && (
          <FormCancelar
            venda={janela.cancelar}
            pendente={pendente}
            erro={aviso}
            executar={(motivo) =>
              executar(
                () => cancelarVenda(janela.cancelar.id, motivo),
                () => setAviso({ tipo: "ok", texto: `Venda nº ${janela.cancelar.numero} cancelada.` }),
              )
            }
            fechar={() => setJanela(null)}
          />
        )}
      </Gaveta>
    </>
  );
}

function Gavetinha({ s }: { s: NonNullable<Situacao["sessao"]> }) {
  const linhas: [string, number, string][] = [
    ["Fundo de troco", s.fundo, "+"],
    ["Vendas em dinheiro", s.dinheiro_vendas, "+"],
    ["Pedidos pagos em dinheiro", s.dinheiro_pedidos, "+"],
    ["Suprimentos", s.suprimentos, "+"],
    ["Sangrias", s.sangrias, "−"],
    ["Despesas pagas com dinheiro do caixa", s.despesas, "−"],
  ];
  return (
    <div className="pdvgaveta">
      {linhas
        .filter(([, v], i) => i === 0 || Number(v) > 0)
        .map(([rotulo, v, sinal]) => (
          <div key={rotulo}>
            <span>{rotulo}</span>
            <b>
              {sinal} {brl(v)}
            </b>
          </div>
        ))}
      <div className="pdvgavetatotal">
        <span>Dinheiro esperado na gaveta</span>
        <b>{brl(s.esperado)}</b>
      </div>
    </div>
  );
}

type FormBase = { pendente: boolean; erro: Aviso; fechar: () => void };

function Cabeca({ eyebrow, titulo, fechar }: { eyebrow: string; titulo: string; fechar: () => void }) {
  return (
    <div className="formtop">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h2>{titulo}</h2>
      </div>
      <button type="button" className="editclient" aria-label="Fechar" onClick={fechar}>
        ✕
      </button>
    </div>
  );
}

function ErroForm({ erro }: { erro: Aviso }) {
  return erro?.tipo === "erro" ? <p className="formerror">{erro.texto}</p> : null;
}

function FormAbrir({ pendente, erro, executar, fechar }: FormBase & { executar: (centavos: number) => void }) {
  const [fundo, setFundo] = useState("");
  const c = centavosDigitados(fundo);
  return (
    <form
      className="clientform"
      onSubmit={(e) => {
        e.preventDefault();
        if (c !== null) executar(c);
      }}
    >
      <Cabeca eyebrow="CAIXA DO BALCÃO" titulo="Abrir caixa" fechar={fechar} />
      <label>
        Fundo de troco (R$)
        <input inputMode="decimal" autoFocus placeholder="0,00" value={fundo} onChange={(e) => setFundo(e.target.value)} />
        <span className="hint">Dinheiro que já está na gaveta para dar troco. Não conta como venda.</span>
      </label>
      <ErroForm erro={erro} />
      <div className="formactions">
        <button type="button" className="editclient" onClick={fechar}>
          Cancelar
        </button>
        <button type="submit" className="primary" disabled={pendente || c === null}>
          {pendente ? "Abrindo…" : "Abrir caixa"}
        </button>
      </div>
    </form>
  );
}

function FormMovimento({
  tipo,
  disponivel,
  pendente,
  erro,
  executar,
  fechar,
}: FormBase & { tipo: "suprimento" | "sangria"; disponivel: number; executar: (centavos: number, motivo: string) => void }) {
  const [valor, setValor] = useState("");
  const [motivo, setMotivo] = useState("");
  const c = centavosDigitados(valor);
  const sangria = tipo === "sangria";
  return (
    <form
      className="clientform"
      onSubmit={(e) => {
        e.preventDefault();
        if (c && motivo.trim()) executar(c, motivo);
      }}
    >
      <Cabeca eyebrow="MOVIMENTAÇÃO DE CAIXA" titulo={sangria ? "Sangria (tirar da gaveta)" : "Suprimento (colocar na gaveta)"} fechar={fechar} />
      <div className="formnote">
        {sangria
          ? `Tira dinheiro da gaveta (ex.: levar ao cofre). Não é despesa. Disponível: ${brl(disponivel)}.`
          : "Coloca dinheiro na gaveta (ex.: reforço de troco). Não é venda."}
      </div>
      <label>
        Valor em dinheiro (R$) *
        <input inputMode="decimal" autoFocus required placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} />
      </label>
      <label>
        Motivo *
        <input required maxLength={300} placeholder={sangria ? "Ex.: levado ao cofre" : "Ex.: troco extra"} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      <ErroForm erro={erro} />
      <div className="formactions">
        <button type="button" className="editclient" onClick={fechar}>
          Cancelar
        </button>
        <button type="submit" className="primary" disabled={pendente || !c || !motivo.trim()}>
          {pendente ? "Registrando…" : "Confirmar"}
        </button>
      </div>
    </form>
  );
}

function FormFechar({
  s,
  pendente,
  erro,
  executar,
  fechar,
}: FormBase & { s: NonNullable<Situacao["sessao"]>; executar: (centavos: number, justificativa: string) => void }) {
  const [contado, setContado] = useState("");
  const [justificativa, setJustificativa] = useState("");
  const c = contado.trim() ? centavosDigitados(contado) : null;
  const diferenca = c === null ? null : c - Math.round(Number(s.esperado) * 100);
  const precisaMotivo = diferenca !== null && diferenca !== 0;
  return (
    <form
      className="clientform"
      onSubmit={(e) => {
        e.preventDefault();
        if (c !== null && (!precisaMotivo || justificativa.trim())) executar(c, justificativa);
      }}
    >
      <Cabeca eyebrow={`CAIXA Nº ${s.numero}`} titulo="Fechar caixa" fechar={fechar} />
      <Gavetinha s={s} />
      <p className="hint">
        Vendas da sessão: {s.vendas} · total {brl(s.vendido)}. Pix e cartão não entram na gaveta.
      </p>
      <label>
        Dinheiro contado na gaveta (R$) *
        <input inputMode="decimal" autoFocus required placeholder="0,00" value={contado} onChange={(e) => setContado(e.target.value)} />
      </label>
      {diferenca !== null && (
        <div className={`formnote ${diferenca !== 0 ? "pdvdif" : ""}`}>
          {diferenca === 0
            ? "Sem diferença. Pode fechar."
            : `Diferença de ${reais(diferenca)} (${diferenca > 0 ? "sobrou" : "faltou"} dinheiro). Explique o motivo para fechar.`}
        </div>
      )}
      {precisaMotivo && (
        <label>
          Motivo da diferença *
          <textarea rows={3} maxLength={500} required value={justificativa} onChange={(e) => setJustificativa(e.target.value)} />
        </label>
      )}
      <ErroForm erro={erro} />
      <div className="formactions">
        <button type="button" className="editclient" onClick={fechar}>
          Voltar
        </button>
        <button type="submit" className="primary" disabled={pendente || c === null || (precisaMotivo && !justificativa.trim())}>
          {pendente ? "Fechando…" : "Fechar caixa"}
        </button>
      </div>
    </form>
  );
}

function FormCancelar({ venda, pendente, erro, executar, fechar }: FormBase & { venda: VendaLista; executar: (motivo: string) => void }) {
  const [motivo, setMotivo] = useState("");
  return (
    <form
      className="clientform"
      onSubmit={(e) => {
        e.preventDefault();
        if (motivo.trim()) executar(motivo);
      }}
    >
      <Cabeca eyebrow="VENDA RÁPIDA" titulo={`Cancelar venda nº ${venda.numero}`} fechar={fechar} />
      <div className="formnote">
        {venda.cliente_nome} · {brl(venda.total)}. A venda sai do vendido e do caixa
        {venda.pagamentos.some((p) => p.meio === "dinheiro") ? "; devolva o dinheiro ao cliente" : ""}. O registro fica guardado com o motivo.
      </div>
      <label>
        Motivo *
        <input autoFocus required maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
      </label>
      <ErroForm erro={erro} />
      <div className="formactions">
        <button type="button" className="editclient" onClick={fechar}>
          Voltar
        </button>
        <button type="submit" className="primary" disabled={pendente || !motivo.trim()}>
          {pendente ? "Cancelando…" : "Cancelar venda"}
        </button>
      </div>
    </form>
  );
}
