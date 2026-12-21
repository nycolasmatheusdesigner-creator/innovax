import Image from "next/image";
import "./auth.css";

export default function LayoutAuth({ children }: { children: React.ReactNode }) {
  return (
    <div className="login-page">
      <main>
        <section className="login-panel" aria-label="Acesso INNOVAX">
          <Image
            className="official-logo"
            src="/logo-innovax.webp"
            alt="INNOVAX — Comunicação Visual"
            width={367}
            height={204}
            priority
          />
          <div className="access">SISTEMA DE GESTÃO INTERNA</div>
          <div className="form-wrap">{children}</div>
          <div className="notice">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6z" />
              <path d="m9 12 2 2 4-4" />
            </svg>
            Acesso restrito à equipe INNOVAX
          </div>
          <footer className="footer">© 2026 INNOVAX</footer>
        </section>
      </main>
    </div>
  );
}
