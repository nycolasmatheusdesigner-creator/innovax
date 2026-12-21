// Aplica as migrações num Postgres local em memória (PGlite) e roda os testes de RLS.
// Simula o que o Supabase fornece: roles anon/authenticated/service_role, auth.users e auth.uid().
// Uso: npm run test:banco
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const raiz = new URL("../supabase/", import.meta.url);
const db = new PGlite();

await db.exec(`
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, aud text, role text);
  create function auth.uid() returns uuid language sql stable as $$
    select nullif(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'sub', '')::uuid
  $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated;
  -- Privilégios padrão do Supabase: o app precisa revogar explicitamente o que não quer expor.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`);

const migracoes = (await readdir(new URL("migrations/", raiz))).filter((f) => f.endsWith(".sql")).sort();
for (const arquivo of migracoes) {
  await db.exec(await readFile(new URL(`migrations/${arquivo}`, raiz), "utf8"));
  console.log(`✓ migração ${arquivo}`);
}
await db.exec(await readFile(new URL("demo/demo_etapa1.sql", raiz), "utf8"));
console.log("✓ dados de teste (demo_etapa1.sql)");

const testes = (await readdir(new URL("tests/", raiz))).filter((f) => /^rls_.*\.sql$/.test(f)).sort();
let total = 0;
let falhas = 0;
for (const arquivo of testes) {
  console.log(`\n${arquivo}`);
  let resultados;
  try {
    resultados = await db.exec(await readFile(new URL(`tests/${arquivo}`, raiz), "utf8"));
  } catch (e) {
    console.log(`  ✗ erro ao rodar: ${e.message}${e.where ? ` (${e.where.split("\n")[0]})` : ""}`);
    await db.exec("rollback");
    falhas++;
    continue;
  }
  await db.exec("rollback");
  const linhas = resultados.at(-1)?.rows ?? [];
  if (linhas.length === 0) falhas++;
  for (const { n, resultado, teste } of linhas) {
    total++;
    if (resultado !== "OK") falhas++;
    console.log(`${resultado === "OK" ? "  ✓" : "  ✗"} ${String(n).padStart(2)} ${teste}`);
  }
}
console.log(`\n${total - falhas} de ${total} testes passaram.`);
process.exit(falhas === 0 && total > 0 ? 0 : 1);
