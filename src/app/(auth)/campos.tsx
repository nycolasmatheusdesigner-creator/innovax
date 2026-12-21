"use client";

import { useState } from "react";

export function CampoEmail({ autoComplete = "username" }: { autoComplete?: string }) {
  return (
    <div className="field">
      <label htmlFor="email">E-mail</label>
      <div className="input-wrap">
        <svg className="input-icon" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3 7 9 6 9-6" />
        </svg>
        <input id="email" name="email" type="email" placeholder="seu@email.com.br" autoComplete={autoComplete} required />
      </div>
    </div>
  );
}

export function CampoSenha({
  id,
  rotulo,
  placeholder,
  autoComplete,
}: {
  id: string;
  rotulo: string;
  placeholder: string;
  autoComplete: string;
}) {
  const [mostrar, setMostrar] = useState(false);
  return (
    <div className="field">
      <label htmlFor={id}>{rotulo}</label>
      <div className="input-wrap">
        <svg className="input-icon" viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="10" width="16" height="11" rx="2" />
          <path d="M8 10V7a4 4 0 0 1 8 0v3" />
        </svg>
        <input
          id={id}
          name={id}
          type={mostrar ? "text" : "password"}
          placeholder={placeholder}
          autoComplete={autoComplete}
          required
        />
        <button
          className="eye"
          type="button"
          aria-label={mostrar ? "Ocultar senha" : "Mostrar senha"}
          aria-pressed={mostrar}
          onClick={() => setMostrar((v) => !v)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
            <circle cx="12" cy="12" r="3" />
          </svg>
        </button>
      </div>
    </div>
  );
}

export function SetaEntrar() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 12h14m-6-6 6 6-6 6" />
    </svg>
  );
}
