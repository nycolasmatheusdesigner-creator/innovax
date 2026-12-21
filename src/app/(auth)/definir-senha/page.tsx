"use client";

import { useEnvio } from "@/components/useEnvio";
import { definirSenha, type EstadoAuth } from "../actions";
import { CampoSenha, SetaEntrar } from "../campos";

export default function PaginaDefinirSenha() {
  const [estado, acao, enviando] = useEnvio<EstadoAuth>(definirSenha, {});
  return (
    <>
      <h1>Crie sua senha</h1>
      <p className="login-intro">Use pelo menos 8 caracteres.</p>
      <form onSubmit={acao}>
        <CampoSenha id="senha" rotulo="Nova senha" placeholder="Digite a nova senha" autoComplete="new-password" />
        <CampoSenha id="confirmacao" rotulo="Confirme a senha" placeholder="Repita a nova senha" autoComplete="new-password" />
        <button className="submit" type="submit" disabled={enviando}>
          {enviando ? "Salvando…" : "Salvar e entrar"} <SetaEntrar />
        </button>
        <div className="message" role="status">
          {estado.erro ?? ""}
        </div>
      </form>
    </>
  );
}
