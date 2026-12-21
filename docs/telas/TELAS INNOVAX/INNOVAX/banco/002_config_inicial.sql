-- Configuração padrão aprovada. Não criar colaboradores ou senhas aqui.
BEGIN;
SET LOCAL search_path TO innovax, public, pg_catalog;
INSERT INTO tabelas_preco(codigo,nome,descricao) VALUES
 ('revenda','Revenda','Condições para revendedores'),
 ('final_sem_aplicacao','Cliente final sem aplicação','Serviços sem instalação'),
 ('final_com_aplicacao','Cliente final com aplicação','Serviços com aplicação'),
 ('final_urgencia','Cliente final com urgência','Atendimento prioritário')
ON CONFLICT(codigo) DO NOTHING;
INSERT INTO configuracao_empresa(id,nome_fantasia,tabela_balcao_id)
SELECT 1,'INNOVAX',id FROM tabelas_preco WHERE codigo='final_sem_aplicacao'
ON CONFLICT(id) DO NOTHING;
INSERT INTO caixas(nome) VALUES('Balcão principal') ON CONFLICT(nome) DO NOTHING;
INSERT INTO despesa_categorias(nome) VALUES ('Materiais'),('Terceirização'),('Manutenção'),('Frete'),('Operacional'),('Outros')
ON CONFLICT(nome) DO NOTHING;
-- Adicionais são conhecidos, mas valores não foram confirmados.
INSERT INTO adicionais(nome,preco_m2,custo_m2,ativo) VALUES
 ('Laminação',NULL,NULL,false),('Refile',NULL,NULL,false),('Bainha',NULL,NULL,false),('Ilhós',NULL,NULL,false),('Aplicação',NULL,NULL,false)
ON CONFLICT(nome) DO NOTHING;
COMMIT;
