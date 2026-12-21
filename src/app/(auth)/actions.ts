"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { COOKIE_LEMBRAR } from "@/lib/supabase/config";
import { criarClienteServidor } from "@/lib/supabase/server";

export type EstadoAuth = { erro?: string; ok?: string };

const esquemaLogin = z.object({
  email: z.email().max(200),
  senha: z.string().min(1).max(200),
});

export async function entrar(_: EstadoAuth, formData: FormData): Promise<EstadoAuth> {
  const dados = esquemaLogin.safeParse({ email: formData.get("email"), senha: formData.get("senha") });
  if (!dados.success) return { erro: "Informe e-mail e senha válidos." };

  const lembrar = formData.get("lembrar_sessao") === "on";
  const cookieStore = await cookies();
  // Gravado antes do login para que os cookies de sessão já saiam com a validade certa.
  cookieStore.set(COOKIE_LEMBRAR, lembrar ? "1" : "0", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    ...(lembrar ? { maxAge: 60 * 60 * 24 * 400 } : {}),
  });

  const supabase = await criarClienteServidor();
  const { data: sessao, error } = await supabase.auth.signInWithPassword({
    email: dados.data.email,
    password: dados.data.senha,
  });
  if (error || !sessao.user) {
    return { erro: "E-mail ou senha incorretos, ou acesso ainda não liberado." };
  }

  const { data: perfil } = await supabase.from("usuarios").select("ativo").eq("id", sessao.user.id).maybeSingle();
  if (!perfil?.ativo) {
    await supabase.auth.signOut();
    return { erro: "Seu acesso não está ativo. Fale com um dos donos." };
  }
  redirect("/painel");
}

export async function sair() {
  const supabase = await criarClienteServidor();
  await supabase.auth.signOut();
  redirect("/login");
}

export async function recuperarSenha(_: EstadoAuth, formData: FormData): Promise<EstadoAuth> {
  const email = z.email().max(200).safeParse(formData.get("email"));
  if (!email.success) return { erro: "Informe um e-mail válido." };

  const supabase = await criarClienteServidor();
  const site = process.env.SITE_URL ?? "http://localhost:3000";
  await supabase.auth.resetPasswordForEmail(email.data, {
    redirectTo: `${site}/auth/confirm?next=/definir-senha`,
  });
  // Mesma resposta exista ou não a conta, para não revelar quem tem acesso.
  return { ok: "Se o e-mail tiver acesso ao sistema, você receberá um link para criar uma nova senha." };
}

const esquemaSenha = z
  .object({
    senha: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres.").max(200),
    confirmacao: z.string(),
  })
  .refine((d) => d.senha === d.confirmacao, { message: "As senhas não conferem." });

export async function definirSenha(_: EstadoAuth, formData: FormData): Promise<EstadoAuth> {
  const dados = esquemaSenha.safeParse({ senha: formData.get("senha"), confirmacao: formData.get("confirmacao") });
  if (!dados.success) return { erro: dados.error.issues[0]?.message ?? "Senha inválida." };

  const supabase = await criarClienteServidor();
  const { data } = await supabase.auth.getClaims();
  if (!data?.claims?.sub) return { erro: "O link expirou. Peça um novo link de acesso." };

  const { error } = await supabase.auth.updateUser({ password: dados.data.senha });
  if (error) return { erro: "Não foi possível salvar a senha. Tente outra senha ou peça um novo link." };
  redirect("/painel");
}
