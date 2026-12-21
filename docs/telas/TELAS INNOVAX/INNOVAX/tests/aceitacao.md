# Testes de aceitação — INNOVAX

Critérios para o Claude Code automatizar em testes unitários, integração PostgreSQL/dev, API e E2E (desktop/mobile). Valores abaixo são cenários isolados, não dados reais. Use banco descartável; nunca execute cenários destrutivos em produção.

| ID | Cenário | Resultado esperado |
|---|---|---|
| VIS-01 | Abrir login desktop e celular | Mesmo layout V5, logo oficial, fundo preto, centralização e campos legíveis. |
| VIS-02 | Navegar entre todas as rotas internas | Sidebar V4 único, mesmos gradientes, brilho, espaçamentos, logo e tipografia; só item ativo e perfil mudam. |
| VIS-03 | 1440×900, 1280×800 e 390×844 | Sem corte de campos ou sobreposição; menu mobile abre/fecha; tabelas podem rolar internamente; foco e teclado funcionam. |
| AUTH-01 | Álvaro/Nycolas e Vitória/Raquel com sessão real | Dono tem acesso a tudo autorizado; Atendente vê apenas informações comerciais e operacionais. |
| AUTH-02 | Atendente força URL do financeiro ou chamadas privadas de produtos e orçamento | 403; sem custo/lucro/margem em JSON, HTML, bundles, cache, localStorage, erros ou exportações. Não basta ocultar CSS. |
| AUTH-03 | Usuário sem sessão, desativado ou papel forjado | 401/403; campos extras de perfil não elevam privilégio; nenhum endpoint permite escolha de perfil. |
| CAD-01 | Criar e editar cliente, fornecedor, produto e tabela | Validações, busca/filtro, IDs estáveis; renomear tabela não desfaz vínculos; desativar registros não apaga história. |
| CAD-02 | Criar tabela personalizada; produto sem preço nela | Preço pode ser cadastrado; até então item não entra no orçamento, sem valor padrão inventado. |
| CAD-03 | Produto com fontes Inovar R$30 e Expresso R$55 por m² | Ambas persistem; alterar fonte padrão não altera custo de propostas já salvas; atendente não vê custos. |
| CALC-01 | 2,50 × 1,80 m × 2 peças, tabela R$80/m² e laminação R$15/m² | Área 9,00 m²; base R$720, adicional R$135, total R$855. |
| CALC-02 | CALC-01, custo base R$30/m² e laminação R$7/m² | Custo R$333, lucro bruto R$522, margem 61,05%, visível só Dono. |
| CALC-03 | Revenda R$55/m², custo Inovar R$30 | Lucro R$25, margem 45,45%; Expresso R$55 → lucro zero, margem 0% em vermelho. |
| CALC-04 | Preço R$100, custos R$70 e R$70,01 | 30% exato sem alerta; 29,99% em vermelho. Preço zero → margem indefinida, não divisão por zero. |
| CALC-05 | Testar 3 m lineares × 2, preço R$10/m; 7 unidades × R$3; 2 milheiros (2.000 peças) × R$90 | R$60, R$21 e R$180, respectivamente. Política de fração de milheiro deve ser confirmada. |
| CALC-06 | Largura/altura negativa ou zero, quantidade fracionária, NaN, desconto maior do que subtotal | Bloqueio na API com erro de campo; nenhum evento financeiro. |
| CALC-07 | Tabela inclui aplicação, usuário marca aplicação novamente | Impede duplicidade; custos desconhecidos não viram zero. |
| CALC-08 | Precificação de item com base decimal de alta precisão | Recalcular no servidor sem float binário; arredondar somente totais de linha; rateio de desconto soma exatamente ao desconto total. |
| ORC-01 | Cliente muda de tabela após orçamento salvo | Documento salvo conserva versão da tabela, preços e condições; reprecificação exige confirmação explícita. |
| ORC-02 | Aprovar orçamento duas vezes, inclusive em requisições concorrentes | Uma venda/pedido e uma coleção de parcelas; mesma resposta lógica; sem dupla produção/faturamento. |
| ORC-03 | Exportar PDF como Dono e Atendente | PDF A4 conforme referência, dados comerciais, valores, condição/prazo/validade; SEM custo, lucro, margem, fornecedor privado ou notas internas, inclusive metadados. |
| ORC-04 | PDF com 25 itens, nomes extensos e observações | Quebras de página corretas, cabeçalhos legíveis, sem truncar totais nem sobrepor rodapé. |
| ORC-05 | Enviar via WhatsApp | Prévia comercial e número validado; sem custos; abrir conversa ou fluxo de envio autorizado, sem simular entrega; PDF anexado manualmente se não houver API oficial configurada. |
| PROD-01 | Confirmar serviço que exige produção | Card com pedido/cliente/medida/prazo/responsável; operação update única e auditada. |
| PROD-02 | Mover cartão entre etapas, urgência e instalação agendada | Contadores e barra coerentes; Pronto 100%; “vence hoje” usa a data local; agenda não confunde entrega com instalação. |
| PDV-01 | Tentar venda rápida antes de abrir caixa | Rejeitada sem criar venda/recebimento. |
| PDV-02 | Abrir com R$100; vender R$25 em dinheiro, cliente vazio, receber R$50 | Cliente opcional; troco R$25; venda única e recebimento R$25; esperado físico R$125. |
| PDV-03 | Após PDV-02, suprimento R$20 e sangria R$10; Pix R$40 confirmado; fechar com R$135 | Esperado físico R$135, diferença zero; Pix fora do físico; faturamento R$65 e recebimentos R$65 no período; suprimento/sangria/abertura não são receitas. |
| PDV-04 | Corrida: dois checkouts com mesma chave; fechamento simultâneo | Uma venda por checkout, locks garantem caixa aberto e contagem esperada consistente; mesma chave com payload diferente retorna 409. |
| PDV-05 | Fechar com diferença de R$5, depois registrar venda | Exige justificativa no fechamento; nova venda na sessão encerrada rejeitada; diferença auditada. |
| PDV-06 | Pagamento em dinheiro menor que total, sangria acima do esperado, desconto inválido | Rejeitar; rollback integral; sem lançamentos órfãos. |
| FIN-01 | Venda a prazo R$1.000, custo direto R$400, recebimento confirmado R$300, despesa operacional reconhecida e paga R$100 | Receita R$1.000, resultado estimado R$500, margem 50%; recebido R$300, a receber R$700 e fluxo líquido R$200 (se nenhum outro movimento externo). |
| FIN-02 | Parcela R$200 vencida ontem, outra R$500 vence amanhã, ambas abertas | A receber R$700; atrasado R$200; não somar atrasado novamente ao saldo. |
| FIN-03 | Cadastrar “Manutenção da guilhotina — troca de lâmina” R$80 e categoria nova | Nome preservado e despesa visível ao Dono; parcial paga R$30 → saldo R$50; não exigir mudança de código. |
| FIN-04 | Custo direto de venda R$100 já reconhecido; fornecedor recebe R$100 vinculado | Fluxo de caixa tem saída R$100 quando liquidado; resultado não debita o custo novamente. Se custo real R$120, ajuste +R$20 (custo) → total econômico R$120. |
| FIN-05 | Estorno parcial de pagamento R$25 e repetição da mesma solicitação | Registro compensatório único; recebido diminui R$25 e saldo da parcela reabre quando venda permanece válida; caixa físico reflete estorno em espécie. |
| FIN-06 | Pagamento com cartão autorizado e não liquidado | Venda registrada; recebimento bancário só na liquidação; taxas reconhecidas uma única vez; saldo físico não muda. |
| FIN-07 | Produto com custo desconhecido no período | Não aparece como lucro integral; ranking marca incompletude ou exclui com aviso; margem agregada não é apresentada como confiável sem cobertura. |
| DB-01 | Aplicar migrações 001 e 002 em projeto Supabase dev vazio | Schema, referências FK, ENUM, CHECK, UNIQUE e RLS válidos. Anon/authenticated sem privilégio direto. A role restrita de backend, criada em migração adicional, possui apenas acesso necessário. |
| DB-02 | Simular falha após inserir venda, antes do recibo | Rollback: nenhum item, recebimento, parcela, pedido ou movimento inconsistente fica registrado. |
| DB-03 | Criar backup de dev, restaurar em projeto descartável | IDs, snapshots, auditoria e integridade preservados; documentar procedimento e resultado. |

## Gate de produção
Executar testes, checar as telas contra os HTMLs originais, revisar PDF, políticas de acesso e fluxo de caixa. Aprovação de Nycolas antes de publicar; nenhum dado fictício, senha seedada ou chave secreta versionada. Registrar resultados, falhas, evidências e decisões no repositório.
