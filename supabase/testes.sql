-- =====================================================================
-- Voluen Alerta · controle de ocorrências de teste
-- Como usar: no Supabase, abra "SQL Editor" → "New query", cole TUDO e clique em "Run".
-- Pode rodar de novo sem problema. Este arquivo NÃO marca nem apaga nenhuma ocorrência:
-- ele só cria os controles. Quem marca é o painel (administrador e moderação).
--
-- O que muda:
--  * ocorrência marcada como teste some do mapa público, da consulta por protocolo,
--    dos números e dos relatórios, e a Prefeitura nem enxerga;
--  * só administrador e moderação marcam/desmarcam (regra no banco, não só na tela);
--  * só administrador exclui de vez, e só o que já está marcado como teste;
--  * tudo fica na auditoria (quem fez e quando).
-- =====================================================================

-- 1. Colunas novas (todas as ocorrências atuais continuam como "não é teste")
alter table public.ocorrencias add column if not exists teste boolean not null default false;
alter table public.ocorrencias add column if not exists teste_por uuid references auth.users (id) on delete set null;
alter table public.ocorrencias add column if not exists teste_em timestamptz;
create index if not exists ocorrencias_teste_idx on public.ocorrencias (teste) where teste;

grant select (teste, teste_em) on public.ocorrencias to authenticated;

-- 2. Quem pode VER: Prefeitura nunca vê teste; administrador e moderação veem.
drop policy if exists "equipe vê ocorrências" on public.ocorrencias;
create policy "equipe vê ocorrências" on public.ocorrencias
  for select to authenticated using (
    public.meu_papel() is not null
    and (not teste or public.meu_papel() in ('admin', 'moderador'))
  );

drop policy if exists "equipe vê histórico" on public.historico;
create policy "equipe vê histórico" on public.historico
  for select to authenticated using (
    public.meu_papel() is not null
    and (public.meu_papel() in ('admin', 'moderador')
         or exists (select 1 from public.ocorrencias o where o.id = ocorrencia_id and not o.teste))
  );

-- 3. Público: mapa e lista pública ignoram testes
create or replace view public.ocorrencias_publicas as
  select id, protocolo, categoria, bairro, rua, referencia, lat, lng, descricao, foto_path, status, created_at, resolvida_em
  from public.ocorrencias
  where status in ('recebida', 'em_analise', 'encaminhada', 'resolvida') and not teste;
grant select on public.ocorrencias_publicas to anon, authenticated;

-- 4. Consulta por protocolo ignora testes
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
    where o.protocolo = upper(trim(p_protocolo)) and not o.teste);
end $$;
grant execute on function public.consultar_protocolo(text) to anon, authenticated;

-- 5. Marcar / desmarcar como teste (administrador e moderação)
create or replace function public.marcar_teste(p_ids uuid[], p_teste boolean) returns integer
language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  if coalesce(public.meu_papel(), '') not in ('admin', 'moderador') then
    raise exception 'Somente administradores e moderação marcam ocorrências de teste.';
  end if;
  for r in select id, protocolo from public.ocorrencias where id = any(p_ids) and teste is distinct from p_teste loop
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
revoke all on function public.marcar_teste(uuid[], boolean) from public, anon;
grant execute on function public.marcar_teste(uuid[], boolean) to authenticated;

-- 6. Excluir de vez: só administrador, só o que já é teste. Devolve as fotos para o painel limpar.
create or replace function public.excluir_testes(p_ids uuid[]) returns json
language plpgsql security definer set search_path = public as $$
declare fotos text[];
begin
  if public.meu_papel() is distinct from 'admin' then
    raise exception 'Somente administradores excluem de vez.';
  end if;
  select coalesce(array_agg(foto_path) filter (where foto_path is not null), '{}') into fotos
    from public.ocorrencias where id = any(p_ids) and teste;
  -- o registro "apagar_ocorrencia" na auditoria é feito pelo gatilho que já existe
  delete from public.ocorrencias where id = any(p_ids) and teste;
  return json_build_object('fotos', to_json(fotos));
end $$;
revoke all on function public.excluir_testes(uuid[]) from public, anon;
grant execute on function public.excluir_testes(uuid[]) to authenticated;

-- 7. Ninguém apaga direto pela tabela: só pela função acima (que exige "é teste")
drop policy if exists "admin apaga ocorrências" on public.ocorrencias;
revoke delete on public.ocorrencias from authenticated;
