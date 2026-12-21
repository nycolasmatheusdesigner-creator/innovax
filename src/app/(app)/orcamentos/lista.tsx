"use client";

import Link from "next/link";
import { useState } from "react";
import { Metricas, type Metrica } from "@/components/Metricas";
import { reais } from "@/lib/orcamento/numeros";
import { ROTULO_SITUACAO, type Situacao, centavos, dataBR } from "@/lib/orcamento/textos";

export type LinhaLista = {
  id: string;
  numero: string;
  cliente_nome: string;
  tabela_nome: string;
  situacao: Situacao;
  emissao: string;
  validade_ate: string;
  total: number;
  desconto_pendente: boolean;
};

export function ListaOrcamentos({ linhas, mesAtual }: { linhas: LinhaLista[]; mesAtual: string }) {
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("");
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const filtradas = linhas.filter(
    (o) =>
      (!termo || o.numero.includes(termo) || o.cliente_nome.toLocaleLowerCase("pt-BR").includes(termo)) &&
      (!filtro || (filtro === "pendente" ? o.desconto_pendente : o.situacao === filtro)),
  );
  const abertos = linhas.filter((o) => o.situacao === "rascunho" || o.situacao === "enviado");
  const aprovadosMes = linhas.filter((o) => o.situacao === "aprovado" && o.emissao.startsWith(mesAtual));
  const metricas: Metrica[] = [
    { titulo: "Em aberto", valor: abertos.length, descricao: reais(abertos.reduce((s, o) => s + centavos(o.total), 0n)), icone: "Orçamentos", tint: "#f9e2ee", tone: "#b91d60" },
    { titulo: "Enviados", valor: linhas.filter((o) => o.situacao === "enviado").length, descricao: "Aguardando o cliente", icone: "Atendimento", tint: "#e9e4fa", tone: "#7050aa" },
    { titulo: "Aprovados no mês", valor: aprovadosMes.length, descricao: reais(aprovadosMes.reduce((s, o) => s + centavos(o.total), 0n)), icone: "Pedidos", tint: "#e1f2ec", tone: "#24734d" },
    { titulo: "Aguardando liberação", valor: linhas.filter((o) => o.desconto_pendente).length, descricao: "Desconto para o dono liberar", icone: "Financeiro", tint: "#fff0df", tone: "#a65b13" },
  ];

  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">COMERCIAL / PROPOSTAS</span>
          <h1>Orçamentos</h1>
          <p>Acompanhe propostas, situação e validade.</p>
        </div>
        <Link className="primary" href="/orcamentos/novo">
          + Novo orçamento
        </Link>
      </div>
      <Metricas itens={metricas} />
      <section className="surface clienttable">
        <div className="clienttools">
          <h2>Propostas</h2>
          <input aria-label="Buscar orçamento" placeholder="Buscar por número ou cliente" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select aria-label="Filtrar por situação" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="">Todas as situações</option>
            {(Object.keys(ROTULO_SITUACAO) as Situacao[]).map((s) => (
              <option key={s} value={s}>
                {ROTULO_SITUACAO[s]}
              </option>
            ))}
            <option value="pendente">Aguardando liberação</option>
          </select>
        </div>
        <div className="tablewrap">
          <table className="ctable">
            <thead>
              <tr>
                <th>Número</th>
                <th>Cliente</th>
                <th>Emissão</th>
                <th>Validade</th>
                <th>Situação</th>
                <th>Total</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtradas.map((o) => (
                <tr key={o.id}>
                  <td>
                    <strong>{o.numero}</strong>
                  </td>
                  <td>
                    <div className="clientname">
                      <div>
                        <strong>{o.cliente_nome}</strong>
                        <small>{o.tabela_nome}</small>
                      </div>
                    </div>
                  </td>
                  <td>{dataBR(o.emissao)}</td>
                  <td>{dataBR(o.validade_ate)}</td>
                  <td>
                    <span className={`qstatuspill ${o.situacao}`}>{ROTULO_SITUACAO[o.situacao]}</span>
                    {o.desconto_pendente && <span className="qstatuspill pendente"> Desconto a liberar</span>}
                  </td>
                  <td>{reais(centavos(o.total))}</td>
                  <td>
                    <Link className="editclient" href={`/orcamentos/${o.id}`}>
                      Abrir
                    </Link>
                  </td>
                </tr>
              ))}
              {filtradas.length === 0 && (
                <tr>
                  <td colSpan={7}>{linhas.length ? "Nenhum orçamento encontrado." : "Nenhum orçamento ainda. Crie o primeiro em “Novo orçamento”."}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="clientfoot">
          {filtradas.length} de {linhas.length} orçamentos
        </div>
      </section>
    </>
  );
}
