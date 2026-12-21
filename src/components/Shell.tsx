"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { sair } from "@/app/(auth)/actions";
import { Icone } from "@/components/icones";
import { MENU, SUBMENU_CADASTROS, tituloDaRota } from "@/lib/navegacao";

type Props = {
  nome: string;
  perfilRotulo: string;
  dono: boolean;
  children: React.ReactNode;
};

function iniciais(nome: string) {
  const partes = nome.trim().split(/\s+/);
  const letras = partes.length > 1 ? partes[0][0] + partes[1][0] : nome.slice(0, 2);
  return letras.toUpperCase();
}

export function Shell({ nome, perfilRotulo, dono, children }: Props) {
  const pathname = usePathname();
  const emCadastros = pathname.startsWith("/cadastros");
  const [subAberto, setSubAberto] = useState(emCadastros);
  const [compacto, setCompacto] = useState(false);

  useEffect(() => {
    document.body.classList.toggle("compact", compacto);
  }, [compacto]);

  useEffect(() => {
    document.body.classList.remove("open");
  }, [pathname]);

  useEffect(() => {
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") document.body.classList.remove("open");
    };
    const telaPequena = window.matchMedia("(max-width:700px)");
    const aoMudar = (e: MediaQueryListEvent) => e.matches && setCompacto(false);
    document.addEventListener("keydown", aoTeclar);
    telaPequena.addEventListener("change", aoMudar);
    return () => {
      document.removeEventListener("keydown", aoTeclar);
      telaPequena.removeEventListener("change", aoMudar);
      document.body.classList.remove("compact", "open");
    };
  }, []);

  const abrirMenu = (aberto: boolean) => document.body.classList.toggle("open", aberto);

  function clicarCadastros() {
    if (compacto) {
      setCompacto(false);
      setSubAberto(true);
      return;
    }
    setSubAberto((v) => !v);
  }

  const menu = MENU.filter((item) => dono || !item.somenteDono);

  return (
    <>
      <div className="overlay" onClick={() => abrirMenu(false)} />
      <aside id="sidebar">
        <div className="brand">
          <button
            className="collapse"
            aria-label={compacto ? "Expandir menu" : "Recolher menu"}
            aria-expanded={!compacto}
            onClick={() => setCompacto((v) => !v)}
          >
            {compacto ? "›" : "‹"}
          </button>
          <Image alt="INNOVAX" src="/logo-innovax.webp" width={367} height={204} priority />
          <small>GESTÃO INTERNA</small>
        </div>
        <div className="workspace-label">
          <i></i>
          <span>Unidade INNOVAX</span>
          <span>Interno</span>
        </div>
        <nav aria-label="Menu principal">
          {menu.map((item, i) => {
            const ativo = pathname.startsWith(item.href);
            const novoGrupo = i === 0 || item.grupo !== menu[i - 1].grupo;
            return (
              <Fragment key={item.href}>
                {novoGrupo && <div className="group">{item.grupo}</div>}
                <Link
                  href={item.href}
                  className={ativo ? "nav active" : "nav"}
                  aria-current={ativo ? "page" : undefined}
                  title={item.nome}
                  aria-label={item.nome}
                >
                  <Icone nome={item.nome} />
                  <span>{item.nome}</span>
                </Link>
              </Fragment>
            );
          })}
          <div className="group">ADMINISTRAÇÃO</div>
          <button
            className={emCadastros ? "nav active" : "nav"}
            data-page="Cadastros"
            title="Cadastros"
            aria-label="Cadastros"
            aria-expanded={subAberto}
            aria-controls="sub"
            onClick={clicarCadastros}
          >
            <Icone nome="Cadastros" />
            <span>Cadastros</span>
            <span className="chev">⌄</span>
          </button>
          <div id="sub" hidden={!subAberto}>
            {SUBMENU_CADASTROS.filter((sub) => dono || !sub.somenteDono).map((sub) => {
              const ativo = pathname.startsWith(sub.href);
              return (
                <Link
                  key={sub.href}
                  href={sub.href}
                  className={ativo ? "sub active" : "sub"}
                  aria-current={ativo ? "page" : undefined}
                >
                  {sub.nome}
                </Link>
              );
            })}
          </div>
        </nav>
        <div className="account">
          <div className="avatar">{iniciais(nome)}</div>
          <div>
            <strong>{nome}</strong>
            <small>{perfilRotulo}</small>
          </div>
          <form action={sair}>
            <button title="Sair" aria-label="Sair do sistema" type="submit">
              ↪
            </button>
          </form>
        </div>
      </aside>
      <main>
        <header>
          <button className="mobile" aria-label="Abrir menu" onClick={() => abrirMenu(true)}>
            ☰
          </button>
          <div className="crumb">
            INNOVAX / <b>{tituloDaRota(pathname)}</b>
          </div>
          <div className="right">
            <span className="tag">Ambiente interno</span>
          </div>
        </header>
        <div className="content">{children}</div>
      </main>
    </>
  );
}
