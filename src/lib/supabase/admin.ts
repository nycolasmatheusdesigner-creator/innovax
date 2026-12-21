import "server-only";
import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./config";

// Cliente com a chave secreta: ignora o RLS. Usar só no servidor, depois de conferir o perfil
// do usuário (exigirEquipe/obterUsuario), e nunca devolver custos para quem não é dono.
export function criarClienteAdmin() {
  const secreta = process.env.SUPABASE_SECRET_KEY;
  if (!secreta) throw new Error("SUPABASE_SECRET_KEY não configurada no servidor.");
  return createClient(SUPABASE_URL, secreta, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
