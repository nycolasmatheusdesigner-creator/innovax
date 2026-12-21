// Configura o login (Supabase Auth) do Sistema Innovax pela API de gerenciamento, usando o
// SUPABASE_ACCESS_TOKEN do .env.local (nunca impresso).
//   - endereço do site (SITE_URL) e endereços permitidos nos links de e-mail;
//   - cadastro aberto DESLIGADO (só entra quem foi convidado); senha mínima de 8;
//   - e-mails de convite e "esqueci a senha" em português;
//   - envio pelo Gmail da gráfica, se GMAIL_SMTP_USER e GMAIL_APP_PASSWORD estiverem no .env.local.
// Uso:  npm run auth:configurar -- --simular   (só mostra o que mudaria)
//       npm run auth:configurar                (aplica)
const REF = "yffqxjklmsvyngnwpcoq"; // Sistema Innovax — nunca outro projeto.
const token = process.env.SUPABASE_ACCESS_TOKEN;
const site = (process.env.SITE_URL ?? "").replace(/\/+$/, "");
const gmail = process.env.GMAIL_SMTP_USER?.trim();
const senhaApp = process.env.GMAIL_APP_PASSWORD?.replace(/\s+/g, "");
const simular = process.argv.includes("--simular");

if (!token) throw new Error("Falta SUPABASE_ACCESS_TOKEN no .env.local.");
if (!process.env.NEXT_PUBLIC_SUPABASE_URL?.includes(REF)) throw new Error("O .env.local não aponta para o Sistema Innovax. Nada foi feito.");
if (!/^https:\/\/[a-z0-9.-]+$/i.test(site)) throw new Error("SITE_URL precisa ser o endereço publicado com https:// (ex.: https://innovax.vercel.app).");
if (gmail && !/^[^@\s]+@gmail\.com$/i.test(gmail)) throw new Error("GMAIL_SMTP_USER precisa ser um endereço @gmail.com.");
if (gmail && !/^[a-z]{16}$/i.test(senhaApp ?? "")) throw new Error("GMAIL_APP_PASSWORD precisa ser a senha de app de 16 letras do Google.");

const email = (titulo, texto, botao, tipo) => `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#211923">
  <div style="background:#16111a;color:#fff;padding:18px 22px;border-radius:14px 14px 0 0;font-weight:700;letter-spacing:1px">
    INNOV<span style="color:#e6007e">A</span>X</div>
  <div style="border:1px solid #eee3ee;border-top:0;padding:24px 22px;border-radius:0 0 14px 14px">
    <h2 style="margin:0 0 12px">${titulo}</h2>
    <p style="line-height:1.5">${texto}</p>
    <p style="margin:26px 0"><a href="{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=${tipo}&next=/definir-senha"
      style="background:#e6007e;color:#fff;padding:13px 20px;border-radius:10px;text-decoration:none;font-weight:700">${botao}</a></p>
    <p style="color:#827784;font-size:12px;line-height:1.5">O link vale por 1 hora e só funciona uma vez.
      Se você não esperava este e-mail, ignore: nada muda na sua conta.</p>
  </div></div>`;

const config = {
  site_url: site,
  uri_allow_list: [`${site}/**`, "http://localhost:3000/**"].join(","),
  disable_signup: true,
  password_min_length: 8,
  mailer_subjects_invite: "Seu acesso ao sistema INNOVAX",
  mailer_templates_invite_content: email("Você foi convidado(a)",
    "Você recebeu acesso ao sistema interno da INNOVAX. Clique no botão para criar a sua senha.", "Criar minha senha", "invite"),
  mailer_subjects_recovery: "Criar nova senha — INNOVAX",
  mailer_templates_recovery_content: email("Criar nova senha",
    "Recebemos um pedido para criar uma nova senha de acesso ao sistema INNOVAX.", "Criar nova senha", "recovery"),
};
if (gmail) {
  Object.assign(config, {
    smtp_host: "smtp.gmail.com",
    smtp_port: "465",
    smtp_user: gmail,
    smtp_pass: senhaApp,
    smtp_admin_email: gmail,
    smtp_sender_name: "INNOVAX",
    rate_limit_email_sent: 30, // por hora; o Gmail aceita ~500 por dia
  });
}

const mostrar = Object.fromEntries(Object.entries(config)
  .filter(([k]) => !k.startsWith("mailer_templates"))
  .map(([k, v]) => [k, k === "smtp_pass" ? "(senha de app — não exibida)" : v]));
console.log(simular ? "SIMULAÇÃO — nada foi alterado." : "Aplicando no Sistema Innovax...");
console.log(mostrar);
console.log("+ modelos de e-mail de convite e de nova senha em português");
if (!gmail) console.log("Gmail ainda não informado: os e-mails continuam saindo pelo servidor padrão do Supabase (limite baixo).");
if (simular) process.exit(0);

const r = await fetch(`https://api.supabase.com/v1/projects/${REF}/config/auth`, {
  method: "PATCH",
  headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify(config),
});
if (!r.ok) {
  console.error(`Falhou (${r.status}): ${(await r.text()).slice(0, 300)}`);
  process.exit(1);
}
console.log("Pronto.");
