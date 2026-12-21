"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Gaveta } from "@/components/Gaveta";
import { Metricas, type Metrica } from "@/components/Metricas";
import { reais } from "@/lib/orcamento/numeros";
import { centavos, dataBR, textoBase } from "@/lib/orcamento/textos";
import { FORMAS_CONTA, ROTULO_STATUS_COMPRA, type StatusCompra, compraAtrasada, dataHoraBR } from "@/lib/pedidos/textos";
import { linkArquivo } from "../pedidos/actions";
import { type Resposta, atualizarCompra, marcarContaPaga, mensagemFornecedor, mudarStatusCompra, reabrirConta } from "./actions";

export type CompraLinha = {
  id: string;
  pedido_id: string;
  pedido_numero: string;
  cliente_nome: string;
  fornecedor_nome: string;
  fornecedor_whatsapp: string | null;
  status: StatusCompra;
  enviado_em: string | null;
  prometido_para: string | null;
  chegou_em: string | null;
  problema: string | null;
  observacoes: string | null;
  criado_em: string;
  itens: { id: string; descricao: string; medidas: string | null; quantidade: number; base: number | null; unidade: string | null; tipo: string }[];
  artes: { id: string; nome: string; prova_aprovada: boolean }[];
  // Só para o dono:
  valor?: number | null;
  conta?: { id: string; valor: number | null; situacao: string; pago_em: string | null; forma: string | null } | null;
};

const ROTULO_TIPO: Record<string, string> = { produto: "Produto", adicional: "Adicional", aplicacao: "Aplicação" };

export function ListaTerceirizados({ linhas, hoje, dono, abrir }: { linhas: CompraLinha[]; hoje: string; dono: boolean; abrir: string | null }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState(abrir ? "" : "abertos");
  const [aberta, setAberta] = useState<string | null>(abrir);
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const atrasada = (c: CompraLinha) => compraAtrasada(c.status, c.prometido_para, hoje);
  const filtradas = linhas.filter((c) => {
    if (termo && !c.fornecedor_nome.toLocaleLowerCase("pt-BR").includes(termo) && !c.pedido_numero.includes(termo) && !c.cliente_nome.toLocaleLowerCase("pt-BR").includes(termo)) return false;
    if (filtro === "abertos") return ["a_enviar", "enviado", "problema"].includes(c.status);
    if (filtro === "atrasados") return atrasada(c);
    return !filtro || c.status === filtro;
  });
  const contasAbertas = linhas.filter((c) => c.conta?.situacao === "aberta");
  const metricas: Metrica[] = [
    { titulo: "A enviar", valor: linhas.filter((c) => c.status === "a_enviar").length, descricao: "Pedir ao fornecedor", icone: "Terceirizados", tint: "#fff0df", tone: "#a65b13" },
    { titulo: "Enviados", valor: linhas.filter((c) => c.status === "enviado").length, descricao: "Aguardando chegar", icone: "Atendimento", tint: "#e9e4fa", tone: "#7050aa" },
    { titulo: "Atrasados", valor: linhas.filter(atrasada).length, descricao: "Passou da data prometida", icone: "Produção", tint: "#ffe4e6", tone: "#b42335" },
    dono
      ? {
          titulo: "A pagar",
          valor: contasAbertas.length,
          descricao: reais(contasAbertas.reduce((s, c) => s + (c.conta?.valor ? centavos(c.conta.valor) : 0n), 0n)),
          icone: "Financeiro",
          tint: "#f9e2ee",
          tone: "#b91d60",
        }
      : { titulo: "Com problema", valor: linhas.filter((c) => c.status === "problema").length, descricao: "Precisa de atenção", icone: "Financeiro", tint: "#f9e2ee", tone: "#b91d60" },
  ];
  const selecionada = linhas.find((c) => c.id === aberta) ?? null;

  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">OPERAÇÃO / COMPRAS DE FORNECEDOR</span>
          <h1>Terceirizados</h1>
          <p>O que foi pedido a cada fornecedor, quando chega e o que está atrasado.</p>
        </div>
        <Link className="primary" href="/pedidos">
          Pedidos →
        </Link>
      </div>
      <Metricas itens={metricas} />
      <section className="surface clienttable">
        <div className="clienttools">
          <h2>Pedidos ao fornecedor</h2>
          <input aria-label="Buscar" placeholder="Buscar por fornecedor, pedido ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select aria-label="Filtrar" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="abertos">Em aberto</option>
            <option value="atrasados">Atrasados</option>
            {(Object.keys(ROTULO_STATUS_COMPRA) as StatusCompra[]).map((s) => (
              <option key={s} value={s}>
                {ROTULO_STATUS_COMPRA[s]}
              </option>
            ))}
            <option value="">Todos</option>
          </select>
        </div>
        <div className="tablewrap">
          <table className="ctable">
            <thead>
              <tr>
                <th>Fornecedor</th>
                <th>Pedido</th>
                <th>Itens</th>
                <th>Prometido para</th>
                <th>Situação</th>
                {dono && <th>Valor</th>}
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((c) => (
                <tr key={c.id}>
                  <td>
                    <strong>{c.fornecedor_nome}</strong>
                  </td>
                  <td>
                    <Link href={`/pedidos/${c.pedido_id}`}>
                      <strong>{c.pedido_numero}</strong>
                    </Link>
                    <small className="sub">{c.cliente_nome}</small>
                  </td>
                  <td>{[...new Set(c.itens.map((i) => i.descricao))].join(", ")}</td>
                  <td className={atrasada(c) ? "atrasado" : undefined}>
                    {c.prometido_para ? dataBR(c.prometido_para) : <small className="sub">—</small>}
                    {atrasada(c) && <small className="sub">Atrasado</small>}
                  </td>
                  <td>
                    <span className={`etapapill ${c.status}`}>{ROTULO_STATUS_COMPRA[c.status]}</span>
                  </td>
                  {dono && <td>{c.valor === null || c.valor === undefined ? "—" : reais(centavos(c.valor))}</td>}
                  <td>
                    <button type="button" className="editclient" onClick={() => setAberta(c.id)}>
                      Abrir
                    </button>
                  </td>
                </tr>
              ))}
              {filtradas.length === 0 && (
                <tr>
                  <td colSpan={dono ? 7 : 6}>
                    {linhas.length ? "Nada neste filtro." : "Nenhum pedido ao fornecedor ainda. Eles nascem quando um pedido tem item terceirizado."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="clientfoot">
          {filtradas.length} de {linhas.length} pedidos ao fornecedor
        </div>
      </section>

      <Gaveta aberta={selecionada !== null} aoFechar={() => setAberta(null)} rotulo="Pedido ao fornecedor">
        {selecionada && <DetalheCompra key={`${selecionada.id}-${selecionada.status}-${selecionada.conta?.situacao}`} c={selecionada} dono={dono} hoje={hoje} aoFechar={() => setAberta(null)} />}
      </Gaveta>
    </>
  );
}

function DetalheCompra({ c, dono, hoje, aoFechar }: { c: CompraLinha; dono: boolean; hoje: string; aoFechar: () => void }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [aviso, setAviso] = useState<{ tipo: "erro" | "ok"; texto: string } | null>(null);
  const [prometido, setPrometido] = useState(c.prometido_para ?? "");
  const [observacoes, setObservacoes] = useState(c.observacoes ?? "");
  const [pagoEm, setPagoEm] = useState(hoje);
  const [forma, setForma] = useState("pix");
  const [textoManual, setTextoManual] = useState<string | null>(null);
  const fechada = c.status === "chegou" || c.status === "cancelado";

  function executar(acao: () => Promise<Resposta>, sucesso: string) {
    setAviso(null);
    iniciar(async () => {
      const r = await acao();
      if (!r.ok) setAviso({ tipo: "erro", texto: r.erro });
      else {
        setAviso({ tipo: "ok", texto: sucesso });
        router.refresh();
      }
    });
  }

  function whatsapp() {
    setAviso(null);
    const janela = window.open("", "_blank");
    iniciar(async () => {
      const r = await mensagemFornecedor(c.id);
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
      router.refresh();
    });
  }

  async function link(arteId: string, modo: "fornecedor" | "baixar") {
    setAviso(null);
    if (modo === "baixar") {
      const janela = window.open("", "_blank");
      const r = await linkArquivo(arteId, "baixar");
      if (!r.ok) {
        janela?.close();
        setAviso({ tipo: "erro", texto: r.erro });
      } else if (janela) janela.location.href = r.url;
      return;
    }
    const r = await linkArquivo(arteId, "fornecedor");
    if (!r.ok) return setAviso({ tipo: "erro", texto: r.erro });
    await navigator.clipboard?.writeText(r.url);
    setAviso({ tipo: "ok", texto: `Link copiado. Vale até ${dataHoraBR(r.validoAte)}.` });
  }

  return (
    <div className="clientform">
      <div className="formtop">
        <div>
          <span className="eyebrow">PEDIDO {c.pedido_numero} / FORNECEDOR</span>
          <h2>{c.fornecedor_nome}</h2>
        </div>
        <button type="button" className="editclient" aria-label="Fechar" onClick={aoFechar}>
          ✕
        </button>
      </div>
      {aviso && <div className={`alert ${aviso.tipo === "erro" ? "alert-erro" : "alert-ok"}`}>{aviso.texto}</div>}
      <div className="formnote">
        <span className={`etapapill ${c.status}`}>{ROTULO_STATUS_COMPRA[c.status]}</span> Cliente: {c.cliente_nome}
        {c.enviado_em ? ` · enviado em ${dataHoraBR(c.enviado_em)}` : ""}
        {c.chegou_em ? ` · chegou em ${dataHoraBR(c.chegou_em)}` : ""}
        {c.problema ? ` · Problema: ${c.problema}` : ""}
      </div>

      <h3>Itens</h3>
      {c.itens.map((i) => (
        <div key={i.id} className="plinha">
          <div>
            <strong>{i.descricao}</strong>
            <small>
              {[i.medidas, i.base !== null && i.unidade && i.unidade !== "unidade" ? textoBase(i.base, i.unidade) : null].filter(Boolean).join(" · ")}
            </small>
          </div>
          <span className="qstatuspill">{ROTULO_TIPO[i.tipo] ?? i.tipo}</span>
        </div>
      ))}

      <h3>Artes do pedido</h3>
      {c.artes.length === 0 && <p className="hint">Nenhuma arte no pedido. Envie em Pedidos → {c.pedido_numero}.</p>}
      {c.artes.map((a) => (
        <div key={a.id} className="plinha">
          <div>
            <strong style={{ wordBreak: "break-all" }}>{a.nome}</strong>
            {a.prova_aprovada && <span className="pprova">✓ Prova aprovada</span>}
          </div>
          <div className="acoes">
            <button type="button" className="editclient" onClick={() => link(a.id, "fornecedor")}>
              Copiar link (7 dias)
            </button>
            <button type="button" className="editclient" onClick={() => link(a.id, "baixar")}>
              Baixar arquivo
            </button>
          </div>
        </div>
      ))}

      {!fechada && (
        <>
          <h3>Situação</h3>
          <button type="button" className="primary" disabled={pendente} onClick={whatsapp}>
            {c.status === "a_enviar" ? "Enviar ao fornecedor pelo WhatsApp" : "Abrir WhatsApp do fornecedor de novo"}
          </button>
          <small className="hint">A mensagem leva medidas, quantidades e o link das artes (7 dias), sem valores.</small>
          <div className="qstatus">
            {c.status === "a_enviar" && (
              <button type="button" className="editclient" disabled={pendente} onClick={() => executar(() => mudarStatusCompra(c.id, "enviado"), "Marcado como enviado.")}>
                Já enviei
              </button>
            )}
            {c.status !== "a_enviar" && (
              <button type="button" className="editclient" disabled={pendente} onClick={() => executar(() => mudarStatusCompra(c.id, "chegou"), "Marcado como chegou.")}>
                Chegou
              </button>
            )}
            <button
              type="button"
              className="editclient"
              disabled={pendente}
              onClick={() => {
                const t = prompt("Qual o problema?");
                if (t?.trim()) executar(() => mudarStatusCompra(c.id, "problema", t), "Problema registrado.");
              }}
            >
              Com problema
            </button>
            <button
              type="button"
              className="editclient"
              disabled={pendente}
              onClick={() => confirm("Cancelar este pedido ao fornecedor?") && executar(() => mudarStatusCompra(c.id, "cancelado"), "Pedido ao fornecedor cancelado.")}
            >
              Cancelar
            </button>
          </div>
          <label>
            Prometido para
            <input type="date" value={prometido} onChange={(e) => setPrometido(e.target.value)} />
          </label>
          <label>
            Observações
            <textarea rows={2} maxLength={1000} value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
          </label>
          {(prometido !== (c.prometido_para ?? "") || observacoes !== (c.observacoes ?? "")) && (
            <button
              type="button"
              className="editclient"
              disabled={pendente}
              onClick={() => executar(() => atualizarCompra(c.id, { prometido_para: prometido, observacoes }), "Salvo.")}
            >
              Salvar data e observações
            </button>
          )}
        </>
      )}

      {dono && (
        <div className="qprivate">
          <small>EXCLUSIVO DOS DONOS · CONTA A PAGAR</small>
          <p>
            Valor <b>{c.conta?.valor === null || c.conta?.valor === undefined ? "custo não informado" : reais(centavos(c.conta.valor))}</b>
          </p>
          <p>
            Situação <b>{c.conta ? (c.conta.situacao === "paga" ? `Paga em ${dataBR(c.conta.pago_em!)}` : c.conta.situacao === "aberta" ? "Em aberto" : "Cancelada") : "—"}</b>
          </p>
          {c.conta?.situacao === "aberta" && c.conta.valor !== null && (
            <>
              <div className="qfields">
                <label>
                  Pago em
                  <input type="date" max={hoje} value={pagoEm} onChange={(e) => setPagoEm(e.target.value)} />
                </label>
                <label>
                  Forma
                  <select value={forma} onChange={(e) => setForma(e.target.value)}>
                    {FORMAS_CONTA.map((f) => (
                      <option key={f.valor} value={f.valor}>
                        {f.rotulo}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <button type="button" className="primary" disabled={pendente} onClick={() => executar(() => marcarContaPaga(c.conta!.id, pagoEm, forma), "Conta marcada como paga.")}>
                Marcar como paga
              </button>
            </>
          )}
          {c.conta?.situacao === "paga" && (
            <button type="button" className="editclient" disabled={pendente} onClick={() => confirm("Desfazer o pagamento desta conta?") && executar(() => reabrirConta(c.conta!.id), "Conta reaberta.")}>
              Desfazer pagamento
            </button>
          )}
          {c.conta?.situacao === "aberta" && (
            <small className="hint">
              Frete ou valor diferente do previsto? Ajuste em <Link href="/financeiro/contas">Financeiro → Contas a pagar</Link> (“Frete / ajuste”).
            </small>
          )}
        </div>
      )}

      {textoManual !== null && (
        <>
          <div className="formnote">O fornecedor não tem WhatsApp válido cadastrado. Copie o texto e envie pela conversa.</div>
          <textarea rows={10} readOnly value={textoManual} />
          <button type="button" className="primary" onClick={() => navigator.clipboard?.writeText(textoManual)}>
            Copiar texto
          </button>
        </>
      )}
      <Link className="hint" href={`/pedidos/${c.pedido_id}`}>
        Abrir o pedido {c.pedido_numero} →
      </Link>
    </div>
  );
}
