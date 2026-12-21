import { writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { type OrcamentoPdf, gerarPdfOrcamento } from "./pdf";

const base: OrcamentoPdf = {
  numero: "2026-0001",
  emissao: "2026-12-19",
  validade_ate: "2026-12-26",
  cliente_nome: "Santana Pneus e Acessórios Automotivos Ltda.",
  cliente_endereco: "Av. Exemplo, 123 — Centro",
  prazo_texto: "Até 5 dias úteis após aprovação da arte e pagamento da entrada.",
  condicao: "padrao",
  condicao_texto: null,
  observacoes: "Produção iniciada após aprovação da arte. Alterações de medidas ou escopo poderão exigir novo orçamento.",
  subtotal: 192,
  desconto: 0,
  total: 192,
  rodape: "Comunicação visual | Simão Dias - SE | @innovax_grafica",
  itens: [
    {
      descricao: "Adesivo vinil impresso",
      unidade: "m2",
      largura_m: 2.4,
      altura_m: 0.8,
      quantidade: 1,
      base: 2.4,
      preco_unitario: 80,
      total_produto: 192,
      adicionais: [],
    },
  ],
};

// Lê o texto bruto do PDF (sem compressão de fluxos de texto não dá para buscar; checamos metadados e tamanho).
describe("PDF do orçamento", () => {
  it("gera A4 com o orçamento de referência", async () => {
    const pdf = await gerarPdfOrcamento(base);
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(20000);
    if (process.env.SALVAR_PDF) await writeFile(`${process.env.SALVAR_PDF}/orcamento-1-item.pdf`, pdf);
  });

  it("25 itens com nomes longos, adicionais e desconto quebram em várias páginas", async () => {
    const itens = Array.from({ length: 25 }, (_, n) => ({
      descricao: `Placa em ACM com impressão digital e laminação fosca — modelo ${n + 1} para fachada principal com acabamento especial`,
      unidade: "m2",
      largura_m: 3,
      altura_m: 1.8,
      quantidade: 2,
      base: 10.8,
      preco_unitario: 210,
      total_produto: 2268,
      adicionais:
        n % 3 === 0
          ? [
              { descricao: "Laminação", unidade: "m2", base: 10.8, preco_unitario: 15, total: 162, incluso: false },
              { descricao: "Aplicação", unidade: "m2", base: 10.8, preco_unitario: 0, total: 0, incluso: true },
            ]
          : [],
    }));
    const pdf = await gerarPdfOrcamento({ ...base, itens, subtotal: 58050, desconto: 50, total: 58000, observacoes: "Observação longa. ".repeat(40) });
    const paginas = (pdf.toString("latin1").match(/\/Type \/Page\b/g) ?? []).length;
    expect(paginas).toBeGreaterThanOrEqual(3);
    if (process.env.SALVAR_PDF) await writeFile(`${process.env.SALVAR_PDF}/orcamento-25-itens.pdf`, pdf);
  });
});
