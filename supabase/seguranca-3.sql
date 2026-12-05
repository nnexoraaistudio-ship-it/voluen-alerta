-- =====================================================================
-- Voluen Alerta · reforço de segurança, parte 3 (auditoria de 05/12/2026)
-- Como usar: no Supabase, abra "SQL Editor" → "New query", cole TUDO e clique em "Run".
-- Rode DEPOIS de todos os outros arquivos (schema, seguranca, seguranca-2, notificacoes,
-- testes, duas-fotos). Pode rodar de novo sem problema.
-- ANTES: faça um backup (exportar as tabelas), como nas partes anteriores.
--
-- O que ele faz:
--   1. Limites de tentativas sem brecha de "rajada": requisições simultâneas não furam mais o limite.
--   2. Endereços IPv6 contam pela rede (/64), não pelo endereço inteiro (rotação de IPv6 não burla o limite).
--   3. Senha provisória de verdade: enquanto a pessoa não trocar a senha, o banco não dá acesso ao painel.
--   4. Só administrador reabre um aviso recusado pela moderação (Prefeitura e moderador não conseguem).
--   5. Moderador só marca como teste o que ainda está em moderação ou recusado (admin marca qualquer um).
--   6. Troca de senha pelo administrador encerra as sessões abertas da pessoa.
--   7. Dois administradores não conseguem se rebaixar ao mesmo tempo e deixar o sistema sem administrador.
--   8. A mesma foto não pode ser usada em duas ocorrências.
--   9. Rua e bairro só aceitam letras, números e pontuação comum (sem telefones, e-mails nem endereços
--      de sites): esses campos vão no e-mail de aviso e eram usados para golpe.
--  10. Permissões da equipe reduzidas ao necessário nas tabelas perfis, historico e ocorrencias.
-- =====================================================================

-- ---------- 1 e 2. Limites sem brecha de rajada; IPv6 pela rede ----------
create or replace function public.chave_conexao() returns text
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  h json := coalesce(nullif(current_setting('request.headers', true), '')::json, '{}'::json);
  v text;
begin
  v := coalesce(nullif(trim(h ->> 'cf-connecting-ip'), ''),
                nullif(trim(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)), ''));
  if v is null then return null; end if;
  -- IPv6: quem tem uma rede inteira (/64) troca de endereço à vontade; contamos pela rede.
  if position(':' in v) > 0 then
    begin
      v := host(network(set_masklen(v::inet, 64)));
    exception when others then null;
    end;
  end if;
  return encode(extensions.hmac(v, (select valor from public.config_privada where chave = 'sal_conexao'), 'sha256'), 'hex');
end $$;
revoke all on function public.chave_conexao() from public, anon, authenticated;

create or replace function public.limitar(p_tipo text, p_max int, p_janela interval, p_msg text) returns void
language plpgsql security definer set search_path = public as $$
declare
  k text := public.chave_conexao();
begin
  if k is null then return; end if;
  k := p_tipo || ':' || k;
  -- Uma chamada por vez para a mesma chave: sem isso, requisições simultâneas passam todas juntas.
  perform pg_advisory_xact_lock(hashtext(k));
  if (select count(*) from public.limites where chave = k and criado > now() - p_janela) >= p_max then
    raise exception '%', p_msg;
  end if;
  insert into public.limites (chave) values (k);
end $$;
revoke all on function public.limitar(text, int, interval, text) from public, anon, authenticated;

-- ---------- 3. Senha provisória: sem trocar a senha, sem acesso ----------
-- Enquanto trocar_senha for verdadeiro, meu_papel() devolve vazio e o banco recusa todas as ações
-- da equipe (a tela de troca de senha continua funcionando: ela não usa o papel).
create or replace function public.meu_papel() returns text
language sql stable security definer set search_path = public as $$
  select case when coalesce(trocar_senha, false) then null else papel end
  from public.perfis where id = auth.uid()
$$;

-- ---------- 4. mudar_status: aviso recusado só é reaberto por administrador ----------
create or replace function public.mudar_status(p_id uuid, p_status text, p_mensagem text, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_papel text := public.meu_papel();
  v_atual text;
  v_teste boolean;
begin
  -- "for update": duas pessoas mudando a mesma ocorrência ao mesmo tempo esperam uma pela outra.
  select status, teste into v_atual, v_teste from public.ocorrencias where id = p_id for update;
  if v_atual is null or v_teste then raise exception 'Ocorrência não encontrada.'; end if;

  if v_atual = 'moderacao' then
    if coalesce(v_papel, '') not in ('moderador', 'admin') then raise exception 'Sem permissão para moderar.'; end if;
    if p_status not in ('recebida', 'recusada') then raise exception 'Na moderação só é possível aprovar ou recusar.'; end if;
  else
    if coalesce(v_papel, '') not in ('prefeitura', 'admin') then raise exception 'Sem permissão para mudar a situação.'; end if;
    if p_status not in ('recebida', 'em_analise', 'encaminhada', 'resolvida') then raise exception 'Situação inválida.'; end if;
    if v_atual = 'recusada' and v_papel is distinct from 'admin' then
      raise exception 'Só um administrador reabre um aviso recusado pela moderação.';
    end if;
  end if;

  update public.ocorrencias set
    status = p_status,
    motivo_recusa = case when p_status = 'recusada' then p_motivo else motivo_recusa end,
    resolvida_em = case when p_status = 'resolvida' then now() else resolvida_em end
  where id = p_id;

  insert into public.historico (ocorrencia_id, status, mensagem, autor)
  values (p_id, p_status, coalesce(nullif(trim(p_mensagem), ''), case when p_status = 'recusada' then p_motivo end), auth.uid());

  -- Política de privacidade: contato é apagado quando a ocorrência é encerrada.
  if p_status in ('resolvida', 'recusada') then
    update public.ocorrencias set contato_nome = null, contato_telefone = null, contato_email = null where id = p_id;
  end if;
end $$;

-- ---------- 5. marcar_teste: moderador só mexe no que ainda não foi publicado ----------
create or replace function public.marcar_teste(p_ids uuid[], p_teste boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  if coalesce(public.meu_papel(), '') not in ('admin', 'moderador') then
    raise exception 'Somente administradores e moderação marcam ocorrências de teste.';
  end if;
  for r in select id, protocolo from public.ocorrencias
           where id = any(p_ids) and teste is distinct from p_teste
             and (public.meu_papel() = 'admin' or status in ('moderacao', 'recusada')) loop
    update public.ocorrencias
       set teste = p_teste,
           teste_por = case when p_teste then auth.uid() end,
           teste_em  = case when p_teste then now() end
     where id = r.id;
    perform public.auditar(case when p_teste then 'marcar_teste' else 'desmarcar_teste' end, r.protocolo);
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------- 6. redefinir_senha: encerra as sessões abertas da pessoa ----------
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
  -- Quem já estava logado (ou tinha a senha antiga roubada) é desconectado.
  delete from auth.sessions where user_id = p_uid;
end $$;

-- ---------- 7. Último administrador: sem corrida entre dois rebaixamentos ----------
create or replace function public.auditar_perfis() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.papel is distinct from old.papel then
    perform pg_advisory_xact_lock(7001); -- uma mudança de papel por vez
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

-- ---------- 8. A mesma foto não vale para duas ocorrências ----------
do $$
begin
  create unique index if not exists ocorrencias_foto1_unica on public.ocorrencias (foto_path) where foto_path is not null;
  create unique index if not exists ocorrencias_foto2_unica on public.ocorrencias (foto_path_2) where foto_path_2 is not null;
exception when others then
  raise warning 'Não foi possível criar o índice de foto única (já existem fotos repetidas?): %', sqlerrm;
end $$;

-- ---------- 9. Rua e bairro: só texto de endereço (nada de telefone, e-mail ou site) ----------
create or replace function public.validar_local() returns trigger
language plpgsql set search_path = public as $$
declare t text := concat_ws(' ', new.bairro, new.rua);
begin
  if t !~ '^[A-Za-zÀ-ÿ0-9 .,''ºª/()-]+$'
     or length(regexp_replace(t, '\D', '', 'g')) > 8
     or t ~* '[a-z0-9]\.[a-z]{2,3}(\M|/)' then
    raise exception 'Escreva só o nome da rua e do bairro, sem links, telefones ou símbolos.';
  end if;
  return new;
end $$;
revoke all on function public.validar_local() from public, anon, authenticated;
drop trigger if exists validar_local on public.ocorrencias;
create trigger validar_local before insert on public.ocorrencias
  for each row execute function public.validar_local();

-- ---------- 10. Permissões mínimas para a equipe ----------
revoke insert, update, delete, truncate on public.perfis from authenticated;
grant update (papel) on public.perfis to authenticated;
revoke insert, update, delete, truncate on public.historico from authenticated;
revoke insert, truncate on public.ocorrencias from authenticated;

-- =====================================================================
-- Para conferir depois de rodar (somente leitura):
--   select proname, pronargs from pg_proc where pronamespace = 'public'::regnamespace
--     and proname in ('registrar_ocorrencia', 'remover_foto', 'consultar_protocolo');
--   (esperado: 1 linha de cada; duas linhas = função duplicada de um arquivo antigo rodado fora de ordem)
-- =====================================================================
