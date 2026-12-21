# innovax-backups (repositório PRIVADO)

Cópia diária do banco do Sistema Innovax, fora do Supabase. **Nunca deixe este repositório público**: os backups têm dados de clientes (mesmo criptografados).

## Como funciona

- Todo dia às **03:00 (Salvador)** o GitHub Actions copia o banco inteiro (estrutura, dados e logins).
- Na mesma execução ele **restaura a cópia num banco descartável** e confere se todas as tabelas têm a mesma quantidade de linhas. Se algo falhar, o GitHub manda e-mail para o dono do repositório.
- A cópia é **criptografada** (AES-256) com a frase `BACKUP_SENHA` e fica guardada em *Actions › execução › Artifacts* por **7 dias**. Depois disso o GitHub apaga sozinho.
- **Não entra:** os arquivos de arte (Storage). As artes originais continuam com o cliente e no computador da gráfica.

## Segredos (Settings › Secrets and variables › Actions)

| Nome | O que é |
|---|---|
| `SUPABASE_DB_URL` | Supabase › Sistema Innovax › botão **Connect** › **Session pooler** (porta 5432), com a senha do banco no lugar de `[YOUR-PASSWORD]` |
| ↳ atenção | Se a senha do banco tiver símbolos como `@ : / # ? %`, troque no endereço por `%40 %3A %2F %23 %3F %25` |
| `BACKUP_SENHA` | Uma frase longa só para os backups. **Guarde também fora do GitHub** (sem ela o backup não abre) |
| `DESTINO_DB_URL` | Só na hora de restaurar: Session pooler do projeto **novo** |

## Rodar agora / ver se está funcionando

*Actions › Backup diário do banco › Run workflow*. Verde = backup feito **e** restauração conferida.

## Restaurar (se o Supabase perder o banco)

1. Crie um projeto **novo** no Supabase (região East US, mesma senha forte guardada).
2. Copie a conexão *Session pooler* do projeto novo e salve como segredo `DESTINO_DB_URL`.
3. Em *Actions*, abra a execução do backup que quer usar e copie o número dela no endereço (`.../actions/runs/NÚMERO`).
4. *Actions › Restaurar backup (projeto novo) › Run workflow*: cole o número e digite `RESTAURAR`.
5. No sistema (Vercel), troque `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SECRET_KEY` pelas do projeto novo e publique de novo.
6. Rode `npm run auth:configurar` apontando para o projeto novo (endereço do site e e-mails).

O fluxo de restauração **recusa** o projeto atual como destino, para nunca escrever por cima do banco em uso.

## Abrir um backup no computador (só para conferir)

Baixe o *Artifact* (zip), extraia e rode no Git Bash:

```bash
gpg -d innovax-banco-AAAA-MM-DD.tar.gz.gpg | tar -xzf -
```

Ele pede a `BACKUP_SENHA` e cria a pasta `backup/` com `roles.sql`, `schema.sql`, `data.sql` e `contagens.txt`. Apague a pasta depois de conferir.
