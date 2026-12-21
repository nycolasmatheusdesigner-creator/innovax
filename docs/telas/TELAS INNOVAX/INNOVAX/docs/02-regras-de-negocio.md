# 02 — Regras de negócio

## Precificação
- Unidade m²: base = largura_m × altura_m × quantidade de peças. Metro linear: comprimento_m × quantidade. Unidade: quantidade. Milheiro: quantidade / 1.000. A cobrança de fração do milheiro é proposta adotada no protótipo; confirmar política de mínimo e arredondamento antes de produção.
- Valide dimensões positivas e quantidade inteira positiva. Use decimal exato: dimensões e base até 6 casas; preço com precisão de centavos, total de cada linha arredondado a centavos (half-up); total do orçamento = soma dos totais menos descontos autorizados. Não arredondar área visual antes de calcular.
- Cliente possui ID da tabela; tabela e produto devem estar ativos. Não existe preço implícito. Preço ausente impede adicionar item e informa ao colaborador que o dono deve cadastrá-lo.
- Custo selecionado pelo Dono ou fonte padrão configurada. Vincule várias fontes por produto e no máximo uma padrão. Produto feito na casa possui fonte interna. Custo em branco = desconhecido, nunca zero implícito; bloqueie confirmação se a política exigir custo ou exiba lucro não apurável ao dono.
- Adicionais têm preço e custo por m², ativos e aplicabilidade; armazenar por item. Para itens não vendidos em área, adicionais por m² só podem ser usados com área explícita e política definida. Não cobrar aplicação duas vezes quando incluída na tabela; configurar inclusões de serviços por tabela/produto e impedir duplicidade.
- Custo direto item = base comercial × custo da fonte + custos adicionais. Lucro bruto = venda líquida − custo direto. Margem bruta = lucro bruto / venda líquida × 100; preço zero torna margem indefinida. Vermelho abaixo de 30%, inclusive negativo. 30% exato não é alerta. Margem ≠ markup. Desconto rateado entre itens com ajuste de arredondamento.
- Proposta salva conserva nome/tabela/descrição/unidade, medidas, fornecedor (privado), preços/custos e adicionais como snapshots. Reprecificar rascunho requer ação explícita e confirmação. Nunca alterar documento aprovado retroativamente.
- Exemplo: adesivo Inovar R$30/m², Expresso R$55/m². Tabelas R$55 / 80 / 100 / 110. Revenda com Inovar = R$25 lucro/m², 45,45%; Expresso = R$0 e 0%. 2,5 × 1,8 × 2 = 9 m²; preço 80 e laminação 15 = R$855; custo 30 e laminação 7 = R$333; lucro bruto R$522, 61,05%. Adicionais são exemplos, não tabela oficial.

## Ciclo de vendas
1. Orçamento rascunho → enviado → aprovado / recusado / expirado / cancelado. A aprovação valida condições, versão, itens e cria pedido/venda única. Repetição retorna a venda existente. Não contar orçamento como faturamento.
2. Pedido confirmado = evento comercial. Gerar parcelas com vencimento e valores que somem ao total. Pagamento pode ser parcial; confirmar entrada apenas quando recebido. Não marcar como pago por enviar PDF ou WhatsApp.
3. Serviços contratados que exigem produção geram cards a partir de itens. Estágios independentes da situação financeira. Saída de fornecedor não é automaticamente despesa adicional; vincular a custo da venda quando já previsto.
4. Finalização de PDV sem cliente usa rótulo Consumidor final (cliente_id nulo); registra venda, itens, pagamento confirmado e sessão de caixa na mesma transação; não gera orçamento. Não criar duas vendas para a mesma operação.
5. Cancelamentos/estornos são operações auditadas e compensatórias. Conservar histórico e motivo. Não apagar venda com pagamento; definir estorno proporcional e devolução efetiva. Relatórios descontam estornos no período apropriado.

## Financeiro: visão econômica e caixa
- Faturamento = vendas confirmadas no período de competência, líquido dos cancelamentos/estornos aplicáveis. Não somar recebimentos como faturamento adicional.
- Recebido = pagamentos confirmados no período de liquidação, menos devoluções. Pix/dinheiro só quando confirmados; cartão: registrar venda e recebível, liquidar quando crédito efetivo, taxas como despesa ou ajuste explícito (não antecipar como saldo bancário). Para o PDV, autorização de cartão não significa recebimento bancário.
- A receber = saldo de parcelas vigentes menos pagamentos/estornos vinculados. Atrasado: saldo positivo com vencimento anterior à data de referência local. Atrasado é subconjunto de A receber. Permitir visão de carteira aberta independente do filtro de competência.
- Custos econômicos: snapshot de custo direto ligado a cada item confirmado; gastos adicionais e operacionais reconhecidos na competência. Quando uma despesa for pagamento de custo já reconhecido no item, registrar como liquidação de custo incluído, não como nova despesa econômica. Se custo real divergir do estimado, usar ajuste explícito auditado; não somar ambos integralmente. Para ranking por produto, atribuir ajuste direto ao item quando houver vínculo.
- Lucro estimado = vendas líquidas − custos diretos dos itens − despesas adicionais/operacionais reconhecidas +/− ajustes/estornos econômicos. Margem = lucro estimado / receita líquida × 100; sem receita, indefinida. Não chamar lucro líquido contábil se impostos e outras despesas não foram incluídos.
- Toda despesa deve ter nome livre, categoria, valor, data de competência, vencimento, situação e forma de pagamento prevista. Pagamentos separados com data efetiva e valor; parcial/pago derivados do saldo. Nome e observações aparecem em listagem. Permitir categoria livre; registrar gasto desconhecido sem editar código. Ex.: manutenção, aluguel, energia, ferramenta, combustível.
- Fluxo de caixa = recebimentos liquidados − pagamentos de despesas − reembolsos, por data de caixa. Saldo final = saldo inicial + entradas externas − saídas externas (considerando conta). Abertura de caixa, suprimento, sangria e transferências internas não são receita/despesa por si só. Não somar caixa físico e transferências como nova receita. Para contas bancárias, usar conciliação e não inventar saldo inicial.
- Ranking = lucro bruto acumulado por produto no período, com custos conhecidos e desconto proporcional; marcar incompleto se custos desconhecidos. Não incluir vendas sem custo como lucro integral.

## Caixa de balcão
- Sessão única aberta por caixa físico (proposta inicial: um caixa; permitir identificação dos operadores por evento). Abertura registra fundo de troco, data e operador; exige valor >=0. Não é venda.
- Venda exige sessão aberta, total positivo e pagamento válido. Dinheiro recebido >= parcela em dinheiro; troco = recebido − valor efetivamente pago. Pix/cartão registrados pelo operador e conciliados conforme forma.
- Desconto <= subtotal e >=0, com motivo; regra de limite a confirmar. No MVP usar um meio por venda; SQL suporta vários pagamentos para futura divisão. Descontos altos e venda gratuita requerem autorização definida, não aceitar total zero automaticamente.
- Sangria/suprimento exige valor positivo, motivo, operador e sessão; retirada não pode superar saldo esperado. Registrar transferência, não receita/despesa. Se pagar fornecedor com dinheiro do caixa, registrar pagamento de despesa vinculado; não lançar também sangria como nova saída financeira.
- Esperado em espécie = fundo inicial + recebimentos em dinheiro − devoluções em dinheiro + suprimentos − sangrias − pagamentos de despesas em espécie associados à sessão. Pix/cartão não entram no esperado físico.
- Fechamento com dinheiro contado, esperado, diferença, registro de operador/data e justificativa se diferença não zero. Fechamento impede novas operações naquela sessão. Divergência não altera automaticamente lucro. Dono pode revisar.
- Histórico preservado; sem vendas fictícias em produção. Venda conhecida por ID do checkout; retries não criam novo registro. Vincular operador real do token, não dropdown simulador.

## Datas e medidas
Brasil, reais, timezone America/Bahia. Persistir timestamptz para eventos, date para competência/vencimento. Conversão de unidade e formatação pt-BR na UI; valores de m² mantidos em metros. Não usar datas fixas do protótipo para decisão real. 
