-- Dá o perfil Dono a um usuário já criado em Authentication > Users.
-- Troque o e-mail e o nome abaixo antes de rodar.
insert into public.usuarios (id, nome, perfil, ativo)
select id, 'Nycolas', 'dono', true
from auth.users
where email = 'COLOQUE_SEU_EMAIL_AQUI'
on conflict (id) do update set perfil = excluded.perfil, nome = excluded.nome, ativo = true;

select u.nome, u.perfil, a.email from public.usuarios u join auth.users a on a.id = u.id;
