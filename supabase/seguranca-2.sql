-- =====================================================================
-- Voluen Alerta · reforço de segurança, parte 2 (auditoria de 29/11/2026)
-- Como usar: no Supabase, abra "SQL Editor" → "New query", cole este arquivo
-- inteiro e clique em "Run". Pode rodar de novo sem problema.
-- ANTES: rode schema.sql/seguranca.sql se ainda não rodou, e faça um backup (exportar as tabelas).
--
-- O que ele faz:
--   1. Trilha de auditoria: registra quem viu contato, apagou contato/foto, mudou papel,
--      criou membro, redefiniu senha ou apagou ocorrência. Ninguém altera nem apaga o registro.
--   2. Proteções do administrador: não dá para tirar o último admin nem mudar o próprio papel.
--   3. Fotos: limite por conexão (6 a cada 10 min), teto global menor e arquivo de até 1,5 MB.
--   4. Senha provisória com no mínimo 12 caracteres (servidor).
--   5. Funções de apoio fechadas para quem não precisa (cpf_valido).
-- =====================================================================

-- ---------- 1. Auditoria ----------
create table if not exists public.auditoria (
  id bigint generated always as identity primary key,
  quando timestamptz not null default now(),
  autor uuid,
  papel text,
  acao text not null,
  alvo text
);
create index if not exists auditoria_quando_idx on public.auditoria (quando desc);
alter table public.auditoria enable row level security;
revoke all on public.auditoria from public, anon, authenticated;
grant select on public.auditoria to authenticated;
grant usage, select on sequence public.auditoria_id_seq to authenticated;

drop policy if exists "admin lê auditoria" on public.auditoria;
create policy "admin lê auditoria" on public.auditoria for select to authenticated
  using (public.meu_papel() = 'admin');

-- Ninguém (nem admin) altera ou apaga linhas da auditoria.
create or replace function public.auditoria_imutavel() returns trigger
language plpgsql as $$
begin raise exception 'A trilha de auditoria não pode ser alterada.'; end $$;
drop trigger if exists auditoria_sem_alterar on public.auditoria;
create trigger auditoria_sem_alterar before update or delete on public.auditoria
  for each row execute function public.auditoria_imutavel();

create or replace function public.auditar(p_acao text, p_alvo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.auditoria (autor, papel, acao, alvo) values (auth.uid(), public.meu_papel(), p_acao, p_alvo);
end $$;
revoke all on function public.auditar(text, text) from public, anon, authenticated;

-- Funções existentes, agora com registro. (Mesma regra de permissão de antes.)
create or replace function public.ver_contato(p_id uuid) returns json
language plpgsql security definer set search_path = public as $$
begin
  if public.meu_papel() is distinct from 'admin' then raise exception 'Somente administradores veem os dados de contato.'; end if;
  perform public.auditar('ver_contato', p_id::text);
  return (select json_build_object('nome', contato_nome, 'telefone', contato_telefone, 'email', contato_email)
          from public.ocorrencias where id = p_id);
end $$;

create or replace function public.apagar_contato(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.meu_papel(), '') not in ('admin', 'moderador') then raise exception 'Sem permissão.'; end if;
  perform public.auditar('apagar_contato', p_id::text);
  update public.ocorrencias set contato_nome = null, contato_telefone = null, contato_email = null where id = p_id;
end $$;

create or replace function public.remover_foto(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.meu_papel(), '') not in ('admin', 'moderador') then raise exception 'Sem permissão.'; end if;
  perform public.auditar('remover_foto', p_id::text);
  update public.ocorrencias set foto_path = null where id = p_id;
end $$;

-- Mudança de papel e exclusão de ocorrência: registradas por gatilho (valem também pela API direta).
create or replace function public.auditar_perfis() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.papel is distinct from old.papel then
    if auth.uid() is not null and new.id = auth.uid() then
      raise exception 'Você não pode mudar o seu próprio papel.';
    end if;
    if old.papel = 'admin' and new.papel is distinct from 'admin'
       and not exists (select 1 from public.perfis where papel = 'admin' and id <> old.id) then
      raise exception 'Precisa existir pelo menos um administrador.';
    end if;
    insert into public.auditoria (autor, papel, acao, alvo)
    values (auth.uid(), public.meu_papel(), 'mudar_papel', new.id::text || ': ' || coalesce(old.papel, 'nenhum') || ' -> ' || coalesce(new.papel, 'nenhum'));
  end if;
  return new;
end $$;
drop trigger if exists auditar_perfis on public.perfis;
create trigger auditar_perfis before update on public.perfis
  for each row execute function public.auditar_perfis();

create or replace function public.auditar_exclusao() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.auditoria (autor, papel, acao, alvo) values (auth.uid(), public.meu_papel(), 'apagar_ocorrencia', old.protocolo);
  return old;
end $$;
drop trigger if exists auditar_exclusao on public.ocorrencias;
create trigger auditar_exclusao before delete on public.ocorrencias
  for each row execute function public.auditar_exclusao();

-- ---------- 4. Cadastro de membro e senha: mínimo de 12 no servidor + registro ----------
create or replace function public.redefinir_senha(p_uid uuid, p_senha text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if public.meu_papel() is distinct from 'admin' then raise exception 'Somente administradores trocam senhas.'; end if;
  if length(coalesce(p_senha, '')) < 12 then raise exception 'A senha precisa ter pelo menos 12 caracteres.'; end if;
  if not exists (select 1 from public.perfis where id = p_uid and cpf is not null) then
    raise exception 'Só dá para trocar a senha de quem entra com CPF.';
  end if;
  perform public.auditar('redefinir_senha', p_uid::text);
  update auth.users set encrypted_password = extensions.crypt(p_senha, extensions.gen_salt('bf')), updated_at = now() where id = p_uid;
  update public.perfis set trocar_senha = true where id = p_uid;
end $$;

-- criar_membro: mesma função de login-cpf.sql, com senha mínima de 12 e registro de auditoria.
create or replace function public.criar_membro(p_nome text, p_cpf text, p_papel text, p_senha text) returns uuid
language plpgsql security definer set search_path = public, extensions as $$
declare
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_email text;
  v_id uuid := gen_random_uuid();
begin
  if public.meu_papel() is distinct from 'admin' then raise exception 'Somente administradores cadastram pessoas.'; end if;
  if not public.cpf_valido(v_cpf) then raise exception 'CPF inválido.'; end if;
  if coalesce(p_papel, '') not in ('moderador', 'prefeitura', 'admin') then raise exception 'Função inválida.'; end if;
  if length(coalesce(p_senha, '')) < 12 then raise exception 'A senha precisa ter pelo menos 12 caracteres.'; end if;
  if length(trim(coalesce(p_nome, ''))) < 2 then raise exception 'Informe o nome.'; end if;
  v_email := v_cpf || '@cpf.voluen.com.br';
  if exists (select 1 from auth.users where email = v_email) or exists (select 1 from public.perfis where cpf = v_cpf) then
    raise exception 'Esse CPF já está cadastrado.';
  end if;

  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
    confirmation_token, recovery_token, email_change_token_new, email_change)
  values ('00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
    extensions.crypt(p_senha, extensions.gen_salt('bf')), now(),
    '{"provider":"email","providers":["email"]}'::jsonb, jsonb_build_object('nome', trim(p_nome)), now(), now(),
    '', '', '', '');
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (v_id::text, v_id, jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
    'email', now(), now(), now());

  -- O perfil é criado pelo gatilho ao_criar_usuario; aqui completamos CPF, função e a troca de senha.
  insert into public.perfis (id, email, nome) values (v_id, v_email, trim(p_nome)) on conflict (id) do nothing;
  update public.perfis set nome = trim(p_nome), cpf = v_cpf, papel = p_papel, trocar_senha = true where id = v_id;
  perform public.auditar('criar_membro', v_id::text || ' (' || p_papel || ')');
  return v_id;
end $$;


-- ---------- 3. Fotos: limite por conexão, teto global menor, arquivo menor ----------
create or replace function public.pode_enviar_foto() returns boolean
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.limitar('foto', 6, interval '10 minutes', 'Muitas fotos seguidas. Aguarde alguns minutos.');
  return public.fotos_recentes() < 40;
end $$;
revoke all on function public.pode_enviar_foto() from public;
grant execute on function public.pode_enviar_foto() to anon, authenticated;

drop policy if exists "qualquer um envia foto" on storage.objects;
create policy "qualquer um envia foto" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'fotos' and name ~ '^[0-9a-f-]{36}\.jpg$' and public.pode_enviar_foto());

update storage.buckets set file_size_limit = 1572864 where id = 'fotos';

-- ---------- 5. Funções de apoio fechadas ----------
revoke all on function public.cpf_valido(text) from public, anon, authenticated;

-- =====================================================================
-- Para conferir depois de rodar (somente leitura):
--   select * from public.auditoria order by quando desc limit 20;   (como admin)
-- =====================================================================
