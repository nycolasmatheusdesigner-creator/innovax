import { notFound } from "next/navigation";
import { exigirDono, exigirUsuario } from "@/lib/auth";
import { MODULOS_FUTUROS } from "@/lib/navegacao";

export default async function ModuloFuturo({ params }: PageProps<"/[modulo]">) {
  const { modulo } = await params;
  if (!Object.hasOwn(MODULOS_FUTUROS, modulo)) notFound();
  const info = MODULOS_FUTUROS[modulo];
  if (info.somenteDono) await exigirDono();
  else await exigirUsuario();

  return (
    <>
      <h1>{info.nome}</h1>
      <p>{info.descricao}</p>
      <div className="panel">
        <h2>Módulo {info.nome}</h2>
        <p>Este módulo será construído na etapa {info.etapa}.</p>
      </div>
    </>
  );
}
