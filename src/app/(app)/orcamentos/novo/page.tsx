import type { Metadata } from "next";
import { z } from "zod";
import { exigirEquipe } from "@/lib/auth";
import { carregarOrcamento, dadosEditor } from "../dados";
import { EditorOrcamento } from "../editor";

export const metadata: Metadata = { title: "Novo orçamento" };

export default async function PaginaNovoOrcamento({ searchParams }: PageProps<"/orcamentos/novo">) {
  const usuario = await exigirEquipe();
  const { de } = await searchParams;
  // "Duplicar orçamento": copia o de origem para um rascunho novo (preços recalculados ao salvar).
  const copia = typeof de === "string" && z.uuid().safeParse(de).success ? await carregarOrcamento(de, usuario) : null;
  const dados = await dadosEditor(usuario, {
    clienteId: copia?.cliente_id,
    tabelaId: copia?.tabela_id,
    produtoIds: copia?.itens.flatMap((i) => [i.produto_id, ...i.adicionais.map((a) => a.produto_id)]),
  });
  return <EditorOrcamento key={copia?.id ?? "novo"} dados={dados} inicial={null} copia={copia} usuarioNome={usuario.nome} />;
}
