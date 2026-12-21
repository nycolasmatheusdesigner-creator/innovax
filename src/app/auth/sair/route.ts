import { NextResponse, type NextRequest } from "next/server";
import { criarClienteServidor } from "@/lib/supabase/server";

// Usado quando a sessão existe mas o colaborador está inativo ou sem perfil.
export async function GET(request: NextRequest) {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut();
  const motivo = request.nextUrl.searchParams.get("motivo") === "sem-acesso" ? "?motivo=sem-acesso" : "";
  return NextResponse.redirect(new URL(`/login${motivo}`, request.nextUrl.origin));
}
