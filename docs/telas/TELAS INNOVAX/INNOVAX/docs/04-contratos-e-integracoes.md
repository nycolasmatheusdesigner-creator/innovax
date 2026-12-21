# 04 — Contratos e integrações

## API sugerida
Caminhos ilustrativos; implementar autenticação/validação e DTOs. Use IDs UUID, valores decimais como string (ou centavos), ISO dates. Respostas 401 sem sessão, 403 sem permissão, 409 conflito de versão/idempotência, 422 validação/ausência de preço.

| Operação | Endpoint sugerido |
|---|---|
| perfil do usuário | GET /api/me |
| cadastros | GET/POST /api/clientes; PATCH /api/clientes/:id; idem fornecedores, produtos, tabelas |
| catálogo venda seguro | GET /api/catalogo?tabela_id=...&venda_rapida=... |
| produto custo | GET/PATCH /api/admin/produtos/:id/custos |
| simular orçamento | POST /api/orcamentos/calcular |
| orçamento | POST /api/orcamentos; PATCH /api/orcamentos/:id; POST /api/orcamentos/:id/aprovar |
| PDF | GET /api/orcamentos/:id/pdf |
| pedido / recebimento | GET /api/pedidos; POST /api/parcelas/:id/recebimentos |
| kanban | GET /api/producao; PATCH /api/producao/:id; POST /api/instalacoes |
| terceirizados | GET/POST /api/terceirizados; PATCH /api/terceirizados/:id |
| caixa | POST /api/caixas/abrir; POST /api/caixas/:id/movimentos; POST /api/caixas/:id/fechar |
| PDV | POST /api/pdv/finalizar; GET /api/pdv/historico |
| gastos | POST /api/admin/despesas; PATCH /api/admin/despesas/:id; POST /api/admin/despesas/:id/pagamentos |
| financeiro | GET /api/admin/financeiro?inicio=...&fim=...&referencia=... |
| estornos | POST /api/admin/recebimentos/:id/estornar; POST /api/admin/vendas/:id/cancelar |
| prospecção | GET/POST /api/leads; PATCH /api/leads/:id |

## Exemplos de comandos
POST /api/orcamentos/calcular:
```json
{"cliente_id":"uuid","itens":[{"produto_id":"uuid","largura_m":"2.5","altura_m":"1.8","quantidade":2,"adicional_ids":["uuid-laminacao"]}]}
```
IDs acima são ilustrativos (não UUID válidos). A API busca tabela e preço. Resposta para atendente: tabela, base "9.000000", preço "80.00", adicional "135.00", total "855.00", moeda BRL. Para Dono, endpoint próprio permite estimativa privada. Não devolver campo oculto por CSS.

POST /api/pdv/finalizar (Idempotency-Key obrigatório):
```json
{"caixa_sessao_id":"uuid","cliente_id":null,"itens":[{"produto_id":"uuid","quantidade":10}],"desconto":"0.00","pagamento":{"forma":"dinheiro","valor_entregue":"10.00"}}
```
Exemplo: 10 xerox × R$0,50 = R$5,00; volta R$5,00 de troco. Somente R$5,00 entram em dinheiro. Caixa, venda, parcela, recebimento e snapshots na mesma transação. Em cartão autorizado, criar recebível, não considerar bancariamente liquidado até confirmação.

POST /api/admin/despesas:
```json
{"nome":"Manutenção da plotter","categoria":"Manutenção","valor":"250.00","competencia":"2026-12-18","vencimento":"2026-12-23","tipo_economico":"adicional","forma_prevista":"pix","observacoes":"Exemplo"}
```
O pagamento é um comando separado, com valor, data e conta/sessão quando houver. Evite nome de gasto fixo em código.

## Transações
- Aprovação: lock orçamento; validar estado, versão, totais e validade; inserir venda com orçamento_id UNIQUE, copiar itens e snapshots, criar parcelas, gerar cards dos itens aplicáveis; registrar auditoria e idempotência; commit. Retornar existente em repetição.
- PDV: lock sessão aberta e validar ator; carregar tabela configurada e preços vigentes; gerar venda/itens/parcelas/recebimentos, validar troco e descontos; commit. Operações de caixa esperadas são derivadas dos eventos, não duplicar um segundo lançamento de venda.
- Recebimento: lock parcela; saldo aberto deve cobrir valor, método e liquidação; se caixa físico, lock sessão aberta; inserir evento, atualizar status derivável. Repetição não deve inserir outro.
- Pagamento de despesa: lock despesa, saldo aberto, inserir evento; se caixa físico, lock sessão. Despesa vinculada a custo reconhecido não afeta resultado duas vezes.
- Fechar caixa: lock sessão, totalizar espécie, comparar contado, gravar fechamento/auditoria. Aplicar mesma trava nos movimentos e vendas.
- Cancelar/estornar: autorização Dono, razão obrigatória, validar limite proporcional, manter referência para o evento original e valor compensatório. Relatórios não duplicam retorno de mercadoria, receita e caixa. 

## PDF
Gerar no servidor a partir do orçamento salvo e versão de snapshot; usar A4, fonte incorporada ou fallback confiável, logo em assets/. Referência `innovax-11-modelo-orcamento.pdf`. Repetir cabeçalho da tabela para múltiplas páginas; não cortar linhas, manter totais e condições juntos quando possível. Número e data reais, cliente, itens (medidas/base/quantidade/preço unitário com unidade), adicionais, total e desconto, prazo, validade, condições, dados da empresa confirmados. Não incluir custos, margens, fornecedores nem observações internas. Teste com caracteres portugueses e textos longos. Não adotar número, data, prazo ou pagamento do PDF demo como regra fixa. Gerar arquivo com nome seguro, ex.: INNOVAX-ORC-000042.pdf.

## WhatsApp
Abrir conversa por URL wa.me com telefone normalizado (55 + DDD + número) quando válido e texto comercial codificado; se telefone ausente, oferecer copiar texto e baixar PDF. Não alegar envio automático nem anexar PDF automaticamente por link. Operador anexa PDF e confirma envio. Integração oficial futura e autorizada, sem automação indiscriminada.

## Integração real x exemplos
Os HTML aprovados não compartilham estado de maneira confiável; dados do localStorage são demonstrações. Implementar API integrada. Não reaproveitar chave/id fictícios de demo como registros reais.
