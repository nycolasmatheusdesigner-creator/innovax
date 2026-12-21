import type { CookieOptions } from "@supabase/ssr";

export const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const SUPABASE_PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

export const COOKIE_LEMBRAR = "innovax_lembrar";

// Sem "lembrar meu acesso", os cookies de sessão expiram ao fechar o navegador.
export function opcoesCookie(options: CookieOptions, lembrar: boolean): CookieOptions {
  if (lembrar) return options;
  const resto = { ...options };
  delete resto.maxAge;
  delete resto.expires;
  return resto;
}
