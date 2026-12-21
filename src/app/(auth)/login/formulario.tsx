"use client";

import Link from "next/link";
import { useEnvio } from "@/components/useEnvio";
import { entrar, type EstadoAuth } from "../actions";
import { CampoEmail, CampoSenha, SetaEntrar } from "../campos";

export function FormularioLogin({ aviso }: { aviso?: string }) {
  const [estado, acao, enviando] = useEnvio<EstadoAuth>(entrar, {});
  return (
    <form onSubmit={acao}>
      <CampoEmail />
      <CampoSenha id="senha" rotulo="Senha" placeholder="Digite sua senha" autoComplete="current-password" />
      <div className="between">
        <label className="remember">
          <input type="checkbox" name="lembrar_sessao"/> Lembrar meu acesso
        </label>
        <Link href="/recuperar-senha">Esqueci minha senha</Link>
      </div>
      <button className="submit" type="submit" disabled={enviando}>
        {enviando ? "Entrando…" : "Entrar no sistema"} <SetaEntrar />
      </button>
      <div className="message" role="status">
        {estado.erro ?? aviso ?? ""}
      </div>
    </form>
  );
}
