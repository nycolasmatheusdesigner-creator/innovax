// Cálculo do orçamento (etapa 2). Função pura: a tela usa para a prévia e o servidor
// recalcula tudo ao salvar. Custos só entram quando `contexto.custo` existe (dono ou servidor).
import { centimetros, melhorBobina, metros } from "@/lib/calculo/bobina";
import { type DecisaoLaser, type FormaLaser, decidirLaser } from "@/lib/calculo/laser";
import { ESCALA_BASE, decimalParaInt, dividir } from "./numeros";

export type Unidade = "m2" | "metro_linear" | "unidade" | "milheiro";
export type Papel = "principal" | "adicional" | "aplicacao";

export const CATEGORIA_LASER = "Corte a laser";

export type ProdutoOrc = {
  id: string;
  nome: string;
  unidade: Unidade;
  papel: Papel;
  cobrar_area_consumida: boolean;
  margem_corte_cm: string;
  sobreposicao_emenda_cm: string;
  usa_laser: boolean;
  tempo_corte_min: string | null;
  forma_laser_padrao: FormaLaser | null;
  precos: Record<string, string>; // tabela_id → "80.00"
  larguras_padrao: string[]; // larguras do fornecedor padrão (sem revelar o fornecedor)
};

export type CustoOrc = { id: string; fornecedor_id: string | null; custo: string | null; padrao: boolean };
export type FornecedorOrc = {
  nome: string;
  categoria: string;
  preco_minuto_corte: string | null;
  frete_padrao: string | null;
};

// Dados privados: só montados para o dono e no servidor.
export type DadosCusto = {
  custos: Record<string, CustoOrc[]>;
  larguras: Record<string, { fornecedor_id: string | null; largura_m: string }[]>;
  fornecedores: Record<string, FornecedorOrc>;
};

export type Contexto = {
  produtos: Record<string, ProdutoOrc>;
  tabela: { id: string; nome: string; inclui_aplicacao: boolean };
  laser: { largura_cm: string; altura_cm: string };
  custo?: DadosCusto;
};

export type ItemEntrada = {
  produto_id: string;
  largura: string; // metros, decimal com ponto ("2.40"); "" quando não se aplica
  altura: string;
  quantidade: number;
  adicionais: { produto_id: string; quantidade: string }[];
  com_aplicacao: boolean;
  // Escolhas do dono (ignoradas para a atendente no servidor)
  so_area_peca: boolean;
  custo_id: string | null;
  aplicacao_custo_id: string | null;
  forma_laser: FormaLaser | null;
  minutos_corte: string;
  // Preços de um orçamento já salvo (mantidos até alguém pedir para atualizar)
  travado?: { preco_unitario: string; adicionais: Record<string, string> } | null;
};

export type LinhaAdicional = {
  produto_id: string;
  descricao: string;
  unidade: Unidade;
  base: bigint;
  preco_unitario: bigint;
  total: bigint;
  incluso: boolean;
  custo: bigint | null;
  fornecedor_nome: string | null;
  fornecedor_id: string | null; // null = produção interna / equipe
};

export type CustoItem = {
  produto_custo_id: string | null;
  fornecedor_nome: string | null;
  fornecedor_id: string | null; // fornecedor do produto (null = produção interna)
  custo_fornecedor: bigint | null; // parte do custo do produto paga a esse fornecedor
  custo_unitario4: bigint | null;
  base_custo: bigint;
  custo_produto: bigint | null;
  custo_adicionais: bigint | null;
  custo_total: bigint | null;
  forma_laser: FormaLaser | null;
  laser: (DecisaoLaser & { fornecedor_nome: string | null }) | null;
  escolhas: { so_area_peca: boolean; custo_id: string | null; aplicacao_custo_id: string | null; forma_laser: FormaLaser | null; minutos_corte: string };
};

export type ItemCalculado = {
  ok: true;
  produto_id: string;
  descricao: string;
  unidade: Unidade;
  largura: number | null; // décimos de mm
  altura: number | null;
  quantidade: number;
  base: bigint;
  area_pecas: bigint | null;
  area_consumida: bigint | null;
  bobina: number | null;
  faixas: number | null;
  cobrou_area_consumida: boolean | null;
  com_aplicacao: boolean;
  preco_unitario: bigint;
  total_produto: bigint;
  adicionais: LinhaAdicional[];
  total_adicionais: bigint;
  total: bigint;
  custo: CustoItem | null;
};

export type FalhaItem = { ok: false; erro: string };

const falha = (erro: string): FalhaItem => ({ ok: false, erro });
const UM_METRO_BASE = 10_000n; // décimos de mm → base 1e-8 de metro

function custo4(c: CustoOrc | undefined) {
  return c ? decimalParaInt(c.custo, 4) : null;
}

/** custo unitário (1/10000 R$) × base (1e-8) → centavos. */
function custoVezesBase(c4: bigint | null, base: bigint): bigint | null {
  return c4 === null ? null : dividir(c4 * base, ESCALA_BASE * 100n);
}

function somaOuNula(valores: (bigint | null)[]): bigint | null {
  return valores.some((v) => v === null) ? null : valores.reduce<bigint>((a, v) => a + (v as bigint), 0n);
}

export function aplicacaoDisponivel(ctx: Contexto): ProdutoOrc | undefined {
  return Object.values(ctx.produtos)
    .filter((p) => p.papel === "aplicacao")
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))[0];
}

export function calcularItem(ctx: Contexto, e: ItemEntrada): ItemCalculado | FalhaItem {
  const p = ctx.produtos[e.produto_id];
  if (!p || p.papel !== "principal") return falha("Produto indisponível. Escolha outro.");
  const precoTexto = e.travado?.preco_unitario ?? p.precos[ctx.tabela.id];
  const preco = decimalParaInt(precoTexto, 2);
  if (preco === null) return falha(`${p.nome} não tem preço na tabela ${ctx.tabela.nome}.`);
  if (!Number.isInteger(e.quantidade) || e.quantidade < 1 || e.quantidade > 100000) {
    return falha("Quantidade deve ser um número inteiro entre 1 e 100.000.");
  }
  const q = e.quantidade;
  const largura = e.largura ? metros(e.largura) : 0;
  const altura = e.altura ? metros(e.altura) : 0;
  if (!Number.isFinite(largura) || !Number.isFinite(altura) || largura < 0 || altura < 0 || largura > 1_000_000 || altura > 1_000_000) {
    return falha("Medidas inválidas.");
  }

  // Fonte de custo e larguras de bobina: escolha do dono ou o custo padrão.
  const custosProduto = ctx.custo?.custos[p.id] ?? [];
  const fonte = custosProduto.find((c) => c.id === e.custo_id) ?? custosProduto.find((c) => c.padrao);
  const larguras = ctx.custo
    ? (ctx.custo.larguras[p.id] ?? [])
        .filter((l) => l.fornecedor_id === null || l.fornecedor_id === (fonte?.fornecedor_id ?? null))
        .map((l) => l.largura_m)
    : p.larguras_padrao;
  const bobinas = [...new Set(larguras.map((l) => metros(l)))].filter((b) => b > 0);

  let base: bigint;
  let baseCusto: bigint;
  let areaPecas: bigint | null = null;
  let areaConsumida: bigint | null = null;
  let bobina: number | null = null;
  let faixas: number | null = null;
  let cobrouConsumida: boolean | null = null;

  const usarBobina = (larg: number, alt: number) =>
    melhorBobina({
      largura: larg,
      altura: alt,
      quantidade: q,
      bobinas,
      margemCorte: centimetros(p.margem_corte_cm),
      sobreposicaoEmenda: centimetros(p.sobreposicao_emenda_cm),
    });

  if (p.unidade === "m2") {
    if (!largura || !altura) return falha("Informe largura e altura.");
    areaPecas = BigInt(largura) * BigInt(altura) * BigInt(q);
    if (bobinas.length) {
      const r = usarBobina(largura, altura);
      if (!r) return falha("Não foi possível encaixar a peça nas bobinas cadastradas.");
      areaConsumida = BigInt(r.areaConsumida);
      bobina = r.bobina;
      faixas = r.faixas;
      cobrouConsumida = p.cobrar_area_consumida && !e.so_area_peca;
      base = cobrouConsumida ? areaConsumida : areaPecas;
      baseCusto = areaConsumida;
    } else {
      base = areaPecas;
      baseCusto = areaPecas;
    }
  } else if (p.unidade === "metro_linear") {
    if (!largura) return falha("Informe o comprimento.");
    if (altura && bobinas.length) {
      const r = usarBobina(largura, altura);
      if (!r) return falha("Não foi possível encaixar a peça nas bobinas cadastradas.");
      areaPecas = BigInt(largura) * BigInt(altura) * BigInt(q);
      areaConsumida = BigInt(r.areaConsumida);
      bobina = r.bobina;
      faixas = r.faixas;
      base = BigInt(r.comprimento) * UM_METRO_BASE;
    } else {
      base = BigInt(largura) * BigInt(q) * UM_METRO_BASE;
    }
    baseCusto = base;
  } else if (p.unidade === "milheiro") {
    base = (BigInt(q) * ESCALA_BASE) / 1000n;
    baseCusto = base;
  } else {
    base = BigInt(q) * ESCALA_BASE;
    baseCusto = base;
  }

  const totalProduto = dividir(preco * base, ESCALA_BASE);

  // Adicionais com preço na tabela do orçamento.
  const adicionais: LinhaAdicional[] = [];
  for (const a of e.adicionais) {
    const ad = ctx.produtos[a.produto_id];
    if (!ad || ad.papel !== "adicional") return falha("Adicional indisponível. Remova e escolha de novo.");
    const precoAd = decimalParaInt(e.travado?.adicionais[ad.id] ?? ad.precos[ctx.tabela.id], 2);
    if (precoAd === null) return falha(`${ad.nome} não tem preço na tabela ${ctx.tabela.nome}.`);
    let baseAd: bigint | null;
    if (ad.unidade === "m2") {
      if (p.unidade !== "m2") return falha(`${ad.nome} é cobrado por m² e só vale para itens por m².`);
      baseAd = base;
    } else if (ad.unidade === "metro_linear") {
      const m = decimalParaInt(a.quantidade, 4);
      baseAd = m === null || m === 0n ? null : m * UM_METRO_BASE;
    } else {
      const n = Number(a.quantidade);
      baseAd = Number.isInteger(n) && n > 0 && n <= 1_000_000
        ? (ad.unidade === "milheiro" ? (BigInt(n) * ESCALA_BASE) / 1000n : BigInt(n) * ESCALA_BASE)
        : null;
    }
    if (baseAd === null || baseAd === 0n) return falha(`Informe a quantidade de ${ad.nome}.`);
    const fonteAd = (ctx.custo?.custos[ad.id] ?? []).find((c) => c.padrao);
    adicionais.push({
      produto_id: ad.id,
      descricao: ad.nome,
      unidade: ad.unidade,
      base: baseAd,
      preco_unitario: precoAd,
      total: dividir(precoAd * baseAd, ESCALA_BASE),
      incluso: false,
      custo: ctx.custo ? custoVezesBase(custo4(fonteAd), baseAd) : null,
      fornecedor_nome: fonteAd?.fornecedor_id ? (ctx.custo?.fornecedores[fonteAd.fornecedor_id]?.nome ?? null) : "Produção interna",
      fornecedor_id: ctx.custo ? (fonteAd?.fornecedor_id ?? null) : null,
    });
  }

  // Aplicação inclusa na tabela: R$ 0 para o cliente, custo do instalador no lucro.
  const comAplicacao = ctx.tabela.inclui_aplicacao && p.unidade === "m2" && e.com_aplicacao;
  let aplicacaoSemCadastro = false;
  if (comAplicacao) {
    const ap = aplicacaoDisponivel(ctx);
    if (ap) {
      const custosAp = ctx.custo?.custos[ap.id] ?? [];
      const fonteAp = custosAp.find((c) => c.id === e.aplicacao_custo_id) ?? custosAp.find((c) => c.padrao);
      const baseAp = areaPecas ?? base;
      adicionais.push({
        produto_id: ap.id,
        descricao: ap.nome,
        unidade: "m2",
        base: baseAp,
        preco_unitario: 0n,
        total: 0n,
        incluso: true,
        custo: ctx.custo ? custoVezesBase(custo4(fonteAp), baseAp) : null,
        fornecedor_nome: fonteAp?.fornecedor_id ? (ctx.custo?.fornecedores[fonteAp.fornecedor_id]?.nome ?? null) : "Equipe INNOVAX",
        fornecedor_id: ctx.custo ? (fonteAp?.fornecedor_id ?? null) : null,
      });
    } else {
      aplicacaoSemCadastro = true;
    }
  }

  const totalAdicionais = adicionais.reduce((s, a) => s + a.total, 0n);

  let custo: CustoItem | null = null;
  if (ctx.custo) {
    const escolhas = {
      so_area_peca: e.so_area_peca,
      custo_id: e.custo_id,
      aplicacao_custo_id: e.aplicacao_custo_id,
      forma_laser: e.forma_laser,
      minutos_corte: e.minutos_corte,
    };
    let custoProduto: bigint | null;
    let fornecedorNome: string | null;
    let unitario4: bigint | null;
    let produtoCustoId: string | null;
    let fornecedorId: string | null = null;
    let custoFornecedor: bigint | null = null;
    let forma: FormaLaser | null = null;
    let laser: CustoItem["laser"] = null;

    if (p.usa_laser) {
      const interno = custosProduto.find((c) => c.fornecedor_id === null);
      const material = custoVezesBase(custo4(interno), baseCusto);
      const fornecedoresLaser = custosProduto.filter(
        (c) => c.fornecedor_id && ctx.custo!.fornecedores[c.fornecedor_id]?.categoria === CATEGORIA_LASER,
      );
      const minutos = e.minutos_corte || p.tempo_corte_min || null;
      const maquina = { largura: centimetros(ctx.laser.largura_cm), altura: centimetros(ctx.laser.altura_cm) };
      const medidasConhecidas = largura > 0 && altura > 0;
      const decisoes = (fornecedoresLaser.length ? fornecedoresLaser : [undefined]).map((c) => {
        const f = c?.fornecedor_id ? ctx.custo!.fornecedores[c.fornecedor_id] : undefined;
        const decisao = decidirLaser({
          largura: medidasConhecidas ? largura : Number.MAX_SAFE_INTEGER,
          altura: medidasConhecidas ? altura : Number.MAX_SAFE_INTEGER,
          quantidade: q,
          maquina,
          materialCentavos: material,
          minutosPorPeca: minutos,
          precoMinuto4: decimalParaInt(f?.preco_minuto_corte, 4),
          deslocamentoCentavos: decimalParaInt(f?.frete_padrao, 2),
          prontoCentavos: custoVezesBase(custo4(c), baseCusto),
        });
        return { decisao, fonte: c, fornecedor_nome: f?.nome ?? null };
      });
      const custoSugerido = (d: (typeof decisoes)[number]) =>
        d.decisao.opcoes.find((o) => o.forma === d.decisao.sugerida)?.custoCentavos ?? null;
      const melhor = decisoes.reduce((a, b) => {
        const ca = custoSugerido(a);
        const cb = custoSugerido(b);
        return cb !== null && (ca === null || cb < ca) ? b : a;
      });
      laser = { ...melhor.decisao, fornecedor_nome: melhor.fornecedor_nome };
      forma = melhor.decisao.cabe
        ? "na_casa"
        : (e.forma_laser && e.forma_laser !== "na_casa" ? e.forma_laser : null) ?? melhor.decisao.sugerida ?? p.forma_laser_padrao;
      if (!medidasConhecidas) forma = e.forma_laser ?? p.forma_laser_padrao ?? "na_casa";
      if (forma === "na_casa") {
        custoProduto = material;
        fornecedorNome = "Produção interna";
        unitario4 = custo4(interno);
        produtoCustoId = interno?.id ?? null;
      } else {
        custoProduto = melhor.decisao.opcoes.find((o) => o.forma === forma)?.custoCentavos ?? null;
        fornecedorNome = melhor.fornecedor_nome;
        unitario4 = forma === "pronto" ? custo4(melhor.fonte) : custo4(interno);
        produtoCustoId = melhor.fonte?.id ?? null;
        fornecedorId = melhor.fonte?.fornecedor_id ?? null;
        // Levando nosso material, o fornecedor recebe só o corte (minutos + deslocamento).
        custoFornecedor =
          forma === "pronto" ? custoProduto : custoProduto === null || material === null ? null : custoProduto - material;
      }
    } else {
      unitario4 = custo4(fonte);
      custoProduto = custoVezesBase(unitario4, baseCusto);
      fornecedorNome = fonte ? (fonte.fornecedor_id ? (ctx.custo.fornecedores[fonte.fornecedor_id]?.nome ?? null) : "Produção interna") : null;
      produtoCustoId = fonte?.id ?? null;
      fornecedorId = fonte?.fornecedor_id ?? null;
      custoFornecedor = fornecedorId ? custoProduto : null;
    }

    const custoAdicionais = aplicacaoSemCadastro ? null : somaOuNula(adicionais.map((a) => a.custo));
    custo = {
      produto_custo_id: produtoCustoId,
      fornecedor_nome: fornecedorNome,
      fornecedor_id: fornecedorId,
      custo_fornecedor: custoFornecedor,
      custo_unitario4: unitario4,
      base_custo: baseCusto,
      custo_produto: custoProduto,
      custo_adicionais: custoAdicionais,
      custo_total: somaOuNula([custoProduto, custoAdicionais]),
      forma_laser: p.usa_laser ? forma : null,
      laser,
      escolhas,
    };
  }

  return {
    ok: true,
    produto_id: p.id,
    descricao: p.nome,
    unidade: p.unidade,
    largura: largura || null,
    altura: altura || null,
    quantidade: q,
    base,
    area_pecas: areaPecas,
    area_consumida: areaConsumida,
    bobina,
    faixas,
    cobrou_area_consumida: cobrouConsumida,
    com_aplicacao: comAplicacao,
    preco_unitario: preco,
    total_produto: totalProduto,
    adicionais,
    total_adicionais: totalAdicionais,
    total: totalProduto + totalAdicionais,
    custo,
  };
}

export type Totais = {
  subtotal: bigint;
  desconto: bigint;
  total: bigint;
  rateio: bigint[];
  custo: bigint | null; // null = algum custo desconhecido
  custoConhecido: bigint;
  lucro: bigint | null;
  abaixoDoMinimo: boolean;
};

/** Soma os itens, rateia o desconto proporcionalmente (sobras de centavo nos maiores restos). */
export function totalizar(itens: ItemCalculado[], desconto: bigint, margemMinimaPct: string): Totais {
  const subtotal = itens.reduce((s, i) => s + i.total, 0n);
  const d = desconto > subtotal ? subtotal : desconto < 0n ? 0n : desconto;
  const rateio = itens.map(() => 0n);
  if (d > 0n && subtotal > 0n) {
    const partes = itens.map((i, idx) => ({ idx, valor: (d * i.total) / subtotal, resto: (d * i.total) % subtotal }));
    partes.forEach((p) => (rateio[p.idx] = p.valor));
    let falta = d - partes.reduce((s, p) => s + p.valor, 0n);
    for (const p of [...partes].sort((a, b) => (b.resto > a.resto ? 1 : b.resto < a.resto ? -1 : a.idx - b.idx))) {
      if (falta === 0n) break;
      if (rateio[p.idx] < itens[p.idx].total) {
        rateio[p.idx] += 1n;
        falta -= 1n;
      }
    }
  }
  const total = subtotal - d;
  const custos = itens.map((i) => i.custo?.custo_total ?? null);
  const custo = itens.every((i) => i.custo) ? somaOuNula(custos) : null;
  const custoConhecido = custos.reduce<bigint>((s, c) => s + (c ?? 0n), 0n);
  const lucro = custo === null ? null : total - custo;
  const minimo = decimalParaInt(margemMinimaPct, 2) ?? 3000n; // centésimos de %
  const abaixoDoMinimo = lucro !== null && (total <= 0n ? lucro < 0n || total === 0n : lucro * 10000n < minimo * total);
  return { subtotal, desconto: d, total, rateio, custo, custoConhecido, lucro, abaixoDoMinimo };
}

/** Desconto da atendente precisa de liberação do dono se a margem cair abaixo do mínimo ou o custo for desconhecido. */
export function descontoPrecisaLiberacao(t: Totais): boolean {
  if (t.desconto <= 0n) return false;
  if (t.total === 0n) return true;
  return t.custo === null || t.abaixoDoMinimo;
}
