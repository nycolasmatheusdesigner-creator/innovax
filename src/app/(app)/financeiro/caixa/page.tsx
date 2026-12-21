import type { Metadata } from "next";
import Link from "next/link";
import { exigirDono } from "@/lib/auth";
import { ROTULO_FORMA, ROTULO_MOVIMENTO, brl } from "@/lib/financeiro/textos";
import { dataBR, hojeBahia } from "@/lib/orcamento/textos";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { AbasFinanceiro } from "../abas";

export const metadata: Metadata = { title: "Caixa do dia" };

type Mov = { tipo: string; id: string; data: string; descricao: string; detalhe: string | null; forma: string; valor: number; taxa: number; pedido_id: string | null; quem: string | null };

function outroDia(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export default async function PaginaCaixa({ searchParams }: PageProps<"/financeiro/caixa">) {
  await exigirDono();
  const { data: dataParam } = await searchParams;
  const hoje = hojeBahia();
  const dia = typeof dataParam === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dataParam) && !Number.isNaN(Date.parse(dataParam)) ? dataParam : hoje;
  const admin = criarClienteAdmin();
  const [{ data }, { data: sessoes }, { data: usuarios }] = await Promise.all([
    admin.rpc("movimentos_caixa", { p_inicio: dia, p_fim: dia }),
    // Caixas do balcão abertos neste dia (horário da Bahia, UTC−3).
    admin
      .from("caixa_sessoes")
      .select("id, numero, aberto_em, aberto_por, fundo, fechado_em, fechado_por, esperado, contado, diferenca, justificativa")
      .gte("aberto_em", `${dia}T00:00:00-03:00`)
      .lt("aberto_em", `${outroDia(dia, 1)}T00:00:00-03:00`)
      .order("aberto_em"),
    admin.from("usuarios").select("id, nome"),
  ]);
  const nome = new Map((usuarios ?? []).map((u) => [u.id as string, u.nome as string]));
  const horaBR = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Bahia" });
  const movs = ((data ?? []) as Mov[]).sort((a, b) => (a.tipo === "recebimento" ? 0 : 1) - (b.tipo === "recebimento" ? 0 : 1));

  const formas = new Map<string, { entrou: number; taxa: number; saiu: number }>();
  for (const m of movs) {
    const chave = m.forma === "cartao" ? "credito" : m.forma;
    const f = formas.get(chave) ?? { entrou: 0, taxa: 0, saiu: 0 };
    if (m.tipo === "recebimento") {
      f.entrou += Number(m.valor);
      f.taxa += Number(m.taxa);
    } else f.saiu += Number(m.valor);
    formas.set(chave, f);
  }
  const entrou = movs.filter((m) => m.tipo === "recebimento").reduce((s, m) => s + Number(m.valor) - Number(m.taxa), 0);
  const saiu = movs.filter((m) => m.tipo !== "recebimento").reduce((s, m) => s + Number(m.valor), 0);
  const dinheiro = formas.get("dinheiro");

  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">FINANCEIRO / SOMENTE DONOS</span>
          <h1>Caixa do dia</h1>
          <p>Tudo o que entrou e saiu em {dataBR(dia)}, separado por forma de pagamento.</p>
        </div>
        <form className="fmes" action="/financeiro/caixa">
          <Link href={`/financeiro/caixa?data=${outroDia(dia, -1)}`} aria-label="Dia anterior">
            ←
          </Link>
          <input type="date" name="data" defaultValue={dia} max={hoje} aria-label="Escolher o dia" style={{ borderRadius: 10, border: 0, padding: 8 }} />
          <button type="submit" className="ghost">
            Ver
          </button>
          {dia < hoje && (
            <Link href={`/financeiro/caixa?data=${outroDia(dia, 1)}`} aria-label="Próximo dia">
              →
            </Link>
          )}
        </form>
      </div>
      <AbasFinanceiro />

      <div className="fcards">
        <div className="fcard">
          <small>Entrou (já sem taxa do cartão)</small>
          <strong>{brl(entrou)}</strong>
          <span>{movs.filter((m) => m.tipo === "recebimento").length} recebimento(s)</span>
        </div>
        <div className="fcard">
          <small>Saiu</small>
          <strong>{brl(saiu)}</strong>
          <span>{movs.filter((m) => m.tipo !== "recebimento").length} pagamento(s) e retirada(s)</span>
        </div>
        <div className={`fcard ${entrou - saiu < 0 ? "perigo" : ""}`}>
          <small>Saldo do dia</small>
          <strong>{brl(entrou - saiu)}</strong>
          <span>Entrou − saiu</span>
        </div>
        <div className="fcard">
          <small>Dinheiro em espécie</small>
          <strong>{brl((dinheiro?.entrou ?? 0) - (dinheiro?.saiu ?? 0))}</strong>
          <span>Recebido em dinheiro − pago em dinheiro</span>
        </div>
      </div>

      <section className="surface fsec" style={{ marginBottom: 18 }}>
        <h2>Por forma de pagamento</h2>
        {formas.size === 0 ? (
          <p className="hint">Nenhum movimento neste dia.</p>
        ) : (
          <div className="fcaixa">
            {[...formas.entries()].map(([forma, f]) => (
              <div key={forma}>
                <span>{ROTULO_FORMA[forma] ?? forma}</span>
                <b>{brl(f.entrou - f.taxa - f.saiu)}</b>
                <small>
                  Entrou {brl(f.entrou)}
                  {f.taxa > 0 ? ` (taxa ${brl(f.taxa)})` : ""} · saiu {brl(f.saiu)}
                </small>
              </div>
            ))}
          </div>
        )}
      </section>

      {(sessoes ?? []).length > 0 && (
        <section className="surface fsec" style={{ marginBottom: 18 }}>
          <h2>Caixa do balcão (venda rápida)</h2>
          <div className="fcaixa">
            {(sessoes ?? []).map((s) => (
              <div key={s.id}>
                <span>
                  Caixa nº {s.numero} · {nome.get(s.aberto_por) ?? "—"} às {horaBR(s.aberto_em)}
                </span>
                <b className={s.fechado_em && Number(s.diferenca) !== 0 ? "fneg" : undefined}>
                  {s.fechado_em ? `Diferença ${brl(s.diferenca)}` : "Aberto"}
                </b>
                <small>
                  Fundo {brl(s.fundo)}
                  {s.fechado_em
                    ? ` · esperado ${brl(s.esperado)} · contado ${brl(s.contado)} · fechado por ${nome.get(s.fechado_por ?? "") ?? "—"} às ${horaBR(s.fechado_em)}`
                    : ""}
                  {s.justificativa ? ` · motivo: ${s.justificativa}` : ""}
                </small>
              </div>
            ))}
          </div>
          <p className="hint">Abertura, suprimento e sangria só mexem na gaveta: não entram como entrada nem saída. A diferença do fechamento não muda o lucro.</p>
        </section>
      )}

      <section className="surface clienttable">
        <div className="clienttools">
          <h2>Movimentos</h2>
        </div>
        <div className="tablewrap">
          <table className="ctable">
            <thead>
              <tr>
                <th>Tipo</th>
                <th>Descrição</th>
                <th>Forma</th>
                <th>Quem registrou</th>
                <th>Valor</th>
              </tr>
            </thead>
            <tbody>
              {movs.map((m) => (
                <tr key={`${m.tipo}${m.id}`}>
                  <td>{ROTULO_MOVIMENTO[m.tipo]}</td>
                  <td>
                    {m.pedido_id && m.tipo === "recebimento" ? <Link href={`/pedidos/${m.pedido_id}`}>{m.descricao}</Link> : m.descricao}
                    {m.detalhe && <small className="sub">{m.detalhe}</small>}
                  </td>
                  <td>{ROTULO_FORMA[m.forma] ?? m.forma}</td>
                  <td>{m.quem ?? "—"}</td>
                  <td className={`fvalor ${m.tipo === "recebimento" ? "fpos" : "fneg"}`}>
                    {m.tipo === "recebimento" ? "+ " : "− "}
                    {brl(m.valor)}
                    {Number(m.taxa) > 0 && <small className="sub">taxa {brl(m.taxa)}</small>}
                  </td>
                </tr>
              ))}
              {movs.length === 0 && (
                <tr>
                  <td colSpan={5}>Nenhum movimento neste dia.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
