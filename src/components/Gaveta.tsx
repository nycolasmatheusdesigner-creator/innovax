"use client";

import { useEffect, useRef } from "react";

// Painel lateral de cadastro (.clientdialog das referências 03–06).
export function Gaveta({
  aberta,
  aoFechar,
  rotulo,
  children,
}: {
  aberta: boolean;
  aoFechar: () => void;
  rotulo: string;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (aberta && !dialog.open) dialog.showModal();
    if (!aberta && dialog.open) dialog.close();
  }, [aberta]);

  return (
    <dialog ref={ref} className="clientdialog" aria-label={rotulo} onClose={aoFechar}>
      {aberta && children}
    </dialog>
  );
}

export function iniciais(nome: string, modo: "palavras" | "letras" = "palavras") {
  if (modo === "letras") return nome.slice(0, 2).toUpperCase();
  return nome
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((parte) => parte[0])
    .join("")
    .toUpperCase();
}

export function ErroCampo({ campos, nome }: { campos?: Record<string, string>; nome: string }) {
  const mensagem = campos?.[nome];
  if (!mensagem) return null;
  return <span className="fielderror">{mensagem}</span>;
}
