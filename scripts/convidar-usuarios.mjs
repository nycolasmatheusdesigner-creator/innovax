// Convida colaboradores pelo Supabase Auth e grava o perfil em public.usuarios.
// Uso: crie scripts/usuarios.json (veja usuarios.exemplo.json) e rode `npm run usuarios:convidar`.
// A chave secreta fica só no .env.local; este script roda apenas no computador do dono.
import { readFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secreta = process.env.SUPABASE_SECRET_KEY;
const site = process.env.SITE_URL ?? "http://localhost:3000";
if (!url || !secreta) {
  console.error("Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY no .env.local.");
  process.exit(1);
}

const PERFIS = new Set(["dono", "atendente", "producao"]);
const lista = JSON.parse(await readFile(new URL("./usuarios.json", import.meta.url), "utf8"));
const admin = createClient(url, secreta, { auth: { autoRefreshToken: false, persistSession: false } });

for (const { nome, email, perfil } of lista) {
  if (!nome || !email || !PERFIS.has(perfil)) {
    console.error(`Ignorado (dados incompletos ou perfil inválido): ${email ?? nome}`);
    continue;
  }

  let id;
  const convite = await admin.auth.admin.inviteUserByEmail(email, {
    data: { nome },
    redirectTo: `${site}/auth/confirm?next=/definir-senha`,
  });
  if (convite.error) {
    // Já convidado antes: localiza o usuário para atualizar só o perfil.
    const { data } = await admin.auth.admin.listUsers({ perPage: 1000 });
    id = data?.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id;
    if (!id) {
      console.error(`Falha ao convidar ${email}: ${convite.error.message}`);
      continue;
    }
    console.log(`${email} já existia; perfil será atualizado.`);
  } else {
    id = convite.data.user.id;
    console.log(`Convite enviado para ${email}.`);
  }

  const { error } = await admin.from("usuarios").upsert({ id, nome, perfil, ativo: true });
  if (error) console.error(`Falha ao gravar perfil de ${email}: ${error.message}`);
  else console.log(`  ${nome}: perfil ${perfil}.`);
}
