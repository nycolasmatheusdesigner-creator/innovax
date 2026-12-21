import { Shell } from "@/components/Shell";
import { ROTULO_PERFIL, exigirUsuario } from "@/lib/auth";

export default async function LayoutInterno({ children }: { children: React.ReactNode }) {
  const usuario = await exigirUsuario();
  return (
    <Shell nome={usuario.nome} perfilRotulo={ROTULO_PERFIL[usuario.perfil]} dono={usuario.perfil === "dono"}>
      {children}
    </Shell>
  );
}
