-- Configuração aprovada pela INNOVAX. Sem usuários, senhas, preços ou custos.
insert into public.tabelas_preco (nome, descricao, padrao) values
  ('Revenda', 'Condições para revendedores', true),
  ('Cliente final sem aplicação', 'Serviços sem instalação', true),
  ('Cliente final com aplicação', 'Serviços com instalação', true),
  ('Cliente final com urgência', 'Atendimento prioritário', true);

insert into public.configuracoes (id, laser_largura_max_cm, laser_altura_max_cm, margem_minima_pct)
values (1, 60, 40, 30);
