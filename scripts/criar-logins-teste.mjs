// Cria (ou recria a senha de) dois logins de TESTE no projeto de desenvolvimento:
// um dono e uma atendente. Senhas aleatórias, gravadas só em scripts/logins-teste.json (fora do git).
// Uso: npm run usuarios:teste
import { randomBytes } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secreta = process.env.SUPABASE_SECRET_KEY;
if (!url || !secreta) {
  console.error("Defina NEXT_PUBLIC_SUPABASE_URL e SUPABASE_SECRET_KEY no .env.local.");
  process.exit(1);
}
const admin = createClient(url, secreta, { auth: { autoRefreshToken: false, persistSession: false } });

const CONTAS = [
  { nome: "Dono Teste", email: "dono.teste@innovax.app", perfil: "dono" },
  { nome: "Atendente Teste", email: "atendente.teste@innovax.app", perfil: "atendente" },
];

const senha = () => `Inx-${randomBytes(6).toString("base64url")}-${randomBytes(2).toString("hex")}`;
const { data: lista, error: erroLista } = await admin.auth.admin.listUsers({ perPage: 1000 });
if (erroLista) throw erroLista;

const saida = [];
for (const conta of CONTAS) {
  const s = senha();
  const existente = lista.users.find((u) => u.email?.toLowerCase() === conta.email);
  const { data, error } = existente
    ? await admin.auth.admin.updateUserById(existente.id, { password: s, email_confirm: true })
    : await admin.auth.admin.createUser({ email: conta.email, password: s, email_confirm: true, user_metadata: { nome: conta.nome } });
  if (error) throw new Error(`${conta.email}: ${error.message}`);
  const { error: erroPerfil } = await admin
    .from("usuarios")
    .upsert({ id: data.user.id, nome: conta.nome, perfil: conta.perfil, ativo: true });
  if (erroPerfil) throw new Error(`perfil de ${conta.email}: ${erroPerfil.message}`);
  saida.push({ ...conta, senha: s });
  console.log(`${conta.perfil.padEnd(9)} ${conta.email}  senha: ${s}`);
}
await writeFile(new URL("./logins-teste.json", import.meta.url), JSON.stringify(saida, null, 2));
console.log("Gravado em scripts/logins-teste.json (fora do git).");
