"use client";

import Link from "next/link";
import { useEnvio } from "@/components/useEnvio";
import { recuperarSenha, type EstadoAuth } from "../actions";
import { CampoEmail, SetaEntrar } from "../campos";

export default function PaginaRecuperarSenha() {
  const [estado, acao, enviando] = useEnvio<EstadoAuth>(recuperarSenha, {});
  return (
    <>
      <h1>Recuperar senha</h1>
      <p className="login-intro">Informe seu e-mail para receber o link de uma nova senha.</p>
      <form onSubmit={acao}>
        <CampoEmail autoComplete="email" />
        <button className="submit" type="submit" disabled={enviando}>
          {enviando ? "Enviando…" : "Enviar link"} <SetaEntrar />
        </button>
        <div className={estado.ok ? "message ok" : "message"} role="status">
          {estado.erro ?? estado.ok ?? ""}
        </div>
        <Link className="back" href="/login">
          Voltar para o login
        </Link>
      </form>
    </>
  );
}
