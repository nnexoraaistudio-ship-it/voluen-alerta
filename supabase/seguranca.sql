-- =====================================================================
-- Voluen Alerta · reforço de segurança e privacidade (auditoria de novembro/2026)
-- Como usar: no Supabase, abra "SQL Editor" → "New query", cole este arquivo
-- inteiro e clique em "Run".
-- ATENÇÃO: só rode este arquivo UMA vez, em banco novo, na ordem do supabase/LEIA-ME.md. Rodar depois de
-- testes.sql/duas-fotos.sql desfaz proteções delas (e cria função duplicada).
-- (Estas mesmas mudanças já estão no schema.sql, para instalações novas.)
--
-- O que ele faz:
--   1. Limite de tentativas mais difícil de burlar: usa o endereço que o Cloudflare
--      do Supabase confirma (cf-connecting-ip) e guarda só um código com segredo.
--   2. Consulta de protocolo com limite de tentativas (ninguém consegue "chutar"
--      milhares de protocolos para ler avisos de outras pessoas).
--   3. Protocolos novos com final aleatório de 8 caracteres (antes eram 4).
--   4. Contra uso do site para mandar spam: no máximo 3 registros por dia com o
--      mesmo e-mail, e nada de links nos campos de rua e bairro (que vão no e-mail).
--   5. Foto de aviso em moderação ou recusado não aparece na consulta de protocolo.
--   6. Limite de envio de fotos (a pasta de fotos não pode ser lotada por robôs).
--   7. O morador que entrou com Google/Apple pode apagar a própria conta sozinho (LGPD).
-- =====================================================================

-- ---------- 1. Código da conexão com segredo ----------
create table if not exists public.config_privada (chave text primary key, valor text not null);
alter table public.config_privada enable row level security;
revoke all on public.config_privada from public, anon, authenticated;
insert into public.config_privada (chave, valor)
values ('sal_conexao', encode(extensions.gen_random_bytes(32), 'hex'))
on conflict (chave) do nothing;

create index if not exists limites_criado_idx on public.limites (criado);
-- Os códigos antigos (md5 sem segredo) são descartados.
delete from public.limites where length(chave) = 32;

create or replace function public.chave_conexao() returns text
language plpgsql stable security definer set search_path = public, extensions as $$
declare
  h json := coalesce(nullif(current_setting('request.headers', true), '')::json, '{}'::json);
  v text;
begin
  -- cf-connecting-ip é escrito pelo Cloudflare do Supabase e não pode ser forjado por quem acessa.
  -- x-forwarded-for fica só como reserva (a primeira parte dele pode ser inventada pelo visitante).
  v := coalesce(nullif(trim(h ->> 'cf-connecting-ip'), ''),
                nullif(trim(split_part(coalesce(h ->> 'x-forwarded-for', ''), ',', 1)), ''));
  if v is null then return null; end if;
  return encode(extensions.hmac(v, (select valor from public.config_privada where chave = 'sal_conexao'), 'sha256'), 'hex');
end $$;

-- Conta uma tentativa e recusa quando passar do limite.
create or replace function public.limitar(p_tipo text, p_max int, p_janela interval, p_msg text) returns void
language plpgsql security definer set search_path = public as $$
declare
  k text := public.chave_conexao();
begin
  if k is null then return; end if;
  k := p_tipo || ':' || k;
  if (select count(*) from public.limites where chave = k and criado > now() - p_janela) >= p_max then
    raise exception '%', p_msg;
  end if;
  insert into public.limites (chave) values (k);
end $$;

revoke all on function public.chave_conexao() from public, anon, authenticated;
revoke all on function public.limitar(text, int, interval, text) from public, anon, authenticated;

-- ---------- 2, 3 e 4. Registro ----------
create or replace function public.registrar_ocorrencia(
  p_categoria text, p_bairro text, p_rua text, p_referencia text,
  p_lat double precision, p_lng double precision, p_descricao text, p_foto_path text,
  p_contato_nome text, p_contato_telefone text, p_contato_email text
) returns text
language plpgsql security definer set search_path = public as $$
declare
  v_protocolo text;
  v_id uuid;
  v_email text := nullif(lower(trim(p_contato_email)), '');
begin
  -- Anti-abuso: no máximo 5 registros a cada 10 minutos por conexão e 120 por hora no total.
  delete from public.limites where criado < now() - interval '1 day';
  perform public.limitar('registro', 5, interval '10 minutes', 'Muitos registros seguidos. Aguarde alguns minutos e tente de novo.');
  if (select count(*) from public.ocorrencias where created_at > now() - interval '1 hour') >= 120 then
    raise exception 'O sistema recebeu muitos registros agora. Tente de novo em alguns minutos.';
  end if;

  -- A foto precisa ser uma que acabou de ser enviada para a pasta de fotos.
  if p_foto_path is not null and (p_foto_path !~ '^[0-9a-f-]{36}\.jpg$'
     or not exists (select 1 from storage.objects where bucket_id = 'fotos' and name = p_foto_path)
     or exists (select 1 from public.ocorrencias where foto_path = p_foto_path)) then
    raise exception 'Foto inválida. Envie a foto de novo.';
  end if;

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
    foto_path, contato_nome, contato_telefone, contato_email, consentimento_em, cidadao_id)
  values (v_protocolo, p_categoria, trim(p_bairro), trim(p_rua), nullif(trim(p_referencia), ''), p_lat, p_lng,
    trim(p_descricao), p_foto_path, nullif(trim(p_contato_nome), ''), nullif(trim(p_contato_telefone), ''),
    v_email, now(), case when public.meu_papel() is null then auth.uid() end)
  returning id into v_id;
  insert into public.historico (ocorrencia_id, status) values (v_id, 'moderacao');
  return v_protocolo;
end $$;

-- ---------- 2 e 5. Consulta de protocolo ----------
create or replace function public.consultar_protocolo(p_protocolo text) returns json
language plpgsql volatile security definer set search_path = public as $$
begin
  perform public.limitar('consulta', 60, interval '10 minutes', 'Muitas consultas seguidas. Aguarde alguns minutos e tente de novo.');
  return (
    select json_build_object(
      'id', o.id, 'protocolo', o.protocolo, 'categoria', o.categoria, 'bairro', o.bairro, 'rua', o.rua,
      'referencia', o.referencia, 'lat', o.lat, 'lng', o.lng, 'descricao', o.descricao,
      'foto_path', case when o.status in ('moderacao', 'recusada') then null else o.foto_path end,
      'status', o.status, 'motivo_recusa', o.motivo_recusa, 'created_at', o.created_at,
      'historico', coalesce((
        select json_agg(json_build_object('status', h.status, 'mensagem', h.mensagem, 'created_at', h.created_at) order by h.created_at)
        from public.historico h where h.ocorrencia_id = o.id), '[]'::json))
    from public.ocorrencias o
    where o.protocolo = upper(trim(p_protocolo)));
end $$;
grant execute on function public.consultar_protocolo(text) to anon, authenticated;

-- ---------- 6. Limite de envio de fotos ----------
-- No máximo 60 fotos novas a cada 10 minutos no total (bem acima do uso normal).
create or replace function public.fotos_recentes() returns bigint
language sql stable security definer set search_path = public as $$
  select count(*) from storage.objects where bucket_id = 'fotos' and created_at > now() - interval '10 minutes'
$$;
revoke all on function public.fotos_recentes() from public;
grant execute on function public.fotos_recentes() to anon, authenticated;

drop policy if exists "qualquer um envia foto" on storage.objects;
create policy "qualquer um envia foto" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'fotos' and name ~ '^[0-9a-f-]{36}\.jpg$' and public.fotos_recentes() < 60);

-- ---------- 7. Morador apaga a própria conta ----------
-- Apaga a conta (nome e e-mail vindos do Google/Apple) e os contatos deixados nas ocorrências.
-- A ocorrência em si continua no mapa, sem nada que identifique a pessoa.
create or replace function public.apagar_minha_conta() returns void
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'Entre na sua conta primeiro.'; end if;
  if public.meu_papel() is not null then raise exception 'Contas da equipe são removidas por um administrador.'; end if;
  update public.ocorrencias set contato_nome = null, contato_telefone = null, contato_email = null, cidadao_id = null
  where cidadao_id = v_uid;
  delete from auth.users where id = v_uid;
end $$;
revoke all on function public.apagar_minha_conta() from public, anon;
grant execute on function public.apagar_minha_conta() to authenticated;
