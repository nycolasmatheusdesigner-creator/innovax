# 03 — Arquitetura e permissões

## Proposta técnica
- Frontend Next.js/TypeScript, CSS/tokens extraídos das referências, componentes: AppShell, Sidebar, TopBar, PageHeader, MetricCard, DataTable, Drawer, MoneyInput, StatusBadge, KanbanCard, QuoteSummary, Cart, EmptyState.
- Backend no servidor da aplicação; serviços de domínio e validação de entrada. PostgreSQL/Supabase Auth para persistência e sessão; recomendação, não decisão contratual do usuário. Não expor esquema privado do negócio via API pública. Supabase Auth identifica o usuário; o backend consulta perfil ativo por UUID. O perfil nunca vem de uma escolha na tela.
- `app/` organizado por features e rotas, servidor separado de componentes client; `server/domain` regras, `server/db` repos, `server/auth` autorização, `server/pdf` geração, testes em CI. Não importar arquivos server-only em bundles client.
- Migrações versionadas, ambiente local/dev/staging/prod, dados demo separados. Segredos em variável de ambiente e .gitignore. Exemplo: SUPABASE_URL, SUPABASE_ANON_KEY (somente chave pública Auth), DATABASE_URL_SERVER (credencial restrita servidor), nunca usar NEXT_PUBLIC para segredo. Não usar credencial admin no navegador.
- A migração define schema privado, RLS habilitada sem acesso de anon/authenticated, e revoga privilégios deles. Criar role de conexão backend com privilégios mínimos em ambiente seguro, separada da role de migração; políticas RLS apropriadas à role de backend (ou acesso restrito server-only explicitamente projetado) são etapa de implantação. Sem políticas, role comum não consegue consultar. Não conceder BYPASSRLS a usuários finais. Caso use service role, apenas server e somente para operações justificadas. Auditoria e autorização em cada endpoint são obrigatórias mesmo com RLS. Nenhuma API genérica de SQL.
- Autenticação: convite por dono/admin; recuperação de senha por provedor; sessão expira, logout; perfil desativado não acessa. Provisionar quatro UUIDs após convite; não seedar senha. Não registrar tokens nem dados privados em logs de navegador.
- Considerar minimização de CPF/CNPJ, controle de acesso, backup e retenção. Não apresentar como certificação LGPD. Definir política com a empresa antes de uso real.

## Matriz de acesso
D = Dono (Álvaro/Nycolas), A = Atendente (Vitória/Raquel).
| Operação | D | A |
|---|---|---|
| Painel operacional | Sim | Sim |
| Criar/editar clientes | Sim | Sim |
| Fornecedores: consulta operacional | Sim | Sim |
| Gerenciar fornecedores | Sim | Não (proposta) |
| Consultar catálogo e preço de venda | Sim | Sim |
| Criar/editar produto, fonte, custo, tabela e preço | Sim | Não |
| Custo, lucro, margem, fornecedor/custo no orçamento | Sim | Não |
| Criar/editar/enviar orçamento | Sim | Sim |
| Aprovar orçamento / gerar pedido | Sim | Sim, com confirmação |
| PDF e WhatsApp comercial | Sim | Sim |
| Acompanhar pedidos e produção, etapas, prazos | Sim | Sim |
| Terceirizados (visão operacional, sem valores de compra) | Sim | Sim |
| Despesas, relatórios gerenciais, saldo consolidado e ranking financeiro | Sim | Não |
| Consultar parcelas do pedido e registrar recebimento operacional | Sim | Sim |
| PDV, abertura/fechamento, suprimentos/sangrias | Sim | Sim |
| Revisar caixa, estornos/cancelamentos confirmados e descontos fora da política | Sim | Não (proposta) |
| Prospecção | Sim | Sim |
| Gerenciar colaboradores e configurações | Sim | Não |
| Exportar dados gerenciais / auditoria completa | Sim | Não |

Decisões propostas onde não havia regra expressa: edição dos fornecedores somente Dono; exceções de descontos e estornos somente Dono; Atendente pode atualizar produção e registrar recebimento sem acesso ao painel consolidado. Validar com Nycolas. As rotas e botões devem refletir o papel, mas esconder botões não é segurança.

## Separação de dados
- DTO público comercial: id/nome do produto, unidade, tabela, preço, adicional de venda, dimensões, quantidade, total. Não incluir fontes de custo, custo, margem, lucro, ranking. DTO privado dono separado, endpoint separado.
- Snapshot de custo e preços internos ficam em tabelas privadas; referências não são acessíveis publicamente. PDF e WhatsApp recebem somente DTO comercial e dados necessários do cliente. Não interpolar observações internas.
- Cada mutation valida token, perfil, recurso, status, inputs e versão. Recalcular no servidor, não confiar no total do navegador. Sanitizar notas e nomes (não montar HTML sem escape). Rate limit para autenticação e endpoints de alteração; logs estruturados sem dados desnecessários.
- Idempotency-Key por operação, constraint UNIQUE + lock transacional. O servidor guarda hash da requisição e resposta lógica; mesma chave com payload diferente responde conflito. Lock na sessão de caixa ao finalizar/fechar; na parcela ao receber; no orçamento ao aprovar; na despesa ao pagar. Sem dupla cobrança; mensagens de erro claras.
- Auditoria: ator, ação, tipo/id, timestamp, motivo, versão, metadados privados minimizados. Estornos não apagam eventos. Testes comparem dois perfis em requisições diretas, incluindo usuário sem sessão.
