-- =====================================================================
-- Voluen Alerta — até 2 fotos por ocorrência
-- Pode rodar ANTES de publicar o PR: o site atual continua funcionando.
-- Pode rodar mais de uma vez sem problema.
-- =====================================================================

-- 1. Segunda foto (a primeira continua em foto_path)
alter table public.ocorrencias add column if not exists foto_path_2 text;

-- A equipe do painel pode ler a segunda foto (como já lê a primeira)
grant select (foto_path_2) on public.ocorrencias to authenticated;

-- 2. Lista pública (mapa): inclui a segunda foto (coluna nova no fim da lista)
create or replace view public.ocorrencias_publicas as
  select id, protocolo, categoria, bairro, rua, referencia, lat, lng, descricao, foto_path, status, created_at, resolvida_em, foto_path_2
  from public.ocorrencias
  where status in ('recebida', 'em_analise', 'encaminhada', 'resolvida') and not teste;
grant select on public.ocorrencias_publicas to anon, authenticated;

-- 3. Registro: aceita a segunda foto (p_foto_path_2 é opcional)
drop function if exists public.registrar_ocorrencia(text, text, text, text, double precision, double precision, text, text, text, text, text);
create or replace function public.registrar_ocorrencia(
  p_categoria text, p_bairro text, p_rua text, p_referencia text,
  p_lat double precision, p_lng double precision, p_descricao text, p_foto_path text,
  p_contato_nome text, p_contato_telefone text, p_contato_email text,
  p_foto_path_2 text default null
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_protocolo text;
  v_id uuid;
  v_email text := nullif(lower(trim(p_contato_email)), '');
  v_foto text;
begin
  -- Anti-abuso: no máximo 5 registros a cada 10 minutos por conexão e 120 por hora no total.
  delete from public.limites where criado < now() - interval '1 day';
  perform public.limitar('registro', 5, interval '10 minutes', 'Muitos registros seguidos. Aguarde alguns minutos e tente de novo.');
  if (select count(*) from public.ocorrencias where created_at > now() - interval '1 hour') >= 120 then
    raise exception 'O sistema recebeu muitos registros agora. Tente de novo em alguns minutos.';
  end if;

  -- A segunda foto só vale com a primeira; as duas precisam ser diferentes.
  if p_foto_path_2 is not null and (p_foto_path is null or p_foto_path_2 = p_foto_path) then
    raise exception 'Foto inválida. Envie a foto de novo.';
  end if;

  -- Cada foto precisa ser uma que acabou de ser enviada para a pasta de fotos e ainda não usada.
  foreach v_foto in array array[p_foto_path, p_foto_path_2] loop
    if v_foto is not null and (v_foto !~ '^[0-9a-f-]{36}\.jpg$'
       or not exists (select 1 from storage.objects where bucket_id = 'fotos' and name = v_foto)
       or exists (select 1 from public.ocorrencias where foto_path = v_foto or foto_path_2 = v_foto)) then
      raise exception 'Foto inválida. Envie a foto de novo.';
    end if;
  end loop;

  -- Rua e bairro vão no e-mail de aviso: não aceitamos links nesses campos (evita spam e golpes).
  if concat_ws(' ', p_bairro, p_rua) ~* '(https?:|www\.|://|@|[a-z0-9-]\.(com|net|org|br|info|xyz|io|me|ly|top|site|online|link|app)(\M|/))' then
    raise exception 'Escreva só o nome da rua e do bairro, sem links.';
  end if;

  if v_email is not null then
    if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'E-mail inválido.'; end if;
    -- Ninguém consegue usar o site para encher a caixa de e-mail de outra pessoa.
    if (select count(*) from public.ocorrencias where contato_email = v_email and created_at > now() - interval '1 day') >= 3 then
      raise exception 'Este e-mail já foi usado em 3 registros hoje. Registre sem e-mail ou tente amanhã.';
    end if;
  end if;

  -- Protocolo com final aleatório de 8 caracteres: impossível de adivinhar.
  v_protocolo := 'VA-' || to_char(now() at time zone 'America/Araguaina', 'YYYY') || '-'
                 || lpad(nextval('public.protocolo_seq')::text, 5, '0') || '-'
                 || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  insert into public.ocorrencias (protocolo, categoria, bairro, rua, referencia, lat, lng, descricao,
    foto_path, foto_path_2, contato_nome, contato_telefone, contato_email, consentimento_em, cidadao_id)
  values (v_protocolo, p_categoria, trim(p_bairro), trim(p_rua), nullif(trim(p_referencia), ''), p_lat, p_lng,
    trim(p_descricao), p_foto_path, p_foto_path_2, nullif(trim(p_contato_nome), ''), nullif(trim(p_contato_telefone), ''),
    v_email, now(), case when public.meu_papel() is null then auth.uid() end)
  returning id into v_id;
  insert into public.historico (ocorrencia_id, status) values (v_id, 'moderacao');
  return v_protocolo;
end $$;
revoke all on function public.registrar_ocorrencia(text, text, text, text, double precision, double precision, text, text, text, text, text, text) from public;
grant execute on function public.registrar_ocorrencia(text, text, text, text, double precision, double precision, text, text, text, text, text, text) to anon, authenticated;

-- 4. Consulta por protocolo: devolve também a segunda foto
create or replace function public.consultar_protocolo(p_protocolo text) returns json
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.limitar('consulta', 60, interval '10 minutes', 'Muitas consultas seguidas. Aguarde alguns minutos e tente de novo.');
  return (
    select json_build_object(
      'id', o.id, 'protocolo', o.protocolo, 'categoria', o.categoria, 'bairro', o.bairro, 'rua', o.rua,
      'referencia', o.referencia, 'lat', o.lat, 'lng', o.lng, 'descricao', o.descricao,
      'foto_path', case when o.status in ('moderacao', 'recusada') then null else o.foto_path end,
      'foto_path_2', case when o.status in ('moderacao', 'recusada') then null else o.foto_path_2 end,
      'status', o.status, 'motivo_recusa', o.motivo_recusa, 'created_at', o.created_at,
      'historico', coalesce((
        select json_agg(json_build_object('status', h.status, 'mensagem', h.mensagem, 'created_at', h.created_at) order by h.created_at)
        from public.historico h where h.ocorrencia_id = o.id), '[]'::json))
    from public.ocorrencias o
    where o.protocolo = upper(trim(p_protocolo)) and not o.teste);
end $$;
grant execute on function public.consultar_protocolo(text) to anon, authenticated;

-- 5. Remover foto: p_qual = 0 (todas, padrão), 1 ou 2
drop function if exists public.remover_foto(uuid);
create or replace function public.remover_foto(p_id uuid, p_qual integer default 0) returns void
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.meu_papel(), '') not in ('admin', 'moderador') then raise exception 'Sem permissão.'; end if;
  perform public.auditar('remover_foto', p_id::text);
  if p_qual in (0, 1) then update public.ocorrencias set foto_path = null where id = p_id; end if;
  if p_qual in (0, 2) then update public.ocorrencias set foto_path_2 = null where id = p_id; end if;
end $$;
revoke all on function public.remover_foto(uuid, integer) from public, anon;
grant execute on function public.remover_foto(uuid, integer) to authenticated;

-- 6. Excluir testes de vez: devolve as duas fotos para o painel limpar
create or replace function public.excluir_testes(p_ids uuid[]) returns json
language plpgsql security definer set search_path = public as $$
declare fotos text[];
begin
  if public.meu_papel() is distinct from 'admin' then
    raise exception 'Somente administradores excluem de vez.';
  end if;
  select coalesce(array_agg(f) filter (where f is not null), '{}') into fotos
    from public.ocorrencias o, unnest(array[o.foto_path, o.foto_path_2]) as f
    where o.id = any(p_ids) and o.teste;
  delete from public.ocorrencias where id = any(p_ids) and teste;
  return json_build_object('fotos', to_json(fotos));
end $$;
revoke all on function public.excluir_testes(uuid[]) from public, anon;
grant execute on function public.excluir_testes(uuid[]) to authenticated;

-- 7. Limite de envio de fotos: com 2 fotos por registro, sobe de 6 para 10 a cada 10 minutos por conexão
create or replace function public.pode_enviar_foto() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  perform public.limitar('foto', 10, interval '10 minutes', 'Muitas fotos seguidas. Aguarde alguns minutos.');
  return public.fotos_recentes() < 60;
end $$;

-- Para conferir (somente leitura): deve listar foto_path_2
--   select column_name from information_schema.columns where table_name = 'ocorrencias' and column_name like 'foto%';
