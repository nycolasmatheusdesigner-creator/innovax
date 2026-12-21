# Sistema Innovax — Documento do sistema

18 de dez. de 2026 · @Nycolas

## Visão geral

O Innovax é um sistema próprio da gráfica que junta, num lugar só, o atendimento pelo WhatsApp, o orçamento, a produção, o financeiro, o lucro de cada serviço e a busca de novos clientes. Ele funciona no navegador do PC e no celular, e cada parte pode ser ajustada à realidade da Innovax.

O que ele precisa resolver:

- **Preço certo para cada tipo de cliente.** O mesmo adesivo que custa R$ 30/m² no terceirizado sai a R$ 55 para revenda, R$ 80 para cliente final e R$ 100 com aplicação. O sistema escolhe o preço sozinho pelo tipo de cliente.
- **Material terceirizado sob controle.** Saber o que foi pedido a cada fornecedor, quanto custou, quando chega e o que falta pagar.
- **Lucro de verdade.** Ver quanto sobrou em cada pedido, em cada produto e no mês, já descontando material, terceirizado, aplicação e despesas.
- **Atendimento mais rápido.** Respostas automáticas no WhatsApp, orçamento gerado em segundos e aviso automático quando o pedido fica pronto.
- **Mais clientes.** Uma lista de empresas para prospectar, com lembretes de quando voltar a falar com cada uma.

Quem usa: os sócios Álvaro e Nycolas (veem tudo, inclusive custos e lucro), as atendentes Vitória e Raquel (fazem orçamento e pedido, sem ver custo) e a produção (vê só a fila de serviços).

*Diagram: Do primeiro contato ao lucro, tudo passa pelo mesmo sistema (caminho de um serviço na Innovax · 8 etapas)*

Cada etapa usa os dados da anterior: o preço vem da tabela do cliente, o custo vem do terceirizado ou dos materiais, e no fim o painel mostra o lucro.

## Como o preço funciona

Cada produto guarda **um custo** e **um preço para cada tabela de preço**. Cada cliente fica ligado a uma tabela, e o orçamento já sai com o preço certo, sem ninguém precisar lembrar de cabeça.

**Tabela de preço** é só um nome para um grupo de clientes que pagam o mesmo valor. Você cria quantas quiser, por exemplo: Revenda, Cliente final, Cliente final com aplicação, Empresa parceira, Prefeitura/órgão público.

### Exemplo: adesivo vinil impresso (por m²)

| Tabela de preço | Preço por m² | Custo por m² | Lucro por m² | Margem |
| --- | --- | --- | --- | --- |
| Revenda (outras gráficas) | R$ 55 | R$ 30 | R$ 25 | 45% |
| Cliente final sem aplicação | R$ 80 | R$ 30 | R$ 50 | 63% |
| Cliente final com aplicação | R$ 100 | R$ 30 + R$ 15 a 20 da aplicação | R$ 50 a 55 | 50% a 55% |
| Cliente final com urgência | R$ 110 | R$ 30 | R$ 80 | 73% |

**Margem** é quanto do preço vira lucro. Na revenda, de cada R$ 55 recebidos, R$ 25 sobram: 45%.

### De onde vem o custo

- **Produto terceirizado:** o valor pago ao fornecedor (ex.: R$ 30/m²) mais frete, se houver. Cada produto fica ligado ao seu fornecedor, e dá para cadastrar mais de um fornecedor com preços diferentes.
- **Produto feito na casa:** o sistema soma os materiais usados (“composição”, como no Lalumia): mídia, tinta, laminação, ilhós, mão de obra. Ex.: banner = lona + tinta + bastão + corda.
- **Aplicação/instalação:** cadastrada como um serviço com custo próprio (ex.: o que você paga ao instalador por m² ou por diária).

### Regras para facilitar o dia a dia

- **Unidade de venda:** m² (largura × altura), metro linear, unidade, cento/milheiro (cartão, panfleto). O orçamento calcula sozinho: 2 m × 1,5 m × 3 peças = 9 m².
- **Preço sugerido:** ao cadastrar o custo, o sistema pode sugerir o preço de cada tabela (ex.: revenda = custo + 83%). Você aceita ou digita o seu.
- **Margem mínima:** se alguém der um desconto que deixe o lucro abaixo do mínimo (ex.: 30%), o sistema avisa ou pede a senha do dono.
- **Pedido mínimo:** valor mínimo por serviço (ex.: adesivo pequeno não sai por menos de R$ 20).
- **Troca de tabela no orçamento:** o padrão vem do cliente, mas o atendente pode trocar (ex.: cliente final que pediu com aplicação).
- **Quando o fornecedor aumentar:** você muda o custo e o sistema mostra quais produtos ficaram com margem baixa.

### Sobra de material (largura da bobina)

O adesivo vem em bobinas (rolos) de largura fixa: 1,00 m, 1,20 m e 1,50 m. O terceirizado cobra a largura inteira da bobina usada, mesmo que o serviço não ocupe tudo. Por isso o orçamento cobra a **área consumida**, e não só a área do adesivo.

*Diagram: O terceirizado cobra a largura inteira da bobina: 2,40 m², não 1,92 m² (adesivo 2,40 × 0,80 m na bobina de 1,00 m)*

Como o sistema calcula:

1. Testa o adesivo nas duas posições (deitado e em pé) em cada largura de bobina.
2. Escolhe a bobina e a posição que gastam menos material.
3. Área consumida = largura da bobina × comprimento usado.
4. Sobra = área consumida − área do adesivo.

**Exemplo:** adesivo de 2,40 × 0,80 m para cliente final (R$ 80/m²), impresso na Inovar (R$ 30/m²). Os 0,80 m cabem na bobina de 1,00 m, com 2,40 m de comprimento. Sobram 20 cm × 2,40 m = 0,48 m².

| Forma de cobrar | Área cobrada | Cliente paga | Custo no terceirizado | Lucro |
| --- | --- | --- | --- | --- |
| Só a área do adesivo | 1,92 m² | R$ 153,60 | R$ 72,00 (2,40 m²) | R$ 81,60 |
| Área consumida | 2,40 m² | R$ 192,00 | R$ 72,00 (2,40 m²) | R$ 120,00 |

**Várias peças:** o sistema encaixa as peças lado a lado na bobina. Ex.: 10 adesivos de 0,45 × 0,45 m na bobina de 1,00 m ficam 2 por fileira, em 5 fileiras: 2,25 m² consumidos para 2,03 m² de adesivo.

**Peça maior que a bobina mais larga** (ex.: 3,00 × 2,00 m): o sistema divide em faixas (emenda), soma a área de cada faixa e acrescenta a sobreposição da emenda.

Na tela do orçamento:

- Aparecem a área do adesivo, a área consumida, a bobina escolhida e a sobra em m² e em R$.
- Cada produto tem a regra padrão “cobrar a área consumida”. A atendente não muda essa regra; só o dono pode liberar a cobrança apenas do adesivo (ex.: cliente grande).
- **Margem de corte** configurável por produto: alguns centímetros somados em cada lado antes do cálculo.
- As larguras de bobina ficam cadastradas no produto e podem ser diferentes em cada fornecedor.

### Corte a laser: na casa ou terceirizado

A máquina de laser da Innovax corta até 60 × 40 cm. O sistema confere sozinho se a peça cabe, testando deitada e em pé, e escolhe o caminho mais barato.

*Diagram: Peça maior que 60 × 40 cm vai para o terceirizado do jeito mais barato (decisão do corte a laser)*

- **Cabe na máquina** (ex.: 50 × 30 cm): produção na casa. Custo = material + tempo de máquina.
- **Não cabe** (ex.: 70 × 40 cm ou 1,00 × 0,30 m): vai para o terceirizado de laser, que trabalha de duas formas:
  - **Levamos o material e pagamos o corte:** custo = nosso material + minutos de corte × preço do minuto + deslocamento.
  - **Produto pronto:** custo = preço que o terceirizado cobra pela peça pronta.

Como cada produto compensa mais de um jeito, o sistema calcula as duas formas e marca a mais barata. O dono vê a comparação e pode escolher a outra; a atendente só vê o preço de venda e o prazo.

O que precisa estar cadastrado:

- **No fornecedor de laser:** preço do minuto de corte, preços de peças prontas e prazo.
- **No produto:** material usado e, se a peça for sempre a mesma, o tempo de corte. Peça nova recebe o tempo que o programa da laser mostra na hora de preparar o arquivo.
- **No pedido:** a forma escolhida fica registrada, e o lucro usa o custo dessa forma.

### Produtos da gráfica de São Paulo

Alguns produtos vêm prontos de uma gráfica de São Paulo. Eles entram como produtos terceirizados comuns, com dois cuidados a mais: o **frete** entra no custo, e o **prazo** do fornecedor mais o tempo de entrega aparece no orçamento. A lista de produtos e o link da gráfica entram aqui assim que forem enviados.

## Módulos e telas

O sistema tem 8 módulos. Os 5 primeiros são o coração da gráfica e devem ficar prontos antes dos outros.

### 1. Cadastros

- **Clientes:** nome, WhatsApp, CPF/CNPJ, endereço, tabela de preço, origem (Instagram, indicação, prospecção), observações.
- **Fornecedores (terceirizados):** nome, WhatsApp, o que fornecem, prazo de entrega, forma de pagamento.
- **Produtos e serviços:** nome, categoria (adesivo, lona, placa, acrílico, letreiro, impressos, brindes), unidade de venda, terceirizado ou feito na casa, custo, preço por tabela, foto.
- **Materiais (insumos):** lona, vinil, tinta, ACM, PS, acrílico, com custo e estoque.
- **Tabelas de preço** e **usuários** (dono, atendente, produção).

### 2. Orçamento

- Escolhe o cliente e o sistema puxa a tabela de preço dele.
- Adiciona itens com medidas e quantidade; o total é calculado na hora.
- Campos de arte (criar arte, cliente manda arte), aplicação, prazo, frete e desconto.
- O dono vê, no canto da tela, o custo e o lucro do orçamento; o atendente não vê.
- Gera PDF com a logo da Innovax e um botão **Enviar pelo WhatsApp**.
- Situação: Enviado, Aprovado, Recusado, Vencido. Orçamento aprovado vira pedido com um clique.

**Calculadora de m² com adicionais (como no Lalumia).** O atendente escolhe o produto, digita largura e altura, e marca os adicionais. O sistema soma tudo por m² e multiplica pela área. Exemplo, para um adesivo de 3,20 m × 1,50 m = 4,80 m²:

| Material ou serviço | Preço por m² |
| --- | --- |
| Adesivo brilho | R$ 45 |
| Laminação | R$ 18 |
| Refile (corte) | R$ 5 |
| Instalação | R$ 32 |
| **Total por m²** | **R$ 100** |

Preço final: 4,80 m² × R$ 100 = **R$ 480**.

Na Innovax, cada adicional (laminação, refile, bainha, ilhós, instalação) também tem um preço por tabela de preço e um custo. Assim a revenda paga menos pela laminação que o cliente final, e o lucro de cada adicional entra na conta.

### 3. Pedidos (ordem de serviço)

- Número do pedido, itens, prazo de entrega, sinal pago e quanto falta receber.
- **Artes guardadas no pedido** (arquivo e prova aprovada pelo cliente), como no Lalumia.
- Etapas: Aguardando arte → Arte em aprovação → Em produção / No terceirizado → Pronto → Instalação → Entregue.
- Cada mudança de etapa pode avisar o cliente no WhatsApp (ex.: “Seu pedido está pronto para retirada”).

### 4. Terceirizados (compras de fornecedor)

- Quando um pedido tem item terceirizado, o sistema cria um **pedido ao fornecedor** com medidas, arquivo e valor.
- Situação: A enviar, Enviado ao fornecedor, Chegou, Com problema.
- Lança automático uma **conta a pagar** ao fornecedor.
- Tela de atrasos: o que já passou do prazo do fornecedor.

### &#91;image\]5. Financeiro

- **Contas a receber:** sinal, restante, fiado, crediário de empresas.
- **Contas a pagar:** fornecedores, aluguel, energia, internet, salários.
- **Caixa do dia:** entradas e saídas por forma de pagamento (dinheiro, PIX, cartão).
- Taxa da maquininha cadastrada para descontar do lucro.
- Depois: cobrança por link/PIX automático (o Lalumia usa Asaas, PagSeguro, Mercado Pago e Cora).

**Painel do financeiro (como no Lalumia):**

- Três cartões no topo: **A receber** (valor e quantos títulos), **Recebido no mês** e **Atrasado**, cada um com a comparação com o mês anterior (ex.: +12%).
- Gráfico de **fluxo de caixa**: uma linha do que entrou e outra do que saiu, mês a mês. Fluxo de caixa é o caminho do dinheiro: quanto entrou, quanto saiu e quanto sobrou.
- Um clique em “Atrasado” abre a lista de quem deve, com botão para cobrar pelo WhatsApp.

### 6. Produção

- Quadro com colunas por etapa (arrasta o cartão de uma coluna para outra) e por setor: impressão, recorte, acabamento, montagem, instalação.
- Agenda de instalações com endereço e quem vai instalar.

**Quadro de produção (Kanban, como no Lalumia).** Kanban é um quadro de colunas em que cada serviço é um cartão que anda da esquerda para a direita.

- Colunas: **Aguardando → Em produção → Acabamento → Pronto**.
- Cada cartão mostra: o serviço (ex.: Fachada ACM), o cliente, a medida (3,20 × 1,50 m, 8 m², 12 un.), o prazo, uma bandeira de urgência, as iniciais de quem está fazendo e uma barra de andamento.
- Prazo de hoje fica amarelo (“Vence hoje”); atrasado ou urgente fica vermelho; pronto com instalação ganha a etiqueta “Instalação”.
- No topo, contadores: pedidos no quadro, quantos vencem hoje e instalações agendadas.
- Cartão de item terceirizado mostra o nome do fornecedor e a data que ele prometeu entregar.

### 7. Atendimento (WhatsApp) e 8. Prospecção

Explicados nas seções próprias, mais abaixo.

### Fica para depois

- Emissão de nota pelo próprio sistema. A Innovax é MEI e emite no site do governo; por enquanto o sistema só guarda o número e o PDF da nota dentro do pedido.
- Estoque com baixa automática dos materiais quando o pedido é produzido.

## Controle de lucro

Todo pedido mostra o lucro dele, e o painel do dono mostra o lucro do mês depois de pagar as contas fixas.

### Lucro de cada pedido

Lucro do pedido = valor vendido − custo dos materiais ou do terceirizado − custo da aplicação − frete − taxa da maquininha − comissão (se houver).

Exemplo: 10 m² de adesivo com aplicação para cliente final, pago no cartão.

| Item | Valor |
| --- | --- |
| Vendido (10 m² × R$ 100) | R$ 1.000 |
| Terceirizado (10 m² × R$ 30) | − R$ 300 |
| Aplicação terceirizada (10 m² × R$ 15) | − R$ 150 |
| Taxa do cartão (exemplo: 3%) | − R$ 30 |
| **Lucro do pedido** | **R$ 520 (52%)** |

A aplicação usa R$ 15/m², o menor valor pago ao instalador terceirizado. A taxa do cartão é só exemplo até vocês cadastrarem a real. Quando a própria equipe aplica, o pedido marca “aplicação própria” e o custo é o que vocês definirem.

### Lucro do mês

Lucro do mês = soma do lucro de todos os pedidos − despesas fixas (aluguel, energia, internet, salários, sistema, impostos).

Assim você sabe quanto a gráfica realmente deixou de dinheiro, e não só quanto vendeu.

### Relatórios do painel do dono

- Vendido, lucro e margem do dia, da semana e do mês.
- Lucro por produto: o que mais dá dinheiro e o que dá trabalho e pouco lucro.
- Lucro por tabela de preço: quanto rende a revenda comparado ao cliente final.
- Terceirizado × feito na casa: quanto do lucro vem de cada um.
- Melhores clientes e clientes que pararam de comprar.
- Ponto de equilíbrio: quanto precisa vender no mês para pagar as despesas fixas.
- Contas a receber atrasadas e contas a pagar da semana.

## Atendimento automático no WhatsApp

A automação vem em 3 níveis. Comece pelo nível 1, que é grátis e não tem risco, e suba quando o sistema estiver rodando.

| Nível | O que faz | Custo | Risco |
| --- | --- | --- | --- |
| 1. WhatsApp Business + botões do sistema | Saudação e mensagem de ausência automáticas, respostas rápidas, catálogo. O sistema monta a mensagem (orçamento, pedido pronto, cobrança) e abre o WhatsApp com o texto pronto; o atendente só aperta enviar. | Grátis | Nenhum |
| 2. API oficial do WhatsApp (Meta) | O sistema envia sozinho avisos de pedido pronto, cobrança e lembrete de orçamento, e recebe as mensagens dentro da tela do sistema. | A Meta cobra por mensagem enviada; confira o valor atual antes de contratar | Baixo |
| 3. Robô com IA | Atende o cliente, pergunta medidas e quantidade, calcula pelo preço da tabela e monta o orçamento para o atendente aprovar (como o plano Ouro do Lalumia). | Custo da API oficial + custo da IA por uso | Baixo, desde que um humano aprove o orçamento |

Evite as ferramentas “não oficiais” que conectam o WhatsApp por QR code em servidor: são baratas, mas o WhatsApp pode bloquear o número da gráfica.

### Caixa de entrada dentro do sistema (nível 2, como no Lalumia)

- **Vários atendentes, um número:** toda a equipe responde pelo mesmo WhatsApp da Innovax, e o histórico fica salvo para todos.
- **Filas por setor:** Comercial, Orçamentos, Produção e Financeiro. O robô manda a conversa para a fila certa pelo que o cliente escolheu no menu.
- **Cliente reconhecido:** a conversa mostra a etiqueta “Cliente cadastrado” e a tabela de preço dele.
- **Do chat para o orçamento:** um botão abre o orçamento já com o cliente preenchido; quando fica pronto, o PDF sai na mesma conversa (ex.: ORC-1842, Banner 3×2, R$ 480).
- **Envios automáticos:** orçamento, cobrança e, no futuro, nota fiscal saem pelo chat no momento certo.

### Menu do robô (níveis 2 e 3)

1. Fazer orçamento
2. Acompanhar meu pedido
3. Ver catálogo e preços
4. Falar com um atendente

### Mensagens automáticas que o sistema dispara

- **Orçamento enviado:** PDF + “Posso confirmar o pedido?”
- **Orçamento sem resposta:** lembrete 2 dias depois.
- **Arte para aprovação:** imagem da prova + “Responda OK para aprovar”.
- **Pedido pronto:** aviso para retirada ou data da instalação.
- **Pagamento:** lembrete do restante com chave PIX ou link.
- **Pós-venda:** pedido de avaliação no Google e no Instagram, 3 dias depois da entrega.

O cliente é sempre reconhecido pelo número: o robô já sabe a tabela de preço dele e o histórico de pedidos.

## Prospecção de clientes

A prospecção é uma lista de empresas que ainda não compram da Innovax, cada uma numa etapa, com lembrete de quando voltar a falar. Isso se chama **CRM**: um caderno organizado de possíveis clientes.

### Etapas de cada contato

Novo contato → Primeira conversa → Orçamento enviado → Negociando → Fechou (vira cliente) ou Não fechou (com o motivo).

Cada cartão guarda: nome da empresa, ramo, responsável, WhatsApp, Instagram, o que ela poderia comprar, próxima data de contato e anotações de cada conversa.

### Onde achar os contatos

- Google Maps da cidade e região: lojas, clínicas, academias, restaurantes, escolas, igrejas, oficinas.
- Instagram de comércios locais com fachada ou vitrine fraca.
- Indicação de clientes atuais.
- Lojas novas abrindo (fachada, inauguração, cartão, uniforme).

### O que oferecer por ramo

| Ramo | Produtos para oferecer |
| --- | --- |
| Lojas e comércio | Fachada, adesivo de vitrine, banner de promoção, sacolas |
| Restaurantes e lanchonetes | Cardápio, adesivo de parede, placa, panfleto de delivery |
| Clínicas e consultórios | Placa de fachada, sinalização interna, cartão, receituário |
| Academias | Adesivo de parede, lona, banner de planos |
| Escolas | Faixas, banners de matrícula, adesivos, material de eventos |
| Outras gráficas (revenda) | Adesivo e lona no preço de revenda |

### Recursos do sistema

- **Lembretes do dia:** quem precisa receber mensagem hoje.
- **Mensagens prontas** por ramo, que abrem no WhatsApp com o nome da empresa já preenchido.
- **Reativação:** lista automática de clientes que não compram há 60 dias, com mensagem pronta.
- **Datas do comércio:** aviso semanas antes de Dia das Mães, Dia dos Pais, Black Friday, Natal e volta às aulas, para oferecer material.
- **Resultado:** quantos contatos viraram clientes e quanto venderam.

Mande mensagem uma empresa por vez, com texto personalizado. Envio em massa para quem não pediu irrita e faz o WhatsApp bloquear o número.

## Banco de dados e tecnologia

Use o mesmo caminho do sistema da FF: Claude Code para programar, GitHub para guardar o código, Supabase para o banco de dados e login, Vercel para colocar no ar, e telas desenhadas no Google Stitch com as cores da Innovax. Por ser um sistema da sua empresa (uso comercial), considere o plano pago da Vercel ou outra hospedagem que permita isso.

**Banco de dados** é onde tudo fica guardado, organizado em “tabelas” (como abas de uma planilha).

| Tabela | O que guarda |
| --- | --- |
| usuarios | Quem usa o sistema e o perfil (dono, atendente, produção) |
| tabelas\_preco | Revenda, Cliente final, Com aplicação e as outras que criar |
| clientes | Dados do cliente e a tabela de preço dele |
| fornecedores | Terceirizados e o que fornecem |
| materiais | Insumos com custo e estoque |
| produtos | Produtos e serviços, unidade, se é terceirizado, custo |
| produto\_precos | Preço de cada produto em cada tabela de preço |
| produto\_composicao | Materiais que formam um produto feito na casa |
| orcamentos / orcamento\_itens | Orçamentos e seus itens com medidas |
| pedidos / pedido\_itens | Pedidos, etapas, artes e valores (custo guardado no momento da venda) |
| compras\_fornecedor | Pedidos feitos aos terceirizados |
| contas\_receber / contas\_pagar | O que entra e o que sai |
| despesas\_fixas | Aluguel, energia, salários etc. |
| leads / interacoes | Contatos da prospecção e o histórico de conversas |
| mensagens\_modelo | Textos prontos do WhatsApp |

**Regra importante:** o custo e o preço são copiados para o pedido na hora da venda. Assim, se o fornecedor aumentar o preço amanhã, o lucro dos pedidos antigos não muda.

**Segurança:** no Supabase, ative as regras de acesso (RLS) para que só o perfil dono consiga ler custos e lucro.

## Ordem de construção no Claude Code

Construa em 7 etapas, testando cada uma na gráfica antes de passar para a próxima. Ao fim da etapa 3 a Innovax já pode usar o sistema no dia a dia.

1. **Base:** login, perfis (dono, atendente, produção), cadastros de clientes, fornecedores, materiais, tabelas de preço e produtos com preço por tabela.
2. **Orçamento:** cálculo por m², metro e unidade, PDF com a logo e botão de enviar pelo WhatsApp (nível 1).
3. **Pedidos e terceirizados:** orçamento vira pedido, etapas, artes no pedido, pedido ao fornecedor.
4. **Financeiro e lucro:** contas a receber e a pagar, caixa do dia, lucro por pedido e painel do dono.
5. **Produção:** quadro de etapas e agenda de instalação.
6. **Prospecção:** CRM, lembretes, mensagens prontas e reativação de clientes.
7. **WhatsApp automático e app:** API oficial (nível 2), depois robô com IA (nível 3), e o sistema instalável no celular e no PC.

### Primeiro pedido para o Claude Code

Cole este documento numa pasta do projeto (ex.: `docs/innovax.md`) e comece com:

```
Leia docs/innovax.md. Vamos construir o sistema da gráfica Innovax em etapas, usando Next.js, Supabase e Vercel. Agora faça só a ETAPA 1: crie as tabelas usuarios, tabelas_preco, clientes, fornecedores, materiais, produtos, produto_precos e produto_composicao no Supabase, com regras de acesso (RLS) em que só o perfil "dono" lê custo e lucro. Depois crie o login e as telas de cadastro. Cada produto tem um custo e um preço para cada tabela de preço; cada cliente fica ligado a uma tabela. Use como teste o adesivo vinil: custo R$ 30/m², Revenda R$ 55, Cliente final R$ 80, Cliente final com aplicação R$ 100, Cliente final com urgência R$ 110. Use as cores rosa magenta e preto. Antes de programar, me mostre o plano e espere eu aprovar.
```

Para cada etapa seguinte, troque o final: “Agora faça só a ETAPA 2” e assim por diante.

## Lalumia × Innovax

O Innovax copia o que o Lalumia tem de essencial e acrescenta o que a gráfica precisa: preço por tipo de cliente, controle de terceirizados, lucro por pedido e prospecção. Os planos do Lalumia vão de R$ 99,90 a R$ 269,90 por mês ([página de planos](https://www.lalumia.com.br/planos), consultada em 18/12/2026).

| Recurso | Lalumia | Innovax |
| --- | --- | --- |
| Orçamento por m², metro e unidade | Todos os planos | Etapa 2 |
| Produto montado a partir dos materiais | Todos os planos | Etapa 1 |
| Produção por setores | Todos os planos | Etapa 5 |
| Artes guardadas no pedido | 25 GB a 500 GB, conforme o plano | Etapa 3, no armazenamento do Supabase |
| Estoque, compras e financeiro | Todos os planos | Etapas 3 e 4 |
| Cobrança integrada (Asaas, PagSeguro, Mercado Pago, Cora) | Todos os planos | Depois da etapa 4 |
| Nota fiscal e espaço do contador | Todos os planos | Fica para depois |
| WhatsApp integrado | A partir de R$ 179,90 | Etapa 2 (botões) e etapa 7 (API) |
| IA que atende e monta orçamento | Só no plano de R$ 269,90 | Etapa 7 |
| Preço diferente por tipo de cliente | Não informado na página | Etapa 1 |
| Controle de terceirizados com conta a pagar | Não informado na página | Etapa 3 |
| Lucro por pedido, produto e tipo de cliente | Não informado na página | Etapa 4 |
| Prospecção com lembretes (CRM) | Citado, sem detalhes | Etapa 6 |

## Decisões da Innovax

| Assunto | Decisão |
| --- | --- |
| Tabelas de preço | Revenda R$ 55, Cliente final sem aplicação R$ 80, Cliente final com aplicação R$ 100, Cliente final com urgência R$ 110 (adesivo, por m²) |
| Aplicação | Normalmente terceirizada, R$ 15 a 20 por m²; às vezes feita pela equipe. Em cada pedido o atendente escolhe quem aplica, e o custo entra no lucro. |
| Pagamento | 50% de entrada e 50% na entrega, ou o valor total no cartão antes. O sistema avisa se um pedido for para produção sem a entrada paga. |
| Nota fiscal | MEI, emitida no site do governo. O sistema guarda o número e o PDF da nota no pedido e mostra quanto a Innovax já faturou no ano, para avisar quando estiver perto do limite do MEI. |
| Usuários | Álvaro e Nycolas: sócios, perfil Dono (veem custo e lucro). Vitória e Raquel: atendentes (não veem custo). |
| Cores das telas | Rosa magenta e preto. |

## Fornecedores

O mesmo produto pode vir de fornecedores com custos diferentes, e o sistema calcula o lucro pelo fornecedor escolhido em cada pedido.

| Fornecedor | Produto | Custo |
| --- | --- | --- |
| Gráfica Inovar | Adesivo | R$ 30/m² |
| Expresso | Adesivo | R$ 55/m² |

Com o adesivo da Expresso, a revenda a R$ 55 não dá lucro e o cliente final a R$ 80 dá R$ 25/m². O sistema mostra esse aviso no orçamento quando o lucro fica abaixo do mínimo.

## O que ainda falta definir

- [ ] Os outros fornecedores (ACM, acrílico, lona, letreiro etc.), com o produto e o custo de cada um.
- [ ] Taxas da maquininha: débito, crédito à vista e parcelado.
- [ ] Arquivo da logo da Innovax para as telas no Google Stitch.
- [ ] Quantos centímetros de margem de corte por lado em cada produto, e as larguras de bobina dos outros materiais (lona, perfurado etc.).
- [ ] Fornecedor de corte a laser: nome, preço do minuto de corte e produtos que compram prontos.
- [ ] Gráfica de São Paulo: link, produtos que vêm de lá, custo, frete e prazo.

Nada disso impede de começar a etapa 1: esses dados podem ser cadastrados depois, dentro do próprio sistema.
