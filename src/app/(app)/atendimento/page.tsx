import { redirect } from "next/navigation";

// As conversas do Atendimento chegam numa etapa futura; por enquanto o módulo abre a venda rápida.
export default function PaginaAtendimento() {
  redirect("/atendimento/venda-rapida");
}
