# Prompt mestre — cole no Claude Code

Você é o engenheiro de software responsável pela implementação do INNOVAX — sistema interno de gestão de uma gráfica e comunicação visual. Trabalhe neste projeto com acesso aos arquivos já aprovados.

## Missão
Transformar as referências HTML e o PDF aprovados em uma aplicação de produção integrada, responsiva e segura. O usuário é Nycolas. Não crie um produto comercial para terceiros; INNOVAX é a única empresa. Não redesenhe as telas aprovadas.

## Antes de escrever código
1. Leia CLAUDE.md, README.md, todos os documentos de docs/, os 10 HTMLs originais e o PDF em referencias/. Leia o esquema SQL e os testes. Extraia os padrões visuais diretamente das referências, em especial Sidebar V4, Login V5, Produto com custos e Financeiro V2.
2. Faça um inventário das rotas, componentes, operações, dados e lacunas. Diferencie referência visual de funcionalidade realmente implementada.
3. Proponha um plano de execução por fases, com critérios de aceitação e riscos. Identifique decisões pendentes que realmente bloqueiem a fase atual. Não peça novamente decisões já aprovadas.
4. Sugestão de arquitetura (não obrigatória): Next.js + TypeScript, componentes e CSS reutilizáveis, Supabase Auth e PostgreSQL, backend server-side com serviços de domínio e validação de entrada. Use versões estáveis e compatíveis, verifique documentação oficial e registre versões e comandos. O banco proposto é deliberadamente privado: o navegador não acessa diretamente tabelas de negócio.
5. Crie a aplicação em app/ e migrações versionadas em pasta própria. Não modifique referências. Use Git, .env.example sem segredos, migrations, seeds separados e testes automatizados. Não conecte produção sem aprovação.

## Ordem de implementação
A. Fundamentos: autenticação por convite, quatro perfis, componente único Sidebar V4, navegação, shell, responsividade, bloqueio de acesso, configurações e auditoria.
B. Cadastros: Clientes, Fornecedores, Produtos, Tabelas de preço, adicionais. Relacionamentos por IDs; preços dinâmicos; nenhum valor financeiro privado enviado a atendentes.
C. Orçamentos: cálculo por unidade, tabela do cliente, adicionais, snapshots, múltiplos itens, PDF A4 fiel ao modelo aprovado, envio WhatsApp manual. Aprovação transacional gera pedido uma única vez, sem duplicar venda ou recebimento.
D. Operação: Atendimento, Pedidos, Kanban, agenda de instalação, Terceirizados. Prospecção CRM básica. Os módulos sem HTML aprovado precisam de proposta visual seguindo o mesmo shell, antes de detalhamento.
E. PDV: cliente opcional, catálogo real, abertura/fechamento de caixa, desconto, troco, pagamento, sangria, suprimento, estorno e histórico. Venda, pagamento e vínculo ao caixa gravados atomicamente.
F. Financeiro: resultados por competência, recebimentos/despesas por caixa, contas a receber/pagar, custos com nomes livres, margem, ranking, filtros e relatórios. PDV participa dos mesmos registros; jamais somar duas vezes.
G. QA: testes de cálculo e fronteiras, concorrência/idempotência, perfis, segurança, PDFs e comparação visual desktop/mobile. Backup, restauração, logs de auditoria e guia de implantação.

## Regras que não podem mudar
- Incorpore a marca oficial sem deformá-la. Sidebar V4 idêntico em todas as páginas internas, apenas estado ativo muda. Não acrescente itens top-level sem aprovação. Venda rápida dentro de Atendimento e atalho no Painel.
- Álvaro/Nycolas veem tudo. Vitória/Raquel criam clientes, orçamentos, pedidos, recebem pagamentos e operam PDV/produção dentro das permissões definidas; não consultam custos, lucro ou margem.
- Revenda, Cliente final sem aplicação, Cliente final com aplicação, Cliente final com urgência; tabelas adicionais dinâmicas. Cada cliente tem uma tabela; cada produto recebe um preço para cada tabela aplicável. Ausência de preço impede orçamento, sem fallback silencioso. Custo de adesivo R$ 30 Inovar ou R$ 55 Expresso; venda R$ 55/80/100/110. Esses dados são exemplos.
- Registre todas as vendas, até uma xerox sem cadastro de cliente. O fluxo financeiro deve usar a mesma identidade da venda e do pagamento. Conta pendente não aumenta caixa.
- Sem custos internos em PDFs/WhatsApp. A geração usa exclusivamente DTO público. Dados oficiais e condições reais configuráveis.
- Custos adicionais e despesas com nome livre, categoria, competência, valor, vencimento, pagamento, status, observação. Não descontar duas vezes custos diretos já reconhecidos na venda.
- Não simule autenticação em produção nem confie em IDs, preços, permissões, totals ou perfis fornecidos pelo cliente web.

## Entregáveis de cada fase
Código funcional, migrações aplicadas somente no ambiente de dev autorizado, testes reproduzíveis, breve changelog, instruções para testar, imagens de comparação ou descrição objetiva e lista de pendências reais. Nenhum erro de build ou lint; não substitua funcionalidades por botões inertes. A fase só termina quando os critérios correspondentes em tests/aceitacao.md passarem. Se não conseguir validar alguma etapa, declare claramente.

Comece pela leitura dos arquivos e apresente o plano da Fase A. Não implemente tudo de uma vez sem validar a base.
