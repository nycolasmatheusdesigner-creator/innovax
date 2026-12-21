# 05 — Plano de implementação e lacunas

| Fase | Resultado | Gate |
|---|---|---|
| A | Projeto, configuração, Auth, perfis e AppShell | sessões reais; menu V4 em todas as rotas; testes de acesso |
| B | Cadastros interligados | tabela dinâmica, fornecedores múltiplos, filtros, cálculo grade e acesso |
| C | Orçamentos e documento | cálculo exato; PDF A4 e WhatsApp; snapshots e aprovação idempotente |
| D | Pedidos, produção, terceiros, prospecção | estados, cartões reais, prazos, agenda, sem vazamento de custo |
| E | PDV e caixa | venda anônima, troco e pagamento, sangria, suprimento, fechamento e histórico |
| F | Financeiro | resultado, caixa, recebimentos, despesas livres, ranking e conciliação |
| G | QA, implantação | segurança, testes, backups, restauração, revisão visual e aprovação |

## Lacunas deliberadas dos protótipos
- Autenticação simulada e seletor de perfis devem desaparecer em produção. A restrição visual não protege dados/JS/localStorage.
- HTMLs isolados; menu tem módulos-placeholder. Implementar rotas reais sem regenerar Sidebar.
- Tabelas de preço anteriores usam listas fixas e índices. Migrar para IDs, associação real e preço faltante explícito. Produto e cliente não se sincronizam automaticamente no protótipo.
- Custo e preço das demonstrações só ilustram cálculo. Aplicação pode estar inclusa no preço e não deve ser repetida. Configurar adicionais e unidades.
- Orçamento protótipo imprime uma página simples; PDF aprovado é a referência real. Gerar documento profissional server-side e não expor custos.
- Kanban demonstrativo sem pedido real. Pipeline, agenda, terceirizados e prospecção precisam de persistência. Progresso ex.: 0/45/80/100 por etapa, ajuste manual sujeito a 0–100 e Pronto=100.
- Financeiro demonstra datas fixas, recebimentos aproximados e despesas locais; substituir por eventos, não copiar gráficos e números de amostra. Corrigir cálculos por competência versus data de pagamento.
- PDV usa catálogo hardcoded, caixa local e não integra painel real. Implementar catálogo real e comandos transacionais. Não somar sangria e despesa duas vezes. Conciliação de cartão necessária.
- Não há testes e renderização visual completa de produção. Este pacote não contém aplicação já desenvolvida, ambiente Supabase provisionado ou SQL executado.

## Decisões antes de produção
1. Dados oficiais da gráfica (razão social, CNPJ, endereço, contato, logo de impressão de maior resolução se disponível).
2. E-mails dos quatro colaboradores; convites e recuperação de senha.
3. Preços, custos reais, adicionais e inclusões por tabela, política de mínimos, arredondamentos e milheiro.
4. Condições de pagamento, prazo, validade padrão, autorização de descontos e cancelamentos.
5. Quantos caixas físicos, quem pode abrir/fechar/estornar, saldo inicial, contas e conciliação de cartão.
6. Tratamento de impostos/taxas/despesas e custos diretos reais; validação com responsável contábil.
7. Hospedagem e backups, retenção de informações e contrato do provedor.

## Validação visual e de entrega
- Comparar screenshots das rotas com referências em 1440×900, 1280×800 e 390×844. Sidebar original dimensionado, recolhimento funcional, mobile sem overflow de página, navegação e foco corretos.
- Comparar PDF gerado com referência: logo, cabeçalho, total, alinhamento, margens, 1 e várias páginas. Testar dados longos.
- Testar todas as ações, mensagens e estados vazios/erro/espera. Acesso negado na API mesmo quando forçado URL.
- Aplicar migrações só em dev inicialmente. Testar rollback/restauração e documentar versão. Não publicar sem aprovação.
