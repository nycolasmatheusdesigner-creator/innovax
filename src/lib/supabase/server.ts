import "server-only";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { COOKIE_LEMBRAR, SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL, opcoesCookie } from "./config";

export async function criarClienteServidor() {
  const cookieStore = await cookies();
  const lembrar = cookieStore.get(COOKIE_LEMBRAR)?.value !== "0";

  return createServerClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, opcoesCookie(options, lembrar)),
          );
        } catch {
          // Server Components não gravam cookies; o proxy renova a sessão.
        }
      },
    },
  });
}
