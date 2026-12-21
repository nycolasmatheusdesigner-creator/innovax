"use client";

import Link from "next/link";
import { useState } from "react";
import { Metricas, type Metrica } from "@/components/Metricas";
import { reais } from "@/lib/orcamento/numeros";
import { centavos, dataBR } from "@/lib/orcamento/textos";
import { ETAPAS, type EtapaPedido, ROTULO_ETAPA, pedidoAtrasado } from "@/lib/pedidos/textos";
import type { LinhaPedido } from "./dados";

const ativo = (p: LinhaPedido) => p.etapa !== "entregue" && p.etapa !== "cancelado";

export function ListaPedidos({ linhas, hoje }: { linhas: LinhaPedido[]; hoje: string }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("ativos");
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const atrasado = (p: LinhaPedido) => pedidoAtrasado(p.etapa, p.data_prevista, hoje);
  const semEntrada = (p: LinhaPedido) => ativo(p) && !p.entrada_paga;
  const filtradas = linhas.filter((p) => {
    if (termo && !p.numero.includes(termo) && !p.orcamento_numero.includes(termo) && !p.cliente_nome.toLocaleLowerCase("pt-BR").includes(termo)) return false;
    if (filtro === "ativos") return ativo(p);
    if (filtro === "atrasados") return atrasado(p);
    if (filtro === "sem_entrada") return semEntrada(p);
    return !filtro || p.etapa === filtro;
  });
  const ativos = linhas.filter(ativo);
  const falta = (p: LinhaPedido) => centavos(p.total) - centavos(p.pago);
  const metricas: Metrica[] = [
    { titulo: "Em andamento", valor: ativos.length, descricao: reais(ativos.reduce((s, p) => s + centavos(p.total), 0n)), icone: "Pedidos", tint: "#f9e2ee", tone: "#b91d60" },
    { titulo: "Prontos", valor: linhas.filter((p) => p.etapa === "pronto" || p.etapa === "instalacao").length, descricao: "Para retirar ou instalar", icone: "Produção", tint: "#e1f2ec", tone: "#24734d" },
    { titulo: "Entrega hoje / atrasados", valor: linhas.filter((p) => ativo(p) && p.data_prevista && p.data_prevista <= hoje).length, descricao: `${linhas.filter(atrasado).length} atrasado(s)`, icone: "Terceirizados", tint: "#ffe4e6", tone: "#b42335" },
    { titulo: "Entrada não paga", valor: linhas.filter(semEntrada).length, descricao: reais(ativos.reduce((s, p) => s + falta(p), 0n)) + " a receber", icone: "Financeiro", tint: "#fff0df", tone: "#a65b13" },
  ];

  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">OPERAÇÃO / ORDENS DE SERVIÇO</span>
          <h1>Pedidos</h1>
          <p>Orçamentos aprovados viram pedidos aqui: etapas, artes, pagamentos e prazos.</p>
        </div>
        <div className="hero-actions">
          <Link className="ghost" href="/pedidos/receber">
            A receber →
          </Link>
          <Link className="primary" href="/orcamentos">
            Orçamentos →
          </Link>
        </div>
      </div>
      <Metricas itens={metricas} />
      <section className="surface clienttable">
        <div className="clienttools">
          <h2>Pedidos</h2>
          <input aria-label="Buscar pedido" placeholder="Buscar por número ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select aria-label="Filtrar pedidos" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="ativos">Em andamento</option>
            <option value="atrasados">Atrasados</option>
            <option value="sem_entrada">Entrada não paga</option>
            {[...ETAPAS, "cancelado" as EtapaPedido].map((e) => (
              <option key={e} value={e}>
                {ROTULO_ETAPA[e]}
              </option>
            ))}
            <option value="">Todos</option>
          </select>
        </div>
        <div className="tablewrap">
          <table className="ctable">
            <thead>
              <tr>
                <th>Pedido</th>
                <th>Cliente</th>
                <th>Etapa</th>
                <th>Previsão</th>
                <th>Total</th>
                <th>Falta receber</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((p) => (
                <tr key={p.id}>
                  <td>
                    <strong>{p.numero}</strong>
                    <small className="sub">Orç. {p.orcamento_numero}</small>
                  </td>
                  <td>
                    <strong>{p.cliente_nome}</strong>
                  </td>
                  <td>
                    <span className={`etapapill ${p.etapa}`}>{ROTULO_ETAPA[p.etapa]}</span>
                    {semEntrada(p) && <span className="qstatuspill pendente">Entrada pendente</span>}
                  </td>
                  <td className={atrasado(p) ? "atrasado" : undefined}>
                    {p.data_prevista ? dataBR(p.data_prevista) : <small className="sub">A definir</small>}
                    {atrasado(p) && <small className="sub">Atrasado</small>}
                  </td>
                  <td>{reais(centavos(p.total))}</td>
                  <td>{falta(p) > 0n ? reais(falta(p)) : <span className="ok">Pago</span>}</td>
                  <td>
                    <Link className="editclient" href={`/pedidos/${p.id}`}>
                      Abrir
                    </Link>
                  </td>
                </tr>
              ))}
              {filtradas.length === 0 && (
                <tr>
                  <td colSpan={7}>{linhas.length ? "Nenhum pedido neste filtro." : "Nenhum pedido ainda. Eles nascem quando o cliente aprova um orçamento."}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="clientfoot">
          {filtradas.length} de {linhas.length} pedidos
        </div>
      </section>
    </>
  );
}
