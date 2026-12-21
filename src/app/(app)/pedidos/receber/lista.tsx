"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { brl } from "@/lib/financeiro/textos";
import { dataBR } from "@/lib/orcamento/textos";
import { type EtapaPedido, ROTULO_ETAPA } from "@/lib/pedidos/textos";
import { definirVencimento, mensagemCobranca } from "../../financeiro/actions";

export type Parcela = {
  parcela_id: string;
  pedido_id: string;
  numero: string;
  cliente_nome: string;
  cliente_whatsapp: string | null;
  etapa: EtapaPedido;
  descricao: string;
  valor: number;
  saldo: number;
  vence_em: string | null;
  vencimento_manual: boolean;
  atrasado: boolean;
  dias_atraso: number;
};

export function ListaReceber({ parcelas, dono, hoje, filtroInicial }: { parcelas: Parcela[]; dono: boolean; hoje: string; filtroInicial: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [filtro, setFiltro] = useState(filtroInicial);
  const [busca, setBusca] = useState("");
  const [aviso, setAviso] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);
  const [manual, setManual] = useState<string | null>(null);
  const termo = busca.trim().toLocaleLowerCase("pt-BR");
  const lista = parcelas.filter((p) => {
    if (termo && !p.cliente_nome.toLocaleLowerCase("pt-BR").includes(termo) && !p.numero.includes(termo)) return false;
    if (filtro === "atrasados") return p.atrasado;
    if (filtro === "semana") return p.vence_em !== null && !p.atrasado && p.vence_em <= somar(hoje, 7);
    if (filtro === "sem_data") return p.vence_em === null;
    return true;
  });
  const soma = (xs: Parcela[]) => xs.reduce((s, p) => s + Number(p.saldo), 0);
  const atrasadas = parcelas.filter((p) => p.atrasado);

  function cobrar(p: Parcela) {
    setAviso(null);
    setManual(null);
    const janela = window.open("", "_blank");
    iniciar(async () => {
      const r = await mensagemCobranca(p.parcela_id);
      if (!r.ok) {
        janela?.close();
        setAviso({ tipo: "erro", texto: r.erro });
        return;
      }
      if (r.url && janela) janela.location.href = r.url;
      else {
        janela?.close();
        setManual(r.texto);
        setAviso({ tipo: "erro", texto: `${p.cliente_nome} não tem WhatsApp válido no cadastro. Copie a mensagem abaixo.` });
      }
    });
  }

  function mudarVencimento(p: Parcela, valor: string) {
    setAviso(null);
    iniciar(async () => {
      const r = await definirVencimento(p.parcela_id, valor);
      setAviso(r.ok ? { tipo: "ok", texto: "Vencimento atualizado." } : { tipo: "erro", texto: r.erro });
      router.refresh();
    });
  }

  return (
    <>
      <div className="fcards">
        <div className="fcard">
          <small>A receber</small>
          <strong>{brl(soma(parcelas))}</strong>
          <span>{parcelas.length} parcela(s), inclui o atrasado</span>
        </div>
        <div className={`fcard ${atrasadas.length ? "perigo" : ""}`}>
          <small>Atrasado</small>
          <strong>{brl(soma(atrasadas))}</strong>
          <span>{atrasadas.length} parcela(s) vencida(s)</span>
        </div>
        <div className="fcard">
          <small>Vence nesta semana</small>
          <strong>{brl(soma(parcelas.filter((p) => p.vence_em !== null && !p.atrasado && p.vence_em <= somar(hoje, 7))))}</strong>
          <span>Até {dataBR(somar(hoje, 7))}</span>
        </div>
        <div className="fcard">
          <small>Sem data</small>
          <strong>{brl(soma(parcelas.filter((p) => p.vence_em === null)))}</strong>
          <span>Restante de pedidos ainda sem entrega prevista</span>
        </div>
      </div>
      {aviso && (
        <p className={aviso.tipo === "ok" ? "alert alert-ok" : "alert"} role={aviso.tipo === "ok" ? "status" : "alert"}>
          {aviso.texto}
        </p>
      )}
      {manual && <textarea readOnly className="surface" style={{ width: "100%", marginBottom: 14 }} rows={3} value={manual} aria-label="Mensagem de cobrança" />}
      <section className="surface clienttable">
        <div className="clienttools">
          <h2>Parcelas em aberto</h2>
          <input aria-label="Buscar" placeholder="Buscar por cliente ou pedido" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select aria-label="Filtrar" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="todos">Todas</option>
            <option value="atrasados">Atrasadas</option>
            <option value="semana">Vencem nesta semana</option>
            <option value="sem_data">Sem data</option>
          </select>
        </div>
        <div className="tablewrap">
          <table className="ctable">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Pedido</th>
                <th>Parcela</th>
                <th>Vence</th>
                <th>Falta</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((p) => (
                <tr key={p.parcela_id}>
                  <td>
                    <strong>{p.cliente_nome}</strong>
                  </td>
                  <td>
                    <Link href={`/pedidos/${p.pedido_id}`}>
                      <strong>{p.numero}</strong>
                    </Link>
                    <small className="sub">{ROTULO_ETAPA[p.etapa]}</small>
                  </td>
                  <td>
                    {p.descricao}
                    <small className="sub">de {brl(p.valor)}</small>
                  </td>
                  <td className={p.atrasado ? "atrasado" : undefined}>
                    {dono ? (
                      <input
                        type="date"
                        aria-label={`Vencimento de ${p.descricao} do pedido ${p.numero}`}
                        defaultValue={p.vence_em ?? ""}
                        disabled={pendente}
                        onBlur={(e) => e.target.value !== (p.vence_em ?? "") && mudarVencimento(p, e.target.value)}
                        style={{ border: "1px solid #e6dce7", borderRadius: 8, padding: 6, font: "inherit", maxWidth: 150 }}
                      />
                    ) : p.vence_em ? (
                      dataBR(p.vence_em)
                    ) : (
                      "—"
                    )}
                    {p.atrasado && <small className="sub">{p.dias_atraso} dia(s) de atraso</small>}
                    {p.vencimento_manual && !p.atrasado && <small className="sub">combinado</small>}
                  </td>
                  <td className="fvalor">{brl(p.saldo)}</td>
                  <td>
                    <button type="button" className="editclient" disabled={pendente} onClick={() => cobrar(p)}>
                      Cobrar no WhatsApp
                    </button>
                  </td>
                </tr>
              ))}
              {lista.length === 0 && (
                <tr>
                  <td colSpan={6}>{parcelas.length ? "Nada neste filtro." : "Ninguém devendo. 🎉"}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {dono && <p className="hint" style={{ padding: "0 20px 16px" }}>Fiado ou crediário de empresa: mude o vencimento na própria linha (ex.: empresa paga em 30 dias).</p>}
      </section>
    </>
  );
}

function somar(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
