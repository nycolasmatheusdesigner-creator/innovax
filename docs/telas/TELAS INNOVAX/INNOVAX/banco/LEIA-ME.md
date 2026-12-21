# Banco de dados — PostgreSQL / Supabase

O SQL é uma proposta de migração inicial, não um banco hospedado nem uma migração testada. Use projeto Supabase **dev vazio**. `auth.users`, roles `anon` e `authenticated` são premissas desse ambiente. Não rode em produção sem revisão, backup e teste.

1. Verifique a versão PostgreSQL e execute 001_schema.sql com a role de migração.
2. Execute 002_config_inicial.sql. Ele cria tabelas aprovadas e configurações mínimas. Não há preço real confirmado para os adicionais.
3. Opcionalmente, execute 003_demo_opcional.sql **uma vez** apenas em dev descartável. Contém preços e custos fictícios, não use em produção.
4. Convide os quatro colaboradores via Auth e associe manualmente cada UUID validado a `innovax.colaboradores` (perfil dono para Álvaro e Nycolas, atendente para Vitória/Raquel). Não permitir que o usuário escolha/edite o papel. Provisionamento deve ser servidor/admin com log.
5. Configure backend server-only com role de menor privilégio e políticas apropriadas de RLS. Por padrão o schema está privado e os clientes finais não têm grants/policies. O SQL não habilita a conexão normal do backend automaticamente: a estratégia de role/policies precisa ser criada e testada antes do uso. Revise também privilégios de funções e views novas, que não devem ser públicos.
6. Implemente transações e invariantes entre tabelas conforme docs/02 e 04: consistência dos totais e rateio, vínculo item/pedido, preço ativo, fonte padrão e tipo, proibição de acesso, saldo de parcela/despesa, limite de estorno, caixa aberto e saldo físico, não duplicidade, cancelamentos auditados. CHECKs básicos e UNIQUE não substituem essas validações. Use migrações adicionais e testes de concorrência.
7. Relatórios gerenciais são consultas privadas (ou views privadas); use intervalos e registros reais, tratando estornos, pagamentos parciais e custos desconhecidos. Não crie colunas de saldo duplicadas. As condições comerciais e dados fiscais reais devem ser confirmados.

## Relacionamentos centrais
- colaboradores ← auth.users
- clientes → tabelas_preco ← produto_precos → produtos
- produto_fontes_custo → produtos + fornecedores (NULL fornecedor = custo interno)
- orcamentos → clientes + tabela; orcamento_itens/adicionais/custos são snapshots
- vendas → orçamento único (ou PDV sem orçamento) + sessão quando PDV
- venda_itens → venda; producao_cards → venda_item; instalacoes → card; terceirizados → item/fornecedor
- parcelas_receber → venda; recebimentos → parcela; estornos → recebimento
- despesas → categoria/fornecedor/item opcionais; despesa_pagamentos → despesa; estornos → pagamento
- caixa_sessoes → caixas; caixa_movimentos e recebimentos/pagamentos em dinheiro → sessão
- ajustes_custo → item, para diferença entre custo previsto e realizado
- auditoria/idempotencia → colaboradores

## Dados e integridade
As tabelas usam UUIDs e NUMERIC; os números comerciais de orçamento/venda são sequências independentes. Os serviços devem lidar com lacunas de sequência. Total gerado de cabeçalho depende dos subtotais persistidos, conciliados com itens pelo serviço transacional. Não use enum como tradução na interface. Adicione índices/constraints e funções de domínio conforme testes. Não conceder acesso direto a tabelas de custo a nenhum perfil web, inclusive Dono: o servidor autoriza e filtra a resposta. Verificar negativos, valores nulos, estornos, datas e limites. O esquema inicial suporta cancelamento integral e estorno parcial de pagamento; devolução comercial parcial exige extensão aprovada. 
