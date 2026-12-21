# 01 — Especificação funcional e visual

## Padrão visual obrigatório
- Login: `innovax-01-login-v5.html`, fundo preto, formulário centralizado e logo oficial.
- Shell interno: `innovax-02-menu-lateral-v4.html`. Sidebar flutuante, raio 25px, margem 16px, largura expandida 286px e compacta 82px. Preto/grafite com luz magenta, ícones individuais, indicador ativo, perfil no rodapé; drawer mobile. Não redesenhar.
- Paleta base: magenta #DC2873, preto #111114, fundo claro #F4F3F6, superfícies brancas com sombras sutis; Inter com fallback sans-serif. Reutilizar gradientes e tokens do HTML, não substituir por cores sólidas genéricas.
- Cabeçalho flutuante, cartões refinados, arredondados, estados de foco, acessibilidade por teclado e contraste. Responsivo: desktop, tablet e celular. Evitar cortes em tabelas; rolagem horizontal intencional para Kanban.
- Referências originais podem conter subtítulos decorativos e dados fictícios. Preservar layout e hierarquia, mas ajustar textos e números ao dado real. Não adicionar propaganda.
- Sidebar: Painel, Atendimento, Orçamentos, Pedidos, Produção, Terceirizados, Financeiro, Prospecção, Cadastros (Clientes, Fornecedores, Produtos, Tabelas de preço). Nav ativa e breadcrumb dinâmicos.

## Rotas propostas (não nomes de arquivos obrigatórios)
| Rota | Referência | Conteúdo |
|---|---|---|
| /login | 01 Login V5 | autenticação, recuperação, sessão |
| /painel | 02 Menu V4 | resumo operacional, urgências, fluxo e atalhos; Venda rápida |
| /cadastros/clientes | 03 | lista/busca/filtro, drawer de cadastro e edição |
| /cadastros/fornecedores | 04 | lista/busca/categoria, drawer |
| /cadastros/produtos | 05 | catálogo, custos e fornecedores, grade de preços, alerta margem, venda rápida |
| /cadastros/tabelas | 06 | lista, criação, edição, ativação/inativação |
| /orcamentos/novo | 07 | cliente, itens, dimensões, adicionais, resumo, PDF, WhatsApp |
| /producao | 08 | Kanban, filtros, agenda de instalação, edição do card |
| /financeiro | 09 V2 | painel proprietário, custos livres, recebíveis, ranking e caixa |
| /atendimento/venda-rapida | 10 | PDV e operação de caixa |
| /orcamentos/:id/pdf | 11 PDF | documento A4 comercial |
| /atendimento | a definir | triagem atendimento normal ou venda rápida |
| /orcamentos | a definir | histórico, status, busca e revisão |
| /pedidos | a definir | pedidos aprovados, pagamentos, prazos, conversão para produção |
| /terceirizados | a definir | solicitações aos fornecedores e prazos |
| /prospeccao | a definir | leads, origem, próxima ação, pipeline básico |

As cinco rotas sem HTML próprio e os detalhes operacionais devem ser implementados conforme regras e receber validação visual; não alegar que já foram aprovados.

## Campos e operações
**Clientes**: nome/razão social, WhatsApp, CPF/CNPJ (opcional; texto), endereço, tabela de preço obrigatória, origem, observações, ativo. Busca nome/contato/documento; não exigir cliente para PDV. CPF/CNPJ e telefone não inventados. Origem: WhatsApp, Instagram, Indicação, Presencial, Prospecção, Outro.

**Fornecedores**: nome, WhatsApp, categoria, o que fornece, prazo em dias úteis (0=same day; vazio=a combinar), forma de pagamento, observações, ativo. Categorias propostas: impressão terceirizada, insumos e materiais, acabamento/instalação, outros. Dados do fornecedor não precisam aparecer no orçamento comercial.

**Produtos**: nome, unidade (m², metro linear, unidade, milheiro), tipo (terceirizado/feito na casa), fornecedores vinculados e custo por fornecedor/unidade, origem de custo padrão, custo interno quando aplicável, preços por tabela, disponível na venda rápida, ativo. Dono vê grade de vendas/custos/lucro bruto/margem; margem abaixo de 30% em vermelho. Atendente apenas tabela de venda.

**Tabelas de preço**: nome único, descrição, ativa. Criação/edição exclusiva dos donos; sem apagar histórico. Inativar impede novos usos, clientes afetados precisam reassociação antes de novo orçamento.

**Orçamento**: cliente vinculado, tabela automática, vários itens, produto, fornecedor padrão interno, largura/altura em m, quantidade em peças, área/quantidade comercial, preço unitário, adicionais por m² (laminação, refile, bainha, ilhós, aplicação), totais, observações, validade, prazo, condições de pagamento, data/número, status. Botões salvar, gerar PDF, enviar WhatsApp. Dono vê custo/lucro bruto estimado; atendente não. PDF deve ter apenas informações comerciais.

**Pedidos**: proveniência (orçamento aprovado ou venda rápida), cliente, itens confirmados, pagamento/parcelas, prazo, responsável, status, observações. Venda rápida finalizada cria venda própria direta, não entra na produção por padrão.

**Produção**: serviço/cliente/medidas/quantidade/prazo/bandeira de urgência/responsável/progresso. Colunas Aguardando, Em produção, Acabamento, Pronto. Arrastar e soltar + seletor mobile. Indicadores pedidos no quadro, vencem hoje, atrasados, instalações futuras. Agenda com data/hora e responsável. Produção pode ter um card por item de pedido.

**Terceirizados**: pedido e item, fornecedor, serviço/quantidade/medida, envio, prazo, recebimento, status, observações. Custo e pagamento somente Dono; atendente vê dados operacionais autorizados.

**Financeiro**: período, faturamento, lucro estimado, margem, recebido, a receber (inclui atrasado), atrasado, saídas, saldo, gráfico entradas/saídas, ranking lucro bruto por produto, pagamentos por método. Cadastro de gasto com nome livre, categoria personalizada, valor, competência, vencimento, forma de pagamento, observação, vínculo opcional com pedido/fornecedor e classificação econômica. Pendente não sai do caixa. Pagamento parcial deve ser representado por eventos.

**Venda rápida**: serviços de balcão (xerox, impressão, plastificação, digitalização, encadernação e outros produtos configurados), carrinho, quantidade, desconto, cliente opcional, Pix/dinheiro/débito/crédito, valor recebido/troco, abertura/fechamento do caixa, sangria, suprimento, histórico e responsável. Não exige criação de orçamento nem entrada em Kanban. Sem duplicidade no fluxo financeiro.

**Prospecção**: mínimo sugerido — nome do lead, empresa, contato, origem, etapa, responsável, próxima ação, notas. Não disparar spam; envio manual até integração autorizada.

## Identidade do PDF
Modelo original aprovado em referencias/pdf. A4 retrato, cabeçalho preto, marca oficial, número, emissão, destinatário, validade, tabela de descrição/medidas/quantidade/base/preço unitário/total, total magenta, condições, prazo, observações e rodapé. Paginação e cabeçalho de tabela repetido em propostas longas. Sem preço de custo, lucro, margem ou nomes de fornecedores.
