-- APENAS DEV: catálogo fictício. Rodar em banco de desenvolvimento limpo.
-- Não executar em produção. Não contém dados pessoais reais ou usuários.
BEGIN;
SET LOCAL search_path TO innovax, public, pg_catalog;
INSERT INTO fornecedores(id,nome,fornece,categoria) VALUES
 ('10000000-0000-4000-8000-000000000001','Gráfica Inovar','Adesivos e impressões','Impressão terceirizada'),
 ('10000000-0000-4000-8000-000000000002','Expresso','Adesivos','Impressão terceirizada');
INSERT INTO produtos(id,nome,unidade,tipo,venda_rapida,exige_producao) VALUES
 ('20000000-0000-4000-8000-000000000001','Adesivo','m2','terceirizado',false,true),
 ('20000000-0000-4000-8000-000000000002','Xerox P&B A4','unidade','feito_na_casa',true,false),
 ('20000000-0000-4000-8000-000000000003','Impressão colorida A4','unidade','feito_na_casa',true,false);
INSERT INTO produto_fontes_custo(produto_id,fornecedor_id,custo,padrao) VALUES
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000001',30,true),
 ('20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002',55,false),
 ('20000000-0000-4000-8000-000000000002',NULL,0.15,true),
 ('20000000-0000-4000-8000-000000000003',NULL,0.80,true);
INSERT INTO produto_precos(produto_id,tabela_id,preco)
SELECT '20000000-0000-4000-8000-000000000001'::uuid,id,
 CASE codigo WHEN 'revenda' THEN 55 WHEN 'final_sem_aplicacao' THEN 80 WHEN 'final_com_aplicacao' THEN 100 WHEN 'final_urgencia' THEN 110 END
FROM tabelas_preco WHERE codigo IN ('revenda','final_sem_aplicacao','final_com_aplicacao','final_urgencia');
INSERT INTO produto_precos(produto_id,tabela_id,preco)
SELECT '20000000-0000-4000-8000-000000000002'::uuid,id,0.50 FROM tabelas_preco
WHERE codigo IN ('revenda','final_sem_aplicacao','final_com_aplicacao','final_urgencia');
INSERT INTO produto_precos(produto_id,tabela_id,preco)
SELECT '20000000-0000-4000-8000-000000000003'::uuid,id,2.50 FROM tabelas_preco
WHERE codigo IN ('revenda','final_sem_aplicacao','final_com_aplicacao','final_urgencia');
INSERT INTO clientes(nome,tabela_preco_id,origem)
SELECT 'Cliente demonstração — '||nome,id,'Presencial' FROM tabelas_preco
WHERE codigo IN ('revenda','final_sem_aplicacao','final_com_aplicacao','final_urgencia');
UPDATE adicionais SET preco_m2=15,custo_m2=7,ativo=true WHERE nome='Laminação';
UPDATE adicionais SET preco_m2=5,custo_m2=2,ativo=true WHERE nome='Refile';
UPDATE adicionais SET preco_m2=8,custo_m2=3,ativo=true WHERE nome='Bainha';
UPDATE adicionais SET preco_m2=6,custo_m2=2,ativo=true WHERE nome='Ilhós';
UPDATE adicionais SET preco_m2=20,custo_m2=10,ativo=true WHERE nome='Aplicação';
COMMIT;
