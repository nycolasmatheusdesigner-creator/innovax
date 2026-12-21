import type { Metadata } from "next";
import Link from "next/link";
import { exigirDono } from "@/lib/auth";
import {
  type FinanceiroMes,
  brl,
  contagem,
  margem,
  mesDoParametro,
  nomeMes,
  pct,
  ROTULO_FORMA,
  situacaoMei,
  somarMeses,
  variacao,
} from "@/lib/financeiro/textos";
import { hojeBahia } from "@/lib/orcamento/textos";
import { criarClienteAdmin } from "@/lib/supabase/admin";
import { AbasFinanceiro } from "./abas";
import { FluxoCaixa } from "./fluxo";

export const metadata: Metadata = { title: "Financeiro" };

function Var({ atual, anterior, inverso = false }: { atual: number; anterior: number; inverso?: boolean }) {
  const v = variacao(atual, anterior);
  if (!v) return <span>Sem movimento no mês anterior</span>;
  const sobe = atual > anterior;
  const bom = inverso ? !sobe : sobe;
  return (
    <span>
      <b className={`fvar ${atual === anterior ? "" : bom ? "sobe" : "desce"}`}>{v}</b> contra o mês anterior
    </span>
  );
}

function Ranking({ linhas, vazio }: { linhas: { nome: string; valor: number; detalhe: string }[]; vazio: string }) {
  const max = Math.max(...linhas.map((l) => Math.abs(l.valor)), 0);
  if (!linhas.length) return <p className="hint">{vazio}</p>;
  return (
    <div className="franking">
      {linhas.map((l) => (
        <div key={l.nome} className="linha">
          <span>{l.nome}</span>
          <b className={l.valor < 0 ? "fneg" : undefined}>{brl(l.valor)}</b>
          <div className="fbarra">
            <span style={{ width: `${max ? (Math.max(0, l.valor) / max) * 100 : 0}%` }} />
          </div>
          <small>{l.detalhe}</small>
        </div>
      ))}
    </div>
  );
}

export default async function PaginaFinanceiro({ searchParams }: PageProps<"/financeiro">) {
  await exigirDono();
  const { mes } = await searchParams;
  const hoje = hojeBahia();
  const inicio = mesDoParametro(mes, hoje);
  const admin = criarClienteAdmin();
  // Despesas fixas do mês atual nascem quando o dono abre o financeiro.
  await admin.rpc("gerar_despesas_fixas", { p_competencia: hoje });
  const { data, error } = await admin.rpc("financeiro_mes", { p_mes: inicio });
  if (error || !data) {
    return (
      <>
        <AbasFinanceiro />
        <p className="alert">Não foi possível carregar o financeiro. Atualize a página.</p>
      </>
    );
  }
  const f = data as FinanceiroMes;
  const a = f.atual;
  const ant = f.anterior;
  const num = (v: number | string) => Number(v);
  const lucroMes = num(a.lucro);
  const saldo = num(a.entradas) - num(a.saidas);
  const saldoAnt = num(ant.entradas) - num(ant.saidas);
  const mei = situacaoMei(num(f.mei.vendido), num(f.mei.limite));
  const atual = hoje.slice(0, 7) === inicio.slice(0, 7);

  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">GESTÃO / SOMENTE DONOS</span>
          <h1>Financeiro</h1>
          <p>Quanto vendeu, quanto sobrou e para onde foi o dinheiro.</p>
        </div>
        <div className="fmes">
          <Link href={`/financeiro?mes=${somarMeses(inicio, -1)}`} aria-label="Mês anterior">
            ←
          </Link>
          <span>{nomeMes(inicio)}</span>
          <Link href={`/financeiro?mes=${somarMeses(inicio, 1)}`} aria-label="Próximo mês">
            →
          </Link>
          {!atual && <Link href="/financeiro">Mês atual</Link>}
        </div>
      </div>
      <AbasFinanceiro />

      <div className="favisos">
        {mei.alerta && (
          <p className="alert" role="alert">
            {mei.passou ? "Atenção: o faturamento do ano passou do limite do MEI." : "Atenção: o faturamento do ano já passou de 80% do limite do MEI."} Vendido em{" "}
            {f.mei.ano}: {brl(f.mei.vendido)} de {brl(f.mei.limite)} ({pct(mei.pct)}). Fale com o contador.
          </p>
        )}
        {num(a.custo_incompleto) > 0 && (
          <p className="alert">
            {a.custo_incompleto} pedido(s) do mês têm item sem custo cadastrado: o lucro desses pedidos está maior do que o real.
          </p>
        )}
        {num(a.taxa_pendente) > 0 && (
          <p className="alert">
            {a.taxa_pendente} pedido(s) receberam no cartão sem taxa cadastrada. <Link href="/cadastros/configuracoes">Cadastre as taxas da maquininha</Link>.
          </p>
        )}
        {num(a.despesas_a_definir) > 0 && (
          <p className="alert">
            {a.despesas_a_definir} despesa(s) do mês ainda sem valor (ex.: DAS MEI). <Link href="/financeiro/contas">Informe o valor</Link> para o lucro ficar certo.
          </p>
        )}
      </div>

      <div className="fcards">
        <div className="fcard">
          <small>Vendido no mês</small>
          <strong>{brl(a.vendido)}</strong>
          <Var atual={num(a.vendido)} anterior={num(ant.vendido)} />
        </div>
        <div className={`fcard ${lucroMes < 0 ? "perigo" : ""}`}>
          <small>Lucro estimado · margem {pct(margem(lucroMes, num(a.vendido)))}</small>
          <strong>{brl(lucroMes)}</strong>
          <Var atual={lucroMes} anterior={num(ant.lucro)} />
        </div>
        <div className="fcard">
          <small>Recebido no mês</small>
          <strong>{brl(a.recebido)}</strong>
          <Var atual={num(a.recebido)} anterior={num(ant.recebido)} />
        </div>
        <Link className="fcard" href="/pedidos/receber">
          <small>A receber · {f.receber.titulos} parcela(s)</small>
          <strong>{brl(f.receber.total)}</strong>
          <span>Inclui o atrasado. Todos os pedidos em aberto, de qualquer mês.</span>
        </Link>
        <div className="fcard">
          <small>Saídas pagas no mês</small>
          <strong>{brl(a.saidas)}</strong>
          <Var atual={num(a.saidas)} anterior={num(ant.saidas)} inverso />
        </div>
        <div className={`fcard ${saldo < 0 ? "perigo" : ""}`}>
          <small>Saldo do mês (entrou − saiu)</small>
          <strong>{brl(saldo)}</strong>
          <Var atual={saldo} anterior={saldoAnt} />
        </div>
        <Link className={`fcard ${num(f.receber.atrasado) > 0 ? "perigo" : ""}`} href="/pedidos/receber?filtro=atrasados">
          <small>Atrasado · {f.receber.atrasados} parcela(s)</small>
          <strong>{brl(f.receber.atrasado)}</strong>
          <span>Clique para ver quem deve e cobrar pelo WhatsApp.</span>
        </Link>
        <Link className={`fcard ${num(f.pagar.vencidas) > 0 ? "perigo" : ""}`} href="/financeiro/contas">
          <small>A pagar nesta semana</small>
          <strong>{brl(f.pagar.semana)}</strong>
          <span>
            {f.pagar.qtd_semana} conta(s) · {num(f.pagar.qtd_vencidas) > 0 ? `${f.pagar.qtd_vencidas} vencida(s): ${brl(f.pagar.vencidas)}` : "nenhuma vencida"}
          </span>
        </Link>
      </div>

      <div className="fgrid">
        <section className="surface fsec">
          <h2>Fluxo de caixa · últimos 12 meses</h2>
          <p className="hint">O caminho do dinheiro: quanto entrou e quanto saiu em cada mês.</p>
          <FluxoCaixa dados={f.fluxo} />
        </section>
        <section className="surface fsec">
          <h2>Lucro de {nomeMes(inicio)}</h2>
          <div className="fdre">
            <p>
              <span>
                Vendido ({a.pedidos} pedido(s){num(a.vendas_balcao) > 0 ? ` e ${a.vendas_balcao} venda(s) no balcão` : ""})
              </span>
              <b className="fvalor">{brl(a.vendido)}</b>
            </p>
            <p className="menos">
              <span>− Custo dos itens (material, terceirizado, aplicação)</span>
              <span className="fvalor">{brl(-num(a.custo_itens))}</span>
            </p>
            <p className="menos">
              <span>− Frete e ajustes de fornecedor</span>
              <span className="fvalor">{brl(-num(a.frete))}</span>
            </p>
            <p className="menos">
              <span>− Taxas da maquininha</span>
              <span className="fvalor">{brl(-num(a.taxas))}</span>
            </p>
            <p className="menos">
              <span>− Custos extras ligados a pedidos</span>
              <span className="fvalor">{brl(-num(a.despesas_pedidos))}</span>
            </p>
            <p className="total">
              <span>Lucro das vendas</span>
              <span className="fvalor">{brl(a.lucro_pedidos)}</span>
            </p>
            <p className="menos">
              <span>− Despesas do mês (aluguel, energia, impostos…)</span>
              <span className="fvalor">{brl(-num(a.despesas_operacionais))}</span>
            </p>
            <p className="total">
              <span>Lucro estimado do mês</span>
              <span className={`fvalor ${lucroMes < 0 ? "fneg" : "fpos"}`}>{brl(lucroMes)}</span>
            </p>
          </div>
          <p className="hint">
            Retirada dos sócios não entra aqui: ela tira dinheiro do caixa, mas não é despesa. Não é lucro contábil: impostos fora do DAS e
            outras despesas não lançadas ficam de fora.
          </p>
          <div className="fdre">
            <p className="total">
              <span>Ponto de equilíbrio</span>
              <span className="fvalor">{f.equilibrio === null ? "—" : brl(f.equilibrio)}</span>
            </p>
          </div>
          <p className="hint">
            {f.equilibrio === null
              ? "Precisa de vendas com lucro no mês para calcular."
              : `Quanto precisa vender no mês para pagar as despesas, com a margem média das vendas de ${pct(margem(num(a.lucro_pedidos), num(a.vendido)))}.`}
          </p>
        </section>
      </div>

      <div className="fgrid3">
        <section className="surface fsec">
          <h2>Limite do MEI · {f.mei.ano}</h2>
          <div className={`fbarra ${mei.alerta ? "alerta" : ""}`} role="progressbar" aria-valuenow={Math.round(mei.pct)} aria-valuemin={0} aria-valuemax={100}>
            <span style={{ width: `${Math.min(100, mei.pct)}%` }} />
          </div>
          <p className="hint">
            Vendido no ano: <b>{brl(f.mei.vendido)}</b> de {brl(f.mei.limite)} ({pct(mei.pct)}). O aviso aparece a partir de 80%. O limite muda em
            Configurações.
          </p>
        </section>
        <section className="surface fsec">
          <h2>Retirada dos sócios</h2>
          <div className="fsocios">
            {f.retiradas.map((r) => (
              <div key={r.socio}>
                <small>{r.socio}</small>
                <b>{brl(r.valor)}</b>
              </div>
            ))}
          </div>
          <p className="hint">
            Total {brl(a.retiradas)} no mês. <Link href="/financeiro/contas?aba=retiradas">Registrar retirada</Link>
          </p>
        </section>
        <section className="surface fsec">
          <h2>Recebido por forma</h2>
          <Ranking
            linhas={f.formas.map((x) => ({
              nome: ROTULO_FORMA[x.forma] ?? x.forma,
              valor: num(x.valor),
              detalhe: num(x.taxa) > 0 ? `Taxa da maquininha: ${brl(x.taxa)}` : "",
            }))}
            vazio="Nenhum recebimento no mês."
          />
        </section>
      </div>

      <div className="fgrid3">
        <section className="surface fsec">
          <h2>Lucro por produto</h2>
          <p className="hint">Vendido − custo dos itens (antes de frete, taxas e despesas).</p>
          <Ranking
            linhas={f.produtos.map((x) => ({
              nome: x.nome,
              valor: num(x.lucro ?? 0),
              detalhe: `${x.itens} item(ns) · vendido ${brl(x.vendido)} · margem ${pct(margem(num(x.lucro ?? 0), num(x.vendido)))}${x.incompleto ? " · custo incompleto" : ""}`,
            }))}
            vazio="Nenhuma venda no mês."
          />
        </section>
        <section className="surface fsec">
          <h2>Por tabela de preço</h2>
          <Ranking
            linhas={f.tabelas.map((x) => ({
              nome: x.nome,
              valor: num(x.lucro),
              detalhe: `${contagem(x.pedidos, x.balcao)} · vendido ${brl(x.vendido)} · margem ${pct(margem(num(x.lucro), num(x.vendido)))}`,
            }))}
            vazio="Nenhuma venda no mês."
          />
          <h2>Terceirizado × feito na casa</h2>
          <Ranking
            linhas={f.origem.map((x) => ({
              nome: x.origem === "casa" ? "Feito na casa" : "Terceirizado",
              valor: num(x.lucro ?? 0),
              detalhe: `Vendido ${brl(x.vendido)} · margem ${pct(margem(num(x.lucro ?? 0), num(x.vendido)))}`,
            }))}
            vazio="Nenhuma venda no mês."
          />
        </section>
        <section className="surface fsec">
          <h2>Melhores clientes do mês</h2>
          <Ranking
            linhas={f.clientes.map((x) => ({
              nome: x.nome,
              valor: num(x.vendido),
              detalhe: `${contagem(x.pedidos, x.balcao)} · lucro ${brl(x.lucro)}`,
            }))}
            vazio="Nenhuma venda no mês."
          />
        </section>
      </div>
    </>
  );
}
