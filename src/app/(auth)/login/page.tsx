import type { Metadata } from "next";
import { FormularioLogin } from "./formulario";

export const metadata: Metadata = { title: "Login" };

const AVISOS: Record<string, string> = {
  "sem-acesso": "Seu acesso não está ativo. Fale com um dos donos.",
  "link-invalido": "O link expirou ou já foi usado. Peça um novo link.",
};

export default async function PaginaLogin({ searchParams }: PageProps<"/login">) {
  const { motivo } = await searchParams;
  const aviso = typeof motivo === "string" ? AVISOS[motivo] : undefined;
  return (
    <>
      <h1>Bem-vindo de volta!</h1>
      <p className="login-intro">Acesse sua conta para continuar.</p>
      <FormularioLogin aviso={aviso} />
    </>
  );
}
