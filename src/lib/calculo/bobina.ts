// Cálculo de bobina (documento do sistema, "Sobra de material").
// Medidas em inteiros de 0,1 mm (1 m = 10000) para não depender de float.

export const UM_METRO = 10000;

/** "2,40" | "2.4" | 2.4 → 24000 (décimos de milímetro). */
export function metros(valor: string | number): number {
  const texto = (typeof valor === "number" ? valor.toFixed(4) : valor.trim().replace(",", ".")) || "0";
  const [inteiro, fracao = ""] = texto.split(".");
  return Number(inteiro) * UM_METRO + Number(fracao.slice(0, 4).padEnd(4, "0"));
}

export const centimetros = (valor: string | number) => Math.round(metros(valor) / 100);

export type EntradaBobina = {
  largura: number; // décimos de mm
  altura: number;
  quantidade: number;
  bobinas: number[]; // larguras disponíveis, décimos de mm
  margemCorte?: number; // por lado, décimos de mm
  sobreposicaoEmenda?: number; // décimos de mm
};

export type ResultadoBobina = {
  bobina: number;
  girada: boolean; // true = a altura da peça atravessa a bobina
  pecasPorFileira: number;
  fileiras: number;
  comprimento: number; // comprimento de bobina usado, décimos de mm
  faixas: number; // > 1 quando há emenda
  areaPecas: number; // décimos de mm²
  areaConsumida: number;
  sobra: number;
};

type Opcao = ResultadoBobina;

function semEmenda(atravessa: number, corre: number, qtd: number, bobina: number): Omit<Opcao, "areaPecas" | "sobra" | "girada"> | null {
  if (atravessa > bobina) return null;
  const pecasPorFileira = Math.max(1, Math.floor(bobina / atravessa));
  const fileiras = Math.ceil(qtd / pecasPorFileira);
  const comprimento = fileiras * corre;
  return { bobina, pecasPorFileira, fileiras, comprimento, faixas: 1, areaConsumida: bobina * comprimento };
}

// Peça mais larga que a bobina: divide em faixas com sobreposição; a última faixa
// usa a menor bobina que cobre o restante.
function comEmenda(atravessa: number, corre: number, qtd: number, bobina: number, bobinas: number[], sobreposicao: number) {
  if (bobina <= sobreposicao) return null;
  const faixas = Math.ceil((atravessa - sobreposicao) / (bobina - sobreposicao));
  if (faixas < 2) return null;
  const totalCoberto = atravessa + (faixas - 1) * sobreposicao;
  const restante = totalCoberto - (faixas - 1) * bobina;
  const ultima = bobinas.filter((b) => b >= restante).sort((a, b) => a - b)[0] ?? bobina;
  const larguraConsumida = (faixas - 1) * bobina + ultima;
  return {
    bobina,
    pecasPorFileira: 1,
    fileiras: qtd,
    comprimento: corre * qtd * faixas,
    faixas,
    areaConsumida: larguraConsumida * corre * qtd,
  };
}

/** Testa as duas posições em cada bobina (com e sem emenda) e devolve a que gasta menos material. */
export function melhorBobina(entrada: EntradaBobina): ResultadoBobina | null {
  const margem = entrada.margemCorte ?? 0;
  const sobreposicao = entrada.sobreposicaoEmenda ?? 0;
  const w = entrada.largura + 2 * margem;
  const h = entrada.altura + 2 * margem;
  const qtd = entrada.quantidade;
  const bobinas = [...new Set(entrada.bobinas.filter((b) => b > 0))];
  if (w <= 0 || h <= 0 || qtd <= 0 || !Number.isInteger(qtd) || bobinas.length === 0) return null;

  const areaPecas = entrada.largura * entrada.altura * qtd;
  let melhor: Opcao | null = null;

  // Emenda só entra quando a peça não cabe inteira em nenhuma bobina, em nenhuma posição.
  for (const comEmendaPermitida of [false, true]) {
    for (const bobina of bobinas) {
      for (const girada of [false, true]) {
        const atravessa = girada ? h : w;
        const corre = girada ? w : h;
        const opcao = comEmendaPermitida
          ? comEmenda(atravessa, corre, qtd, bobina, bobinas, sobreposicao)
          : semEmenda(atravessa, corre, qtd, bobina);
        if (!opcao) continue;
        const candidato: Opcao = { ...opcao, girada, areaPecas, sobra: opcao.areaConsumida - areaPecas };
        if (
          !melhor ||
          candidato.areaConsumida < melhor.areaConsumida ||
          (candidato.areaConsumida === melhor.areaConsumida && candidato.faixas < melhor.faixas)
        ) {
          melhor = candidato;
        }
      }
    }
    if (melhor) break;
  }
  return melhor;
}

/** Área em m² com 4 casas, para exibir ("2.4000"). */
export function areaEmM2(area: number): string {
  const centesimos = BigInt(area) * 10000n;
  const divisor = BigInt(UM_METRO) * BigInt(UM_METRO);
  const arredondado = (centesimos * 2n + divisor) / (2n * divisor);
  const inteiro = arredondado / 10000n;
  const fracao = (arredondado % 10000n).toString().padStart(4, "0");
  return `${inteiro}.${fracao}`;
}

/** Preço por m² (texto decimal, ex. "80.00") × área → total em centavos, arredondado meio para cima. */
export function totalPorArea(precoM2: string, area: number): bigint {
  const [inteiro, fracao = ""] = precoM2.split(".");
  const centavosM2 = BigInt(inteiro) * 100n + BigInt(fracao.slice(0, 2).padEnd(2, "0"));
  const divisor = BigInt(UM_METRO) * BigInt(UM_METRO);
  return (centavosM2 * BigInt(area) * 2n + divisor) / (2n * divisor);
}
