import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_LEMBRAR, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, opcoesCookie } from "@/lib/supabase/config";

const ROTAS_PUBLICAS = ["/login", "/recuperar-senha", "/auth/"];

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const lembrar = request.cookies.get(COOKIE_LEMBRAR)?.value !== "0";

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, opcoesCookie(options, lembrar)),
        );
        Object.entries(headers ?? {}).forEach(([chave, valor]) => response.headers.set(chave, valor));
      },
    },
  });

  // getClaims valida a assinatura do token; não confie só na presença do cookie.
  const { data } = await supabase.auth.getClaims();
  const logado = Boolean(data?.claims?.sub);
  const { pathname } = request.nextUrl;
  const publica = ROTAS_PUBLICAS.some((rota) => pathname === rota || pathname.startsWith(rota));

  if (!logado && !publica) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return redirecionar(url, response);
  }
  if (logado && pathname === "/login") {
    const url = request.nextUrl.clone();
    url.pathname = "/painel";
    url.search = "";
    return redirecionar(url, response);
  }
  return response;
}

function redirecionar(url: URL, origem: NextResponse) {
  const destino = NextResponse.redirect(url);
  origem.cookies.getAll().forEach((cookie) => destino.cookies.set(cookie));
  return destino;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|logo-innovax.webp).*)"],
};
