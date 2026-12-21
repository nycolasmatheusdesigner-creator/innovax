import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { exigirEquipe } from "@/lib/auth";
import { carregarOrcamento, dadosEditor } from "../dados";
import { EditorOrcamento } from "../editor";

export const metadata: Metadata = { title: "Orçamento" };

export default async function PaginaOrcamento({ params }: PageProps<"/orcamentos/[id]">) {
  const usuario = await exigirEquipe();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const orcamento = await carregarOrcamento(id, usuario);
  if (!orcamento) notFound();
  const dados = await dadosEditor(usuario, {
    clienteId: orcamento.cliente_id,
    tabelaId: orcamento.tabela_id,
    produtoIds: orcamento.itens.flatMap((i) => [i.produto_id, ...i.adicionais.map((a) => a.produto_id)]),
  });
  // A chave remonta a tela quando o orçamento muda de versão ou de situação.
  return (
    <EditorOrcamento
      key={`${orcamento.id}-${orcamento.versao}-${orcamento.status}-${orcamento.desconto_pendente}`}
      dados={dados}
      inicial={orcamento}
      usuarioNome={usuario.nome}
    />
  );
}
