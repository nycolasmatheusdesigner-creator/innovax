"use client";

import { startTransition, useActionState } from "react";

// Envia o formulário por Server Action sem o reset automático do React 19,
// para que o usuário não perca o que digitou quando a validação falha.
export function useEnvio<E>(acao: (estado: Awaited<E>, dados: FormData) => Promise<E>, inicial: Awaited<E>) {
  const [estado, enviar, enviando] = useActionState<E, FormData>(acao, inicial);
  const aoEnviar = (evento: React.FormEvent<HTMLFormElement>) => {
    evento.preventDefault();
    const dados = new FormData(evento.currentTarget);
    startTransition(() => enviar(dados));
  };
  return [estado, aoEnviar, enviando] as const;
}
