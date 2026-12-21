# INNOVAX — sistema interno

Next.js 16 + Supabase (Auth e Postgres com RLS). Especificação e telas aprovadas em `docs/`.

## Etapa 1 — o que está pronto
- Login (V5), recuperação de senha, definição de senha por convite, sair.
- Menu lateral V4 único em todas as telas internas (recolhido e celular).
- Cadastros: clientes, fornecedores, produtos (custo por fornecedor, preço por tabela, bobinas, margem de corte, emenda e laser) e tabelas de preço.
- Banco: `usuarios`, `tabelas_preco`, `clientes`, `fornecedores`, `fornecedor_custos`, `materiais`, `produtos`, `produto_precos`, `produto_custos`, `produto_composicao`, `produto_larguras`, `configuracoes`, `auditoria`.

## Etapa 2 — orçamento
- Lista de orçamentos com busca, filtro por situação e indicadores; editor com cliente (e “novo cliente rápido”), produto e medidas, adicionais, aplicação, laser, desconto, prazo, validade e pagamento.
- Preço sempre calculado no servidor (`src/lib/orcamento/calculo.ts`, aritmética inteira em centavos). O navegador nunca manda preço nem custo.
- Gravação por funções do banco (`salvar_orcamento`, `mudar_status_orcamento`) executáveis só pelo servidor (chave secret); o autor real fica registrado na auditoria.
- Custo, lucro e margem ficam em `orcamento_item_custos`, que só o dono lê.
- Desconto da atendente que deixa a margem abaixo do mínimo (ou com custo desconhecido) fica pendente até um dono liberar.
- PDF (`/orcamentos/[id]/pdf`) e envio por WhatsApp (marca como enviado).
- Configurações (só dono): validade, prazo, observações, rodapé do PDF, margem mínima e laser.
- **Nuvem:** cole `supabase/manual/etapa2_orcamentos.sql` no SQL Editor do projeto INNOVAX.

## Etapa 3 — pedidos e terceirizados
- “Cliente aprovou” pergunta a forma de pagamento (50% + 50%, total no cartão antes, total antecipado no Pix/dinheiro) e cria o pedido numa única gravação (`aprovar_orcamento`). Repetir devolve o mesmo pedido.
- Pedido: etapas (Aguardando arte → Arte em aprovação → Em produção / No terceirizado → Pronto → Instalação → Entregue), histórico, parcelas e recebimentos, data prevista em dias úteis (a partir da arte aprovada + entrada paga), aviso ao cliente pelo WhatsApp com mensagens editáveis em Configurações, nota fiscal (número + PDF), cancelamento com motivo.
- Artes na pasta privada `pedidos` do Supabase Storage (até 50 MB por arquivo). O navegador envia direto para um link assinado; ver/baixar e o link para o fornecedor (7 dias) também são assinados.
- Terceirizados: um pedido ao fornecedor por fornecedor, criado na aprovação (produto, adicional, aplicação de instalador externo, laser terceirizado). Situação, data prometida pelo prazo do fornecedor, atrasos, mensagem ao fornecedor sem valores.
- Só o dono: custo e lucro do pedido, troca de fornecedor de um item (recalcula custo e lucro; bloqueada depois de enviado ao fornecedor), contas a pagar (criadas automaticamente) e espaço usado no armazenamento (painel).
- “Duplicar orçamento” copia tudo para um rascunho novo (preços de hoje).
- **Nuvem:** aplicada com `npx supabase db push --remote` (terminal conectado ao Sistema Innovax). Próximas migrações seguem o mesmo caminho.

## Etapa 4 — financeiro e lucro
- **Financeiro** (só dono, `/financeiro`): vendido, lucro estimado e margem, recebido, a receber (com atrasado), saídas pagas, saldo do mês e contas da semana, com comparação ao mês anterior; fluxo de caixa de 12 meses; lucro do mês detalhado; ponto de equilíbrio; limite do MEI (aviso a partir de 80%); retirada por sócio; lucro por produto, por tabela de preço, terceirizado × casa; melhores clientes; recebido por forma.
- **Contas a pagar e despesas** (`/financeiro/contas`): contas dos fornecedores (com frete e ajuste do valor cobrado) e despesas com nome e categoria livres, pagamento parcial, desfazer com motivo; despesas fixas que repetem todo mês (DAS MEI já cadastrado, dia 20, valor em branco); retirada dos sócios.
- **Caixa do dia** (`/financeiro/caixa`): entradas e saídas do dia por forma de pagamento.
- **A receber** (`/pedidos/receber`, atendente e dono): parcelas em aberto, atrasadas, cobrança pelo WhatsApp (mensagem em Configurações). Vencimento: entrada no dia da aprovação, restante na entrega/data prevista; o dono pode combinar outra data.
- Regras: a venda conta no dia da aprovação; lucro do pedido = vendido − custo dos itens − frete − ajuste do fornecedor − taxa da maquininha − custos extras ligados ao pedido; lucro do mês = lucro dos pedidos − despesas do mês. Pagar a conta do fornecedor não desconta o lucro de novo. Retirada dos sócios sai do caixa, mas não é despesa. Cartão conta como recebido no dia, já sem a taxa.
- Taxas da maquininha (débito, crédito à vista, crédito 2x a 12x), limite do MEI e sócios em Configurações.

## Etapa 5 — venda rápida (PDV)
- **Venda rápida** (`/atendimento/venda-rapida`, atendente e dono): serviços de balcão em cartões com busca; carrinho com − / + e quantidade digitada; desconto; cliente opcional (sem cliente = Consumidor final); Pix, dinheiro, débito, crédito (1x a 12x) ou pagamento dividido; valor recebido e troco; não gera orçamento nem pedido.
- **Caixa do balcão:** abrir com fundo de troco, suprimento e sangria (com motivo; sangria até o dinheiro da gaveta), fechar com o dinheiro contado (diferença ≠ 0 pede motivo; fechado não aceita mais vendas). Histórico dos caixas fechados.
- **Dinheiro esperado na gaveta** = fundo + vendas em dinheiro + entradas de pedidos em dinheiro recebidas com o caixa aberto + suprimentos − sangrias − despesas pagas com dinheiro do caixa (opção “Saiu do dinheiro do caixa” ao pagar uma despesa). Pix e cartão ficam fora.
- **Preço:** tabela do balcão em Configurações (começa em “Cliente final sem aplicação”); cliente cadastrado usa a tabela dele quando há preço. **Preço por quantidade** em Produtos (ex.: xerox R$ 0,50; a partir de 100 cópias, R$ 0,35), valendo para a linha inteira.
- **Serviços já cadastrados sem preço:** Xerox P&B, Xerox colorida, Impressão P&B, Impressão colorida, Plastificação A4, Encadernação e Digitalização.
- **Financeiro:** a venda conta uma vez em vendido, recebido, caixa do dia, limite do MEI e rankings; custo copiado na hora da venda; cartão com taxa da maquininha. Abertura, suprimento, sangria e diferença de fechamento não são receita, despesa nem lucro.
- **Cancelar venda:** a atendente cancela com motivo enquanto o caixa está aberto; depois do fechamento, só o dono. Nada é apagado. A mesma venda enviada duas vezes (clique duplo, internet lenta) é gravada uma vez só.

## Dia da virada — publicar e começar a usar
**Hospedagem:** Vercel Hobby (grátis, endereço `*.vercel.app`). Risco aceito pelo dono: o plano Hobby é para uso não comercial e a Vercel pode suspender; por isso existe o Plano B (Netlify) abaixo.

### Publicar na Vercel
1. `VERCEL_TOKEN` no `.env.local` (Vercel › Account Settings › Tokens). Use sempre `bash scripts/vercel.sh <comando>` (o token não aparece).
2. Variáveis no projeto da Vercel (Production):
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (públicas, vão para o navegador);
   - `SUPABASE_SECRET_KEY` — **Sensitive**, só servidor, nunca com `NEXT_PUBLIC`;
   - `SITE_URL` = endereço publicado (ex.: `https://innovax.vercel.app`).
3. `SITE_URL` do `.env.local` com o endereço publicado e `npm run auth:configurar -- --simular`, depois `npm run auth:configurar`: endereço do site e dos links, cadastro aberto desligado, senha mínima 8, e-mails de convite e nova senha em português.
4. **Gmail da gráfica** (convites e “esqueci a senha”): ligue a verificação em duas etapas na conta Google, crie uma **senha de app**, ponha `GMAIL_SMTP_USER` e `GMAIL_APP_PASSWORD` no `.env.local` e rode `npm run auth:configurar` de novo. Sem isso os e-mails saem pelo servidor padrão do Supabase (poucos por hora).

### Plano B: Netlify (grátis, uso comercial permitido)
Já configurado em `netlify.toml`. Para trocar (cerca de 10 minutos):
1. netlify.com › **Sign up with GitHub** › *Add new project › Import from Git* › repositório `innovax` (branch `main`). Build e pasta vêm do `netlify.toml`.
2. *Site configuration › Environment variables*: as mesmas 4 variáveis da Vercel; marque `SUPABASE_SECRET_KEY` como **secret** e com escopo só *Functions/Runtime*.
3. Depois do primeiro deploy, troque `SITE_URL` (Netlify e `.env.local`) pelo endereço `*.netlify.app` e rode `npm run auth:configurar`.
4. Limite do grátis: 300 créditos/mês (cada deploy gasta 15; tráfego 20 por GB). Se acabar, o site pausa até o mês virar — evite publicar muitas vezes por dia.

### Backup diário (fora do Supabase)
O plano grátis do Supabase não guarda backups. O repositório **privado** `innovax-backups` roda todo dia às 03:00, criptografa a cópia, guarda 7 dias e **testa a restauração** num banco descartável. Arquivos e instruções em `infra/innovax-backups/` (copiados para aquele repositório). Não inclui as artes do Storage.

### Lançar os pedidos que já estavam em andamento
Crie o orçamento normalmente e, em **Cliente aprovou**, o dono informa a **data real em que o cliente aprovou** (até 1 ano para trás, nunca no futuro). A venda conta nesse dia — no mês certo do MEI — e o histórico registra “lançado depois”. A atendente sempre aprova com a data de hoje. Lance os pagamentos já recebidos com a data real em que entraram.

### Limpeza dos dados de teste (só com a confirmação do dono)
1. `npm run virada:simular` — **só lê**: mostra o que sai, o que fica, a numeração que volta para 1, os logins que serão bloqueados e os arquivos de teste no Storage.
2. Antes de limpar: backup do dia conferido e os donos reais já entrando no sistema.
3. `npm run virada:simular -- --apagar-arquivos CONFIRMO` (artes de teste no Storage).
4. `bash scripts/supabase.sh db query --remote --yes -f supabase/virada/limpeza.sql` — numa transação só: apaga clientes, orçamentos, pedidos, compras, contas, despesas lançadas, retiradas, caixa, vendas e auditoria; zera as numerações; remove a categoria “Ferramentas”; **bloqueia** (não apaga) Dono Teste e Atendente Teste. Mantém produtos, preços, custos, tabelas, fornecedores (Inovar e Expresso), configurações, taxas e despesas fixas.
5. Depois disso `npm run test:nuvem` deixa de funcionar (usa os logins de teste bloqueados).

## Supabase CLI
Use sempre `bash scripts/supabase.sh <comando>` (ex.: `bash scripts/supabase.sh projects list`, `bash scripts/supabase.sh db push --remote --dry-run`). O script carrega `SUPABASE_ACCESS_TOKEN` do `.env.local` (fora do Git) e não depende do login compartilhado do Windows. Antes de gravar, confira que o alvo é **Sistema Innovax (yffqxjklmsvyngnwpcoq)**.

## Configuração (uma vez)
1. `npm install`
2. `.env.local` já tem URL e chave publishable. Acrescente `SUPABASE_SECRET_KEY=sb_secret_...` (só servidor/scripts).
3. Vincule a CLI ao projeto: `supabase login` (conta dona do projeto) e `supabase link --project-ref yffqxjklmsvyngnwpcoq`.
4. Aplique as migrações: `supabase db push`.
5. (Só desenvolvimento) dados de teste: `supabase db query --linked -f supabase/demo/demo_etapa1.sql`.
6. No painel do Supabase → Authentication:
   - Feito por `npm run auth:configurar` (veja “Dia da virada”): cadastro aberto desligado, Site URL e Redirect URLs, e-mails em português com o link
     `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=invite&next=/definir-senha` (e `type=recovery` para nova senha).
7. Usuários: copie `scripts/usuarios.exemplo.json` para `scripts/usuarios.json` (fora do Git), preencha os e-mails e rode `npm run usuarios:convidar`. O perfil só é definido por esse script, nunca pela tela.

## Rodar e testar
- `npm run dev` → http://localhost:3000
- `npm test` — margem (CALC-03, CALC-04), conversão de valores, bobina/emenda, laser e carrinho da venda rápida (63 testes).
- `npm run usuarios:teste` — cria/recria os logins de teste (dono e atendente) com senha nova, salvos em `scripts/logins-teste.json` (fora do git).
- `npm run test:nuvem` — entra com esses logins no banco da nuvem e confere as permissões (144 testes, etapas 1 a 5).
- `npm run test:banco` — aplica as migrações num Postgres em memória (PGlite) e roda os testes de permissão e de contas das etapas 1 a 5 e da virada (262, incluindo PDV-01 a PDV-06), sem tocar na nuvem.
- `supabase db query --linked -f supabase/tests/rls_etapa1.sql` — permissões por perfil e restrições do banco; roda numa transação desfeita no fim (não grava nada).
- `npm run typecheck`, `npm run lint`, `npm run build`.

## Segurança
- RLS filtra linhas, não colunas. Por isso custos ficam em tabelas próprias (`produto_custos`, `fornecedor_custos`, `materiais`, `produto_composicao`), legíveis só pelo perfil dono.
- O servidor Next consulta o banco com a sessão do usuário: o RLS vale em toda leitura e gravação. Para a atendente, as páginas nem consultam custos.
- Produto e fornecedor são salvos por funções (`salvar_produto`, `salvar_fornecedor`) numa única transação, com as mesmas políticas.
- Nada é apagado pelo app (só itens de configuração do produto: preços, custos, larguras). Registros são inativados. Toda alteração entra em `auditoria`.

## Decisões da etapa 1
- `cacheComponents` desligado: todas as telas dependem do login e são dinâmicas.
- Perfil `producao` existe no banco; por enquanto vê só o painel.
- Categoria de fornecedor “Corte a laser” acrescentada às quatro do protótipo.
- “Lembrar meu acesso” desmarcado = sessão termina ao fechar o navegador.

## Pendências
- Tela de materiais e composição de produto (tabelas prontas).
- Número de WhatsApp da gráfica no rodapé do PDF (editar em Cadastros → Configurações).
- Cadastrar os adicionais (papel “adicional”) e o produto de aplicação, com preços e custos.
- Cadastrar as taxas reais da maquininha e conferir o limite do MEI vigente (Configurações).
- Informar todo mês o valor do DAS MEI (Financeiro → Contas a pagar).
- Preencher os preços (e faixas por quantidade) dos serviços do balcão em Produtos; cadastrar o custo por unidade para ver o lucro.
- Antes de usar de verdade: convites dos e-mails reais, desativar logins de teste, apagar orçamentos/pedidos de teste (clientes “Cliente Teste E2E”), o caixa nº 1 e as vendas nº 1 e 2 do teste do balcão (canceladas) e zerar a numeração.
