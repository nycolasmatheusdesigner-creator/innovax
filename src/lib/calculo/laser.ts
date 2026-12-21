// Decisão do corte a laser (documento do sistema, "Corte a laser: na casa ou terceirizado").
// Medidas em décimos de mm; dinheiro em centavos (bigint); preço do minuto em 1/10000 de real.

export type FormaLaser = "na_casa" | "material_minutos" | "pronto";

export function cabeNaLaser(largura: number, altura: number, maxLargura: number, maxAltura: number) {
  return (largura <= maxLargura && altura <= maxAltura) || (largura <= maxAltura && altura <= maxLargura);
}

export type EntradaLaser = {
  largura: number;
  altura: number;
  quantidade: number;
  maquina: { largura: number; altura: number };
  materialCentavos: bigint | null; // nosso material, quantidade toda
  minutosPorPeca: string | null; // decimal, ex. "4.5"
  precoMinuto4: bigint | null; // preço do minuto no terceirizado, em 1/10000 de real
  deslocamentoCentavos: bigint | null; // frete/deslocamento até o terceirizado
  prontoCentavos: bigint | null; // peças prontas no terceirizado, quantidade toda
};

export type OpcaoLaser = { forma: FormaLaser; custoCentavos: bigint | null; motivoSemCusto?: string };

export type DecisaoLaser = {
  cabe: boolean;
  opcoes: OpcaoLaser[];
  sugerida: FormaLaser | null;
};

/** minutos × quantidade × preço do minuto, em centavos (meio para cima). */
export function minutosVezesPreco(minutos: string, quantidade: number, precoMinuto4: bigint): bigint {
  const [inteiro, fracao = ""] = minutos.trim().replace(",", ".").split(".");
  const centesimos = BigInt(inteiro || "0") * 100n + BigInt(fracao.slice(0, 2).padEnd(2, "0"));
  const divisor = 10000n; // centésimos de minuto × 1/10000 de real → centavos
  return (centesimos * BigInt(quantidade) * precoMinuto4 * 2n + divisor) / (2n * divisor);
}

/** Se não couber na nossa máquina, calcula as duas formas terceirizadas e sugere a mais barata. */
export function decidirLaser(e: EntradaLaser): DecisaoLaser {
  if (cabeNaLaser(e.largura, e.altura, e.maquina.largura, e.maquina.altura)) {
    return {
      cabe: true,
      opcoes: [
        e.materialCentavos === null
          ? { forma: "na_casa", custoCentavos: null, motivoSemCusto: "Falta o custo do material." }
          : { forma: "na_casa", custoCentavos: e.materialCentavos },
      ],
      sugerida: "na_casa",
    };
  }

  const faltaMaterial = [
    e.materialCentavos === null && "custo do material",
    e.minutosPorPeca === null && "tempo de corte",
    e.precoMinuto4 === null && "preço do minuto",
  ].filter(Boolean);
  const materialMinutos: OpcaoLaser = faltaMaterial.length
    ? { forma: "material_minutos", custoCentavos: null, motivoSemCusto: `Falta ${faltaMaterial.join(", ")}.` }
    : {
        forma: "material_minutos",
        custoCentavos:
          e.materialCentavos! +
          minutosVezesPreco(e.minutosPorPeca!, e.quantidade, e.precoMinuto4!) +
          (e.deslocamentoCentavos ?? 0n),
      };
  const pronto: OpcaoLaser =
    e.prontoCentavos === null
      ? { forma: "pronto", custoCentavos: null, motivoSemCusto: "Falta o preço da peça pronta." }
      : { forma: "pronto", custoCentavos: e.prontoCentavos };

  const comCusto = [materialMinutos, pronto].filter((o) => o.custoCentavos !== null);
  const sugerida = comCusto.length
    ? comCusto.reduce((a, b) => (b.custoCentavos! < a.custoCentavos! ? b : a)).forma
    : null;
  return { cabe: false, opcoes: [materialMinutos, pronto], sugerida };
}
