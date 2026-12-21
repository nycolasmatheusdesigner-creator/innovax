import { describe, expect, it } from "vitest";
import { areaEmM2, centimetros, melhorBobina, metros, totalPorArea } from "./bobina";
import { cabeNaLaser, decidirLaser } from "./laser";

const BOBINAS = [metros("1.00"), metros("1.20"), metros("1.50")];

describe("bobina — exemplos do documento", () => {
  it("referência: 2,40 × 0,80 m, cliente final R$80/m² → bobina 1,00 m, 2,40 m², R$192,00, sobra 0,48 m²", () => {
    const r = melhorBobina({ largura: metros("2.40"), altura: metros("0.80"), quantidade: 1, bobinas: BOBINAS })!;
    expect(r.bobina).toBe(metros("1.00"));
    expect(r.faixas).toBe(1);
    expect(areaEmM2(r.areaPecas)).toBe("1.9200");
    expect(areaEmM2(r.areaConsumida)).toBe("2.4000");
    expect(areaEmM2(r.sobra)).toBe("0.4800");
    expect(totalPorArea("80.00", r.areaConsumida)).toBe(19200n);
    expect(totalPorArea("80.00", r.areaPecas)).toBe(15360n); // só a área do adesivo: R$153,60
    expect(totalPorArea("30.00", r.areaConsumida)).toBe(7200n); // custo Inovar: R$72,00
  });

  it("várias peças: 10 × 0,45 × 0,45 m na bobina de 1,00 m → 2 por fileira, 5 fileiras, 2,25 m²", () => {
    const r = melhorBobina({ largura: metros("0.45"), altura: metros("0.45"), quantidade: 10, bobinas: [metros("1.00")] })!;
    expect(r.pecasPorFileira).toBe(2);
    expect(r.fileiras).toBe(5);
    expect(areaEmM2(r.areaConsumida)).toBe("2.2500");
    expect(areaEmM2(r.areaPecas)).toBe("2.0250");
  });

  it("gira a peça quando a outra posição gasta menos", () => {
    const r = melhorBobina({ largura: metros("0.80"), altura: metros("2.40"), quantidade: 1, bobinas: BOBINAS })!;
    expect(r.bobina).toBe(metros("1.00"));
    expect(areaEmM2(r.areaConsumida)).toBe("2.4000");
  });

  it("margem de corte soma em cada lado antes do cálculo", () => {
    const r = melhorBobina({
      largura: metros("2.40"),
      altura: metros("0.98"),
      quantidade: 1,
      bobinas: BOBINAS,
      margemCorte: centimetros("2"),
    })!;
    // 0,98 + 2 × 0,02 = 1,02 não cabe mais na de 1,00 → vai para a de 1,20.
    expect(r.bobina).toBe(metros("1.20"));
    expect(r.comprimento).toBe(metros("2.44"));
  });

  it("peça maior que a bobina mais larga (3,00 × 2,00 m) usa emenda com sobreposição", () => {
    const r = melhorBobina({
      largura: metros("3.00"),
      altura: metros("2.00"),
      quantidade: 1,
      bobinas: BOBINAS,
      sobreposicaoEmenda: centimetros("2"),
    })!;
    expect(r.faixas).toBeGreaterThan(1);
    expect(r.areaConsumida).toBeGreaterThanOrEqual(r.areaPecas);
    // 2,00 atravessando a bobina de 1,20: 1,20 + 0,82 (com 2 cm de sobreposição) → a última
    // faixa vai na de 1,00 → (1,20 + 1,00) × 3,00 = 6,60 m². Melhor que 1,50 + 1,00 = 7,50 m².
    expect(r.bobina).toBe(metros("1.20"));
    expect(r.faixas).toBe(2);
    expect(areaEmM2(r.areaConsumida)).toBe("6.6000");
  });

  it("com sobreposição zero, não troca a peça inteira por emenda", () => {
    const r = melhorBobina({ largura: metros("2.40"), altura: metros("0.80"), quantidade: 1, bobinas: [metros("1.20")] })!;
    expect(r.faixas).toBe(1);
    expect(areaEmM2(r.areaConsumida)).toBe("2.8800");
  });

  it("entradas inválidas não calculam", () => {
    expect(melhorBobina({ largura: 0, altura: metros("1"), quantidade: 1, bobinas: BOBINAS })).toBeNull();
    expect(melhorBobina({ largura: metros("1"), altura: metros("1"), quantidade: 1.5, bobinas: BOBINAS })).toBeNull();
    expect(melhorBobina({ largura: metros("1"), altura: metros("1"), quantidade: 1, bobinas: [] })).toBeNull();
  });
});

describe("laser — máquina 60 × 40 cm", () => {
  const maquina = { largura: centimetros("60"), altura: centimetros("40") };

  it("testa as duas posições", () => {
    expect(cabeNaLaser(centimetros("50"), centimetros("30"), maquina.largura, maquina.altura)).toBe(true);
    expect(cabeNaLaser(centimetros("30"), centimetros("50"), maquina.largura, maquina.altura)).toBe(true);
    expect(cabeNaLaser(centimetros("70"), centimetros("40"), maquina.largura, maquina.altura)).toBe(false);
    expect(cabeNaLaser(metros("1.00"), metros("0.30"), maquina.largura, maquina.altura)).toBe(false);
  });

  it("cabe na máquina → produção na casa", () => {
    const d = decidirLaser({
      largura: centimetros("50"),
      altura: centimetros("30"),
      quantidade: 1,
      maquina,
      materialCentavos: 1000n,
      minutosPorPeca: null,
      precoMinuto4: null,
      deslocamentoCentavos: null,
      prontoCentavos: null,
    });
    expect(d.cabe).toBe(true);
    expect(d.sugerida).toBe("na_casa");
  });

  it("não cabe → compara material + minutos com produto pronto e sugere o mais barato", () => {
    const base = {
      largura: centimetros("70"),
      altura: centimetros("40"),
      quantidade: 2,
      maquina,
      materialCentavos: 4000n, // R$40 de material
      minutosPorPeca: "4.5",
      precoMinuto4: 30000n, // R$3/min → 9 min = R$27
      deslocamentoCentavos: 1500n, // R$15
    };
    const caro = decidirLaser({ ...base, prontoCentavos: 10000n }); // 2 × R$50 = R$100
    expect(caro.opcoes.find((o) => o.forma === "material_minutos")?.custoCentavos).toBe(8200n);
    expect(caro.sugerida).toBe("material_minutos");
    const barato = decidirLaser({ ...base, prontoCentavos: 6000n }); // R$60
    expect(barato.sugerida).toBe("pronto");
  });

  it("sem dados de custo não inventa valor", () => {
    const d = decidirLaser({
      largura: centimetros("70"),
      altura: centimetros("40"),
      quantidade: 1,
      maquina,
      materialCentavos: null,
      minutosPorPeca: null,
      precoMinuto4: 30000n,
      deslocamentoCentavos: null,
      prontoCentavos: null,
    });
    expect(d.sugerida).toBeNull();
    expect(d.opcoes.every((o) => o.custoCentavos === null)).toBe(true);
  });
});
