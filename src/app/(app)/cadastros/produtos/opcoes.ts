export const UNIDADES = [
  { valor: "m2", rotulo: "m²" },
  { valor: "metro_linear", rotulo: "metro linear" },
  { valor: "unidade", rotulo: "unidade" },
  { valor: "milheiro", rotulo: "milheiro" },
] as const;

export const TIPOS = [
  { valor: "feito_na_casa", rotulo: "Feito na casa" },
  { valor: "terceirizado", rotulo: "Terceirizado" },
] as const;

export const FORMAS_LASER = [
  { valor: "na_casa", rotulo: "Na casa (cabe na nossa laser)" },
  { valor: "material_minutos", rotulo: "Levar material + minutos de corte" },
  { valor: "pronto", rotulo: "Produto pronto do terceirizado" },
] as const;

export const PAPEIS = [
  { valor: "principal", rotulo: "Produto ou serviço principal" },
  { valor: "adicional", rotulo: "Adicional (laminação, refile, ilhós...)" },
  { valor: "aplicacao", rotulo: "Aplicação / instalação" },
] as const;

export const rotuloPapel = (p: string) => PAPEIS.find((x) => x.valor === p)?.rotulo ?? p;

export const CATEGORIAS_PRODUTO = [
  "Adesivo",
  "Lona",
  "Placa",
  "Acrílico",
  "Letreiro",
  "Impressos",
  "Brindes",
  "Serviços",
  "Outros",
] as const;

export type Unidade = (typeof UNIDADES)[number]["valor"];
export type Tipo = (typeof TIPOS)[number]["valor"];
export type FormaLaser = (typeof FORMAS_LASER)[number]["valor"];

export const rotuloUnidade = (u: string) => UNIDADES.find((x) => x.valor === u)?.rotulo ?? u;
export const rotuloTipo = (t: string) => TIPOS.find((x) => x.valor === t)?.rotulo ?? t;
export const usaBobina = (u: string) => u === "m2" || u === "metro_linear";
