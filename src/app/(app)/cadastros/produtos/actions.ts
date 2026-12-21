"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { obterUsuario } from "@/lib/auth";
import {
  type EstadoForm,
  decimalObrigatorio,
  decimalOpcional,
  falhaBanco,
  falhaValidacao,
  semPermissao,
  textoObrigatorio,
} from "@/lib/acoes";
import { criarClienteServidor } from "@/lib/supabase/server";
import { CATEGORIAS_PRODUTO, FORMAS_LASER, PAPEIS, TIPOS, UNIDADES, usaBobina } from "./opcoes";

const uuidOuNulo = z.uuid().nullable();
const valores = <T extends readonly { valor: string }[]>(lista: T) =>
  lista.map((x) => x.valor) as unknown as [T[number]["valor"], ...T[number]["valor"][]];

const esquema = z
  .object({
    id: uuidOuNulo,
    nome: textoObrigatorio(200),
    categoria: z.union([z.enum(CATEGORIAS_PRODUTO), z.literal("")]).transform((v) => (v === "" ? null : v)),
    unidade: z.enum(valores(UNIDADES)),
    tipo: z.enum(valores(TIPOS)),
    papel: z.enum(valores(PAPEIS)),
    venda_rapida: z.boolean(),
    ativo: z.boolean(),
    cobrar_area_consumida: z.boolean(),
    margem_corte_cm: decimalObrigatorio(2, 100),
    sobreposicao_emenda_cm: decimalObrigatorio(2, 100),
    usa_laser: z.boolean(),
    tempo_corte_min: decimalOpcional(2, 100000),
    forma_laser_padrao: z.enum(valores(FORMAS_LASER)).nullable(),
    precos: z.array(z.object({ tabela_id: z.uuid(), preco: decimalOpcional(2, 10000000) })).max(100),
    custos: z
      .array(z.object({ id: uuidOuNulo, fornecedor_id: uuidOuNulo, custo: decimalOpcional(4, 10000000), padrao: z.boolean() }))
      .min(1, "Informe ao menos uma origem de custo.")
      .max(30),
    larguras: z
      .array(z.object({ fornecedor_id: uuidOuNulo, largura_m: decimalObrigatorio(3, 10) }))
      .max(50),
    faixas: z
      .array(
        z.object({
          tabela_id: z.uuid("Escolha a tabela da faixa."),
          a_partir_de: z.coerce
            .number("Informe a quantidade da faixa.")
            .int("Quantidade da faixa: número inteiro.")
            .min(2, "A faixa começa em 2 unidades ou mais.")
            .max(1000000, "Quantidade da faixa muito alta."),
          preco: decimalObrigatorio(2, 10000000),
        }),
      )
      .max(60)
      .default([]),
  })
  .superRefine((p, ctx) => {
    if (p.custos.filter((c) => c.padrao).length !== 1) {
      ctx.addIssue({ code: "custom", path: ["custos"], message: "Marque exatamente um custo padrão." });
    }
    if (p.tipo === "feito_na_casa" && (p.custos.length !== 1 || p.custos[0].fornecedor_id !== null)) {
      ctx.addIssue({ code: "custom", path: ["custos"], message: "Produto feito na casa tem só o custo interno." });
    }
    if (p.tipo === "terceirizado") {
      const ids = p.custos.map((c) => c.fornecedor_id);
      // Aplicação pode ter, além dos instaladores, um custo da própria equipe (sem fornecedor).
      const internosPermitidos = p.papel === "aplicacao" ? 1 : 0;
      if (ids.filter((id) => id === null).length > internosPermitidos) {
        ctx.addIssue({ code: "custom", path: ["custos"], message: "Selecione o fornecedor de cada custo." });
      } else if (new Set(ids).size !== ids.length) {
        ctx.addIssue({ code: "custom", path: ["custos"], message: "O mesmo fornecedor aparece mais de uma vez." });
      }
    }
    const chaves = p.larguras.map((l) => `${l.fornecedor_id}|${l.largura_m}`);
    if (new Set(chaves).size !== chaves.length) {
      ctx.addIssue({ code: "custom", path: ["larguras"], message: "Há larguras repetidas para o mesmo fornecedor." });
    }
    if (p.larguras.some((l) => l.largura_m === "0.000")) {
      ctx.addIssue({ code: "custom", path: ["larguras"], message: "A largura precisa ser maior que zero." });
    }
    const faixas = p.faixas.map((f) => `${f.tabela_id}|${f.a_partir_de}`);
    if (new Set(faixas).size !== faixas.length) {
      ctx.addIssue({ code: "custom", path: ["faixas"], message: "Há duas faixas com a mesma quantidade na mesma tabela." });
    }
    if (p.usa_laser && !p.forma_laser_padrao) {
      ctx.addIssue({ code: "custom", path: ["forma_laser_padrao"], message: "Escolha a forma padrão do corte a laser." });
    }
  });

export async function salvarProduto(_: EstadoForm, formData: FormData): Promise<EstadoForm> {
  const usuario = await obterUsuario();
  if (usuario?.perfil !== "dono") return semPermissao;

  let bruto: unknown;
  try {
    bruto = JSON.parse(String(formData.get("payload") ?? ""));
  } catch {
    return { erro: "Dados do formulário inválidos.", envio: Date.now() };
  }
  const dados = esquema.safeParse(bruto);
  if (!dados.success) return falhaValidacao(dados.error);

  const p = dados.data;
  const payload = {
    ...p,
    precos: p.precos.filter((x) => x.preco !== null),
    larguras: usaBobina(p.unidade) ? p.larguras : [],
    faixas: p.unidade === "unidade" ? p.faixas : [],
    forma_laser_padrao: p.usa_laser ? p.forma_laser_padrao : null,
    tempo_corte_min: p.usa_laser ? p.tempo_corte_min : null,
  };

  const supabase = await criarClienteServidor();
  const { error } = await supabase.rpc("salvar_produto", { p: payload });
  if (error) return falhaBanco(error);

  revalidatePath("/cadastros", "layout");
  return { ok: true, envio: Date.now() };
}
