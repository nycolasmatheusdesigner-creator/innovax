# INNOVAX — pacote de implementação
**Documento de partida · 18/12/2026 · Sistema interno da gráfica**

Este pacote reúne as 10 telas HTML e o modelo A4 aprovados por Nycolas, a logo oficial e a especificação para transformar os protótipos em uma aplicação integrada. Não é uma aplicação pronta para produção.

## Comece aqui
1. Extraia o ZIP em uma pasta própria, por exemplo `INNOVAX`.
2. Abra essa pasta no VS Code e no Claude Code. Preserve `referencias/` somente para leitura.
3. Leia `PROMPT_MESTRE.md` e use seu conteúdo como primeira instrução ao Claude Code. O arquivo `CLAUDE.md` contém as regras permanentes do projeto.
4. O Claude deve ler os documentos, propor a implementação e criar o app em `app/`, sem sobrescrever as referências. Implemente por etapas e valide cada uma.
5. Crie um projeto Supabase **de desenvolvimento** separado, configure as credenciais apenas em variáveis de ambiente locais e valide as migrações e testes antes de criar o ambiente de produção.

## Conteúdo
- `referencias/html/`: 10 protótipos originais, incluindo Login V5, Menu V4 e Financeiro V2.
- `referencias/pdf/`: modelo de orçamento A4 aprovado.
- `assets/logo-innovax.webp`: arquivo original da marca.
- `docs/01-especificacao.md`: módulos, fluxo e campos.
- `docs/02-regras-de-negocio.md`: cálculos, estados e integrações.
- `docs/03-arquitetura-e-permissoes.md`: stack proposta, segurança e matriz de acesso.
- `docs/04-contratos-e-integracoes.md`: API, fluxos transacionais, PDF e WhatsApp.
- `docs/05-plano-implementacao.md`: roteiro, lacunas, critérios e decisões pendentes.
- `banco/001_schema.sql`: migração inicial PostgreSQL/Supabase (esquema privado).
- `banco/002_config_inicial.sql`: tabelas de preço padrão e dados de configuração.
- `banco/003_demo_opcional.sql`: exemplos exclusivos para desenvolvimento.
- `banco/LEIA-ME.md`: execução, segurança e limites do SQL.
- `tests/aceitacao.md`: cenários de teste, incluindo cálculo, permissões e não duplicidade.
- `manifesto-referencias.sha256`: SHA-256 dos arquivos originais copiados.
- `PROMPT_MESTRE.md` e `CLAUDE.md`: instruções para iniciar e manter o projeto.

## Escopo
Uma única gráfica, INNOVAX, sediada em Simão Dias–SE. Quatro colaboradores: Álvaro e Nycolas (Dono); Vitória e Raquel (Atendente). Não é SaaS para revenda. Não há cobrança de assinatura, página pública de vendas, multiempresa ou cadastro aberto.

**Importante:** os protótipos são especificações visuais com dados simulados e armazenamento local. Não transportar os dados locais nem as permissões simuladas para produção. O sistema real começa vazio, exceto configurações autorizadas. Não usar contatos, custos ou condições de pagamento fictícios em documentos reais.

## Verificação do pacote
Os 10 HTMLs e o PDF foram recuperados das versões aprovadas, sem alterações. A sintaxe dos scripts inline foi verificada, e o trecho HTML do menu lateral é idêntico nos nove protótipos internos. O PDF possui uma página A4. Esta preparação não inclui teste visual de todas as telas nem execução do SQL em PostgreSQL; esses testes são gates da implementação.
