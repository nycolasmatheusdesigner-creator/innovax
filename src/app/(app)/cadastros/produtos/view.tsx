"use client";

import { useEffect, useState } from "react";
import { Gaveta, iniciais } from "@/components/Gaveta";
import { Metricas, type Metrica } from "@/components/Metricas";
import { useEnvio } from "@/components/useEnvio";
import type { EstadoForm } from "@/lib/acoes";
import {
  calcularMargem,
  formatarPercentual,
  formatarReais,
  normalizarDecimal,
  paraCampo,
  unidadesParaReais,
} from "@/lib/dinheiro";
import { salvarProduto } from "./actions";
import { CATEGORIAS_PRODUTO, FORMAS_LASER, PAPEIS, TIPOS, UNIDADES, rotuloPapel, rotuloTipo, rotuloUnidade, usaBobina } from "./opcoes";
import type { ProdutoComercial, ProdutoDono, Referencia } from "./tipos";

type Props =
  | { perfil: "dono"; produtos: ProdutoDono[]; tabelas: Referencia[]; fornecedores: Referencia[]; margemMinima: number }
  | { perfil: "atendente"; produtos: ProdutoComercial[]; tabelas: Referencia[]; fornecedores: Referencia[] };

const TABELA_VITRINE = "Cliente final sem aplicação";

function custoPadrao(p: ProdutoDono) {
  return p.custos.find((c) => c.padrao) ?? p.custos[0];
}

function precoNa(p: ProdutoComercial, tabelaId: string | undefined) {
  return p.precos.find((x) => x.tabela_id === tabelaId)?.preco;
}

function margemBaixa(p: ProdutoDono, minimo: number) {
  const custo = custoPadrao(p)?.custo;
  if (custo === null || custo === undefined) return false;
  return p.precos.some((x) => calcularMargem(x.preco, custo, minimo).abaixoDoMinimo);
}

export function ProdutosView(props: Props) {
  const { produtos, tabelas, fornecedores } = props;
  const dono = props.perfil === "dono";
  const minimo = dono ? props.margemMinima : 30;
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("");
  const [aberto, setAberto] = useState<ProdutoComercial | "novo" | null>(null);

  const vitrine = tabelas.find((t) => t.nome === TABELA_VITRINE) ?? tabelas[0];
  const nomeFornecedor = new Map(fornecedores.map((f) => [f.id, f.nome]));
  const termo = busca.toLocaleLowerCase("pt-BR");
  const filtrados = produtos.filter(
    (p) =>
      p.nome.toLocaleLowerCase("pt-BR").includes(termo) &&
      (!filtro || (filtro === "venda_rapida" ? p.venda_rapida : p.tipo === filtro)),
  );

  const metricas: Metrica[] = [
    { titulo: "Produtos", valor: produtos.length, descricao: "Catálogo comercial", icone: "Cadastros", tint: "#f9e2ee", tone: "#b91d60" },
    { titulo: "Feitos na casa", valor: produtos.filter((p) => p.tipo === "feito_na_casa").length, descricao: "Produção interna", icone: "Produção", tint: "#e9e4fa", tone: "#7050aa" },
    { titulo: "Terceirizados", valor: produtos.filter((p) => p.tipo === "terceirizado").length, descricao: "Rede de parceiros", icone: "Terceirizados", tint: "#fff0df", tone: "#a65b13" },
    props.perfil === "dono"
      ? { titulo: `Margem abaixo de ${minimo}%`, valor: props.produtos.filter((p) => margemBaixa(p, minimo)).length, descricao: "Revisar precificação", icone: "Financeiro", tint: "#ffe4e6", tone: "#b42335" }
      : { titulo: "Venda rápida", valor: produtos.filter((p) => p.venda_rapida).length, descricao: "Serviços de balcão", icone: "Atendimento", tint: "#e1f2ec", tone: "#24734d" },
  ];

  return (
    <>
      <div className="intro clienthero">
        <div>
          <span className="eyebrow">CADASTROS / CATÁLOGO E PRECIFICAÇÃO</span>
          <h1>Produtos</h1>
          <p>Organize serviços, unidades de venda e condições comerciais.</p>
        </div>
        {dono && (
          <button className="primary" onClick={() => setAberto("novo")}>
            + Novo produto
          </button>
        )}
      </div>
      <Metricas itens={metricas} />
      <section className="surface clienttable">
        <div className="clienttools">
          <h2>Catálogo de produtos</h2>
          <input aria-label="Buscar produto" placeholder="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select aria-label="Filtrar por tipo" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
            <option value="">Todos os tipos</option>
            <option value="feito_na_casa">Feito na casa</option>
            <option value="terceirizado">Terceirizado</option>
            <option value="venda_rapida">Venda rápida</option>
          </select>
        </div>
        <div className="tablewrap">
          <table className="ctable">
            <thead>
              <tr>
                <th>Produto</th>
                <th>Unidade</th>
                <th>Produção</th>
                {dono && <th>Fornecedor padrão / custo</th>}
                <th>Preço {vitrine?.nome.toLocaleLowerCase("pt-BR") ?? "de venda"}</th>
                {dono && <th>Margem</th>}
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((p) => {
                const preco = precoNa(p, vitrine?.id);
                const linhaDono = props.perfil === "dono" ? (p as ProdutoDono) : null;
                const custo = linhaDono ? custoPadrao(linhaDono) : undefined;
                const margem =
                  preco !== undefined && custo?.custo !== null && custo?.custo !== undefined
                    ? calcularMargem(preco, custo.custo, minimo)
                    : null;
                const baixa = linhaDono ? margemBaixa(linhaDono, minimo) : false;
                return (
                  <tr key={p.id} className={p.ativo ? undefined : "inactive"}>
                    <td>
                      <div className="clientname">
                        <span className="clientavatar">{iniciais(p.nome, "letras")}</span>
                        <div>
                          <strong>{p.nome}</strong>
                          <small>
                            {p.papel !== "principal" ? rotuloPapel(p.papel).split(" (")[0] : p.venda_rapida ? "Venda rápida" : p.categoria ?? "Catálogo"}
                            {!p.ativo && " · Inativo"}
                          </small>
                        </div>
                      </div>
                    </td>
                    <td>{rotuloUnidade(p.unidade)}</td>
                    <td>{rotuloTipo(p.tipo)}</td>
                    {dono && (
                      <td>
                        {custo?.fornecedor_id ? nomeFornecedor.get(custo.fornecedor_id) : "Produção interna"}
                        <br />
                        <strong>{custo?.custo !== null && custo?.custo !== undefined ? formatarReais(custo.custo, true) : "Custo não informado"}</strong>
                      </td>
                    )}
                    <td>{preco !== undefined ? formatarReais(preco) : "Sem preço"}</td>
                    {dono && (
                      <td>
                        <span className={baixa ? "danger" : "pricepill"}>
                          {formatarPercentual(margem?.percentual ?? null)}
                          {baixa && " · Revisar"}
                        </span>
                      </td>
                    )}
                    <td>
                      <button className="editclient" onClick={() => setAberto(p)}>
                        {dono ? "Editar" : "Consultar"}
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtrados.length === 0 && (
                <tr>
                  <td colSpan={7}>Nenhum produto encontrado.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="clientfoot">
          {filtrados.length} de {produtos.length} produtos
        </div>
      </section>
      <div className="panel">
        <h2>{dono ? "Precificação inteligente" : "Catálogo comercial"}</h2>
        <p>
          {dono
            ? `Margem = (preço de venda − custo direto) ÷ preço de venda. Valores abaixo de ${minimo}% aparecem em vermelho.`
            : "Consulte preços por tabela de cliente. Alterações comerciais são reservadas aos donos."}
        </p>
      </div>
      <Gaveta aberta={aberto !== null} aoFechar={() => setAberto(null)} rotulo="Cadastro de produto">
        {aberto !== null &&
          (props.perfil === "dono" ? (
            <FormularioProduto
              key={aberto === "novo" ? "novo" : aberto.id}
              produto={aberto === "novo" ? null : (aberto as ProdutoDono)}
              tabelas={tabelas}
              fornecedores={fornecedores}
              minimo={minimo}
              aoFechar={() => setAberto(null)}
            />
          ) : (
            aberto !== "novo" && (
              <ConsultaProduto produto={aberto} tabelas={tabelas} nomeFornecedor={nomeFornecedor} aoFechar={() => setAberto(null)} />
            )
          ))}
      </Gaveta>
    </>
  );
}

function ConsultaProduto({
  produto,
  tabelas,
  nomeFornecedor,
  aoFechar,
}: {
  produto: ProdutoComercial;
  tabelas: Referencia[];
  nomeFornecedor: Map<string, string>;
  aoFechar: () => void;
}) {
  const p = produto;
  return (
    <div className="clientform">
      <div className="formtop">
        <div>
          <span className="eyebrow">CATÁLOGO</span>
          <h2>{p.nome}</h2>
        </div>
        <button type="button" className="editclient" aria-label="Fechar" onClick={aoFechar}>
          ✕
        </button>
      </div>
      <p style={{ margin: 0 }}>
        {rotuloUnidade(p.unidade)} · {rotuloTipo(p.tipo)}
        {p.categoria && ` · ${p.categoria}`}
      </p>
      <h3>Preços por tabela</h3>
      <div>
        {tabelas
          .filter((t) => t.ativa)
          .map((t) => {
            const preco = precoNa(p, t.id);
            return (
              <div key={t.id} className="price-row">
                <span>{t.nome}</span>
                <strong>{preco !== undefined ? formatarReais(preco) : "Sem preço"}</strong>
              </div>
            );
          })}
      </div>
      {p.faixas.length > 0 && (
        <>
          <h3>Preço por quantidade</h3>
          <div>
            {p.faixas.map((f) => (
              <div key={`${f.tabela_id}${f.a_partir_de}`} className="price-row">
                <span>
                  {tabelas.find((t) => t.id === f.tabela_id)?.nome ?? "Tabela"} · a partir de {f.a_partir_de} un.
                </span>
                <strong>{formatarReais(f.preco)}</strong>
              </div>
            ))}
          </div>
        </>
      )}
      {usaBobina(p.unidade) && (
        <>
          <h3>Bobina e corte</h3>
          <div className="formnote">
            {p.cobrar_area_consumida ? "Cobra a área consumida da bobina." : "Cobra apenas a área do serviço."} Margem de corte:{" "}
            {paraCampo(p.margem_corte_cm)} cm por lado.
            {p.larguras.length > 0 &&
              ` Larguras: ${p.larguras
                .map((l) => `${paraCampo(l.largura_m, 3)} m${l.fornecedor_id ? ` (${nomeFornecedor.get(l.fornecedor_id) ?? "fornecedor"})` : ""}`)
                .join(", ")}.`}
          </div>
        </>
      )}
      <div className="formactions">
        <button type="button" className="primary" onClick={aoFechar}>
          Fechar
        </button>
      </div>
    </div>
  );
}

type Rascunho = {
  nome: string;
  categoria: string;
  unidade: string;
  tipo: string;
  papel: string;
  venda_rapida: boolean;
  ativo: boolean;
  cobrar_area_consumida: boolean;
  margem_corte_cm: string;
  sobreposicao_emenda_cm: string;
  usa_laser: boolean;
  tempo_corte_min: string;
  forma_laser_padrao: string;
  precos: Record<string, string>;
  custos: { id: string | null; fornecedor_id: string; custo: string; padrao: boolean }[];
  larguras: { fornecedor_id: string; largura_m: string }[];
  faixas: { tabela_id: string; a_partir_de: string; preco: string }[];
};

function rascunhoInicial(p: ProdutoDono | null): Rascunho {
  if (!p) {
    return {
      nome: "",
      categoria: "",
      unidade: "m2",
      tipo: "terceirizado",
      papel: "principal",
      venda_rapida: false,
      ativo: true,
      cobrar_area_consumida: true,
      margem_corte_cm: "0",
      sobreposicao_emenda_cm: "0",
      usa_laser: false,
      tempo_corte_min: "",
      forma_laser_padrao: "",
      precos: {},
      custos: [{ id: null, fornecedor_id: "", custo: "", padrao: true }],
      larguras: [],
      faixas: [],
    };
  }
  return {
    nome: p.nome,
    categoria: p.categoria ?? "",
    unidade: p.unidade,
    tipo: p.tipo,
    papel: p.papel,
    venda_rapida: p.venda_rapida,
    ativo: p.ativo,
    cobrar_area_consumida: p.cobrar_area_consumida,
    margem_corte_cm: paraCampo(p.margem_corte_cm),
    sobreposicao_emenda_cm: paraCampo(p.sobreposicao_emenda_cm),
    usa_laser: p.usa_laser,
    tempo_corte_min: paraCampo(p.tempo_corte_min),
    forma_laser_padrao: p.forma_laser_padrao ?? "",
    precos: Object.fromEntries(p.precos.map((x) => [x.tabela_id, paraCampo(x.preco)])),
    custos: p.custos.length
      ? p.custos.map((c) => ({ id: c.id, fornecedor_id: c.fornecedor_id ?? "", custo: paraCampo(c.custo, 4), padrao: c.padrao }))
      : [{ id: null, fornecedor_id: "", custo: "", padrao: true }],
    larguras: p.larguras.map((l) => ({ fornecedor_id: l.fornecedor_id ?? "", largura_m: paraCampo(l.largura_m, 3) })),
    faixas: p.faixas.map((f) => ({ tabela_id: f.tabela_id, a_partir_de: String(f.a_partir_de), preco: paraCampo(f.preco) })),
  };
}

function FormularioProduto({
  produto,
  tabelas,
  fornecedores,
  minimo,
  aoFechar,
}: {
  produto: ProdutoDono | null;
  tabelas: Referencia[];
  fornecedores: Referencia[];
  minimo: number;
  aoFechar: () => void;
}) {
  const [estado, acao, enviando] = useEnvio<EstadoForm>(salvarProduto, {});
  const [r, setR] = useState<Rascunho>(() => rascunhoInicial(produto));
  useEffect(() => {
    if (estado.ok) aoFechar();
  }, [estado, aoFechar]);

  const alterar = <K extends keyof Rascunho>(campo: K, valor: Rascunho[K]) => setR((atual) => ({ ...atual, [campo]: valor }));
  const tabelasVisiveis = tabelas.filter((t) => t.ativa || r.precos[t.id]);
  const fornecedoresAtivos = fornecedores.filter((f) => f.ativa || r.custos.some((c) => c.fornecedor_id === f.id));
  const custoPadraoTexto = r.custos.find((c) => c.padrao)?.custo ?? "";
  const custoPadraoNum = normalizarDecimal(custoPadraoTexto, 4);
  const terceirizado = r.tipo === "terceirizado";

  function mudarTipo(tipo: string) {
    setR((atual) => ({
      ...atual,
      tipo,
      custos: [{ id: tipo === "feito_na_casa" ? (atual.custos.find((c) => !c.fornecedor_id)?.id ?? null) : null, fornecedor_id: "", custo: "", padrao: true }],
    }));
  }

  function alterarCusto(i: number, mudanca: Partial<Rascunho["custos"][number]>) {
    setR((atual) => ({
      ...atual,
      custos: atual.custos.map((c, j) =>
        j === i ? { ...c, ...mudanca } : mudanca.padrao ? { ...c, padrao: false } : c,
      ),
    }));
  }

  function removerCusto(i: number) {
    setR((atual) => {
      const custos = atual.custos.filter((_, j) => j !== i);
      if (!custos.some((c) => c.padrao) && custos[0]) custos[0] = { ...custos[0], padrao: true };
      return { ...atual, custos };
    });
  }

  const payload = JSON.stringify({
    id: produto?.id ?? null,
    nome: r.nome,
    categoria: r.categoria,
    unidade: r.unidade,
    tipo: r.tipo,
    papel: r.papel,
    venda_rapida: r.venda_rapida,
    ativo: r.ativo,
    cobrar_area_consumida: r.cobrar_area_consumida,
    margem_corte_cm: r.margem_corte_cm || "0",
    sobreposicao_emenda_cm: r.sobreposicao_emenda_cm || "0",
    usa_laser: r.usa_laser,
    tempo_corte_min: r.tempo_corte_min,
    forma_laser_padrao: r.usa_laser && r.forma_laser_padrao ? r.forma_laser_padrao : null,
    precos: tabelasVisiveis.map((t) => ({ tabela_id: t.id, preco: r.precos[t.id] ?? "" })),
    custos: r.custos.map((c) => ({
      id: c.id,
      fornecedor_id: terceirizado ? c.fornecedor_id || null : null,
      custo: c.custo,
      padrao: c.padrao,
    })),
    larguras: r.larguras.map((l) => ({ fornecedor_id: l.fornecedor_id || null, largura_m: l.largura_m })),
    faixas: r.unidade === "unidade" ? r.faixas.map((f) => ({ tabela_id: f.tabela_id, a_partir_de: f.a_partir_de.trim(), preco: f.preco })) : [],
  });
  const mensagensCampos = Object.values(estado.campos ?? {});

  return (
    <form className="clientform" onSubmit={acao}>
      <input type="hidden" name="payload" value={payload} />
      <div className="formtop">
        <div>
          <span className="eyebrow">CATÁLOGO / PRECIFICAÇÃO</span>
          <h2>{produto ? "Editar produto" : "Novo produto"}</h2>
        </div>
        <button type="button" className="editclient" aria-label="Fechar" onClick={aoFechar}>
          ✕
        </button>
      </div>
      <label>
        Nome do produto *
        <input required maxLength={200} value={r.nome} onChange={(e) => alterar("nome", e.target.value)} />
      </label>
      <div className="pair">
        <label>
          Categoria
          <select value={r.categoria} onChange={(e) => alterar("categoria", e.target.value)}>
            <option value="">Selecione</option>
            {CATEGORIAS_PRODUTO.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Unidade de venda
          <select value={r.unidade} onChange={(e) => alterar("unidade", e.target.value)}>
            {UNIDADES.map((u) => (
              <option key={u.valor} value={u.valor}>
                {u.rotulo}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="pair">
        <label>
          Tipo de produção
          <select value={r.tipo} onChange={(e) => mudarTipo(e.target.value)}>
            {TIPOS.map((t) => (
              <option key={t.valor} value={t.valor}>
                {t.rotulo}
              </option>
            ))}
          </select>
        </label>
        <label>
          Situação
          <select value={r.ativo ? "true" : "false"} onChange={(e) => alterar("ativo", e.target.value === "true")}>
            <option value="true">Ativo</option>
            <option value="false">Inativo</option>
          </select>
        </label>
      </div>
      <label>
        Papel no orçamento
        <select value={r.papel} onChange={(e) => alterar("papel", e.target.value)}>
          {PAPEIS.map((p) => (
            <option key={p.valor} value={p.valor}>
              {p.rotulo}
            </option>
          ))}
        </select>
      </label>
      {r.papel === "aplicacao" && (
        <span className="hint">
          Entra com R$ 0,00 nas tabelas que já incluem a aplicação. Cadastre como custo o instalador (fornecedor) e/ou a equipe (custo
          interno), por m².
        </span>
      )}
      {r.papel === "adicional" && <span className="hint">Aparece como serviço adicional no orçamento, com o preço de cada tabela.</span>}
      <label className="check">
        <input type="checkbox" checked={r.venda_rapida} onChange={(e) => alterar("venda_rapida", e.target.checked)} /> Disponível na
        venda rápida
      </label>

      <h3>Custos e fornecedores</h3>
      <div className="formnote">
        Selecione o fornecedor padrão para calcular a margem de todas as tabelas. Custos por {rotuloUnidade(r.unidade)}.
      </div>
      <div className="row-list">
        {r.custos.map((c, i) => (
          <div key={i} className="source-row">
            <input
              type="radio"
              name="custo_padrao"
              aria-label="Custo padrão"
              checked={c.padrao}
              onChange={() => alterarCusto(i, { padrao: true })}
            />
            {terceirizado ? (
              <select aria-label="Fornecedor" value={c.fornecedor_id} onChange={(e) => alterarCusto(i, { fornecedor_id: e.target.value })}>
                <option value="">{r.papel === "aplicacao" ? "Equipe INNOVAX (custo interno)" : "Selecione o fornecedor"}</option>
                {fornecedoresAtivos.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.nome}
                  </option>
                ))}
              </select>
            ) : (
              <span>Produção interna</span>
            )}
            <input
              inputMode="decimal"
              aria-label="Custo em reais"
              placeholder="R$"
              value={c.custo}
              onChange={(e) => alterarCusto(i, { custo: e.target.value })}
            />
            {r.custos.length > 1 ? (
              <button type="button" className="editclient" aria-label="Remover custo" onClick={() => removerCusto(i)}>
                ✕
              </button>
            ) : (
              <span />
            )}
          </div>
        ))}
      </div>
      {terceirizado && (
        <button
          type="button"
          className="editclient"
          onClick={() => alterar("custos", [...r.custos, { id: null, fornecedor_id: "", custo: "", padrao: false }])}
        >
          + Adicionar fornecedor
        </button>
      )}

      <h3>Tabelas de preço</h3>
      <div className="pricegrid">
        <div className="price-head">
          <span>Tabela</span>
          <span>Venda (R$)</span>
          <span>Lucro bruto</span>
          <span>Margem</span>
        </div>
        {tabelasVisiveis.map((t) => {
          const texto = r.precos[t.id] ?? "";
          const preco = normalizarDecimal(texto, 2);
          const margem = preco !== null && custoPadraoNum !== null ? calcularMargem(preco, custoPadraoNum, minimo) : null;
          return (
            <div key={t.id} className="price-line">
              <span>
                {t.nome}
                {!t.ativa && " (inativa)"}
              </span>
              <input
                inputMode="decimal"
                aria-label={`Preço em ${t.nome}`}
                placeholder="Sem preço"
                value={texto}
                onChange={(e) => alterar("precos", { ...r.precos, [t.id]: e.target.value })}
              />
              <strong className={margem && margem.lucroUnidades < 0 ? "danger" : undefined}>
                {margem ? unidadesParaReais(margem.lucroUnidades) : <span className="missing">—</span>}
              </strong>
              <strong className={margem?.abaixoDoMinimo ? "danger" : undefined}>
                {margem ? formatarPercentual(margem.percentual) : <span className="missing">—</span>}
              </strong>
            </div>
          );
        })}
      </div>
      <div className="formnote">
        Margem inferior a {minimo}% sinalizada em vermelho. Lucro bruto unitário não inclui despesas indiretas, impostos ou taxas.
        Tabela sem preço deixa o produto fora dos orçamentos dessa tabela.
      </div>

      {r.unidade === "unidade" && (
        <fieldset>
          <legend>Preço por quantidade</legend>
          <span className="hint">
            O preço da tabela vale a partir de 1 unidade. Cada faixa troca o preço de todas as unidades da linha. Ex.: xerox a R$ 0,50; a partir de 100
            cópias, R$ 0,35. Usado na venda rápida.
          </span>
          {r.faixas.map((f, i) => (
            <div key={i} className="faixa-row">
              <select
                aria-label="Tabela da faixa"
                value={f.tabela_id}
                onChange={(e) => alterar("faixas", r.faixas.map((x, j) => (j === i ? { ...x, tabela_id: e.target.value } : x)))}
              >
                <option value="">Tabela</option>
                {tabelasVisiveis.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                  </option>
                ))}
              </select>
              <input
                inputMode="numeric"
                aria-label="A partir de quantas unidades"
                placeholder="A partir de (un.)"
                value={f.a_partir_de}
                onChange={(e) =>
                  alterar("faixas", r.faixas.map((x, j) => (j === i ? { ...x, a_partir_de: e.target.value.replace(/\D/g, "").slice(0, 7) } : x)))
                }
              />
              <input
                inputMode="decimal"
                aria-label="Preço por unidade nesta faixa"
                placeholder="R$ por un."
                value={f.preco}
                onChange={(e) => alterar("faixas", r.faixas.map((x, j) => (j === i ? { ...x, preco: e.target.value } : x)))}
              />
              <button type="button" className="editclient" aria-label="Remover faixa" onClick={() => alterar("faixas", r.faixas.filter((_, j) => j !== i))}>
                ✕
              </button>
            </div>
          ))}
          <button
            type="button"
            className="editclient"
            onClick={() =>
              alterar("faixas", [
                ...r.faixas,
                { tabela_id: r.faixas.at(-1)?.tabela_id ?? tabelasVisiveis.find((t) => r.precos[t.id])?.id ?? "", a_partir_de: "", preco: "" },
              ])
            }
          >
            + Adicionar faixa
          </button>
        </fieldset>
      )}

      {usaBobina(r.unidade) && (
        <fieldset>
          <legend>Bobina e corte</legend>
          <label className="check">
            <input
              type="checkbox"
              checked={r.cobrar_area_consumida}
              onChange={(e) => alterar("cobrar_area_consumida", e.target.checked)}
            />{" "}
            Cobrar a área consumida da bobina
          </label>
          <div className="pair">
            <label>
              Margem de corte (cm por lado)
              <input inputMode="decimal" value={r.margem_corte_cm} onChange={(e) => alterar("margem_corte_cm", e.target.value)} />
            </label>
            <label>
              Sobreposição da emenda (cm)
              <input
                inputMode="decimal"
                value={r.sobreposicao_emenda_cm}
                onChange={(e) => alterar("sobreposicao_emenda_cm", e.target.value)}
              />
            </label>
          </div>
          <span className="hint">Larguras de bobina disponíveis (em metros). Deixe “Todos” quando valer para qualquer fornecedor.</span>
          <div className="row-list">
            {r.larguras.map((l, i) => (
              <div key={i} className="width-row">
                <select
                  aria-label="Fornecedor da bobina"
                  value={l.fornecedor_id}
                  onChange={(e) =>
                    alterar("larguras", r.larguras.map((x, j) => (j === i ? { ...x, fornecedor_id: e.target.value } : x)))
                  }
                >
                  <option value="">Todos os fornecedores</option>
                  {fornecedoresAtivos.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>
                <input
                  inputMode="decimal"
                  aria-label="Largura da bobina em metros"
                  placeholder="1,00"
                  value={l.largura_m}
                  onChange={(e) =>
                    alterar("larguras", r.larguras.map((x, j) => (j === i ? { ...x, largura_m: e.target.value } : x)))
                  }
                />
                <button
                  type="button"
                  className="editclient"
                  aria-label="Remover largura"
                  onClick={() => alterar("larguras", r.larguras.filter((_, j) => j !== i))}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <button
            type="button"
            className="editclient"
            onClick={() => alterar("larguras", [...r.larguras, { fornecedor_id: "", largura_m: "" }])}
          >
            + Adicionar largura
          </button>
        </fieldset>
      )}

      <fieldset>
        <legend>Corte a laser</legend>
        <label className="check">
          <input type="checkbox" checked={r.usa_laser} onChange={(e) => alterar("usa_laser", e.target.checked)} /> Este produto passa pela
          laser
        </label>
        {r.usa_laser && (
          <div className="pair">
            <label>
              Tempo de corte (min)
              <input
                inputMode="decimal"
                placeholder="Opcional"
                value={r.tempo_corte_min}
                onChange={(e) => alterar("tempo_corte_min", e.target.value)}
              />
            </label>
            <label>
              Forma padrão
              <select value={r.forma_laser_padrao} onChange={(e) => alterar("forma_laser_padrao", e.target.value)}>
                <option value="">Selecione</option>
                {FORMAS_LASER.map((f) => (
                  <option key={f.valor} value={f.valor}>
                    {f.rotulo}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
      </fieldset>

      {estado.erro && (
        <div className="formerror" role="alert">
          {estado.erro}
          {mensagensCampos.length > 0 && (
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {[...new Set(mensagensCampos)].map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <div className="formactions">
        <button type="button" className="editclient" onClick={aoFechar}>
          Cancelar
        </button>
        <button className="primary" type="submit" disabled={enviando}>
          {enviando ? "Salvando…" : "Salvar produto"}
        </button>
      </div>
    </form>
  );
}
