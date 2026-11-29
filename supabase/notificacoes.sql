-- =====================================================================
-- Imperatriz em Alerta (plataforma Voluen Alerta) · avisos por e-mail para o morador
-- O morador que informar um e-mail recebe:
--   * a confirmação do registro, com o número de protocolo;
--   * um aviso a cada mudança de situação (aprovada, em análise, encaminhada, resolvida ou recusada).
-- Os e-mails saem pela Brevo (plano gratuito: 300 e-mails por dia).
--
-- Como usar: no Supabase, abra "SQL Editor", cole este arquivo inteiro e clique em "Run".
-- A chave da Brevo NÃO fica neste arquivo: ela é guardada à parte, no cofre do Supabase (Vault).
-- Enquanto a chave não estiver no cofre, nada é enviado e o site funciona normalmente.
-- =====================================================================

create extension if not exists pg_net;

-- Evita que textos digitados virem código dentro do e-mail.
create or replace function public.html_seguro(t text) returns text
language sql immutable as $$
  select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;

create or replace function public.avisar_morador(p_id uuid, p_status text, p_mensagem text)
returns void
language plpgsql security definer set search_path = public as $$
declare
  o public.ocorrencias%rowtype;
  v_chave text;
  v_remetente text;
  v_site text;
  v_link text;
  v_titulo text;
  v_texto text;
  v_html text;
  v_teto int;
begin
  select * into o from public.ocorrencias where id = p_id;
  if o.id is null or o.contato_email is null or o.contato_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then return; end if;

  select decrypted_secret into v_chave from vault.decrypted_secrets where name = 'brevo_api_key' limit 1;
  select decrypted_secret into v_remetente from vault.decrypted_secrets where name = 'email_remetente' limit 1;
  if v_chave is null or v_remetente is null then return; end if;

  -- Teto diário de e-mails (a Brevo grátis permite 300 por dia): confirmações até 150, atualizações até 250.
  -- Assim um ataque de registros falsos não consome a cota das atualizações de quem já registrou.
  v_teto := case when p_status = 'moderacao' then 150 else 250 end;
  if (select count(*) from public.limites where chave = 'email_dia' and criado > now() - interval '1 day') >= v_teto then
    raise warning 'Teto diário de e-mails atingido; aviso não enviado.';
    return;
  end if;
  insert into public.limites (chave) values ('email_dia');

  v_site := 'https://imperatriz.voluen.com.br/';
  v_link := v_site || '#/acompanhar/' || o.protocolo;

  v_titulo := case p_status
    when 'moderacao'   then 'Recebemos seu aviso'
    when 'recebida'    then 'Seu aviso foi aprovado'
    when 'em_analise'  then 'Seu aviso está em análise'
    when 'encaminhada' then 'Seu aviso foi encaminhado'
    when 'resolvida'   then 'Problema resolvido'
    when 'recusada'    then 'Seu aviso não foi publicado'
    else 'Atualização do seu aviso' end;

  v_texto := case p_status
    when 'moderacao'   then 'Recebemos o seu aviso. A equipe vai conferir as informações antes de publicar no mapa. Guarde o número de protocolo para acompanhar.'
    when 'recebida'    then 'O seu aviso foi conferido e já aparece no mapa público.'
    when 'em_analise'  then 'A equipe da Prefeitura está analisando o seu aviso.'
    when 'encaminhada' then 'O seu aviso foi encaminhado para o setor responsável.'
    when 'resolvida'   then 'O problema que você informou foi marcado como resolvido. Obrigado por ajudar a cidade!'
    when 'recusada'    then 'A equipe conferiu o seu aviso e, desta vez, ele não pôde ser publicado no mapa. Veja abaixo o motivo.'
    else 'A situação do seu aviso mudou.' end;

  -- Modelo do e-mail com a marca (cores e logo da Voluen). O logo fica hospedado no próprio site.
  v_html :=
    '<div style="background:#F3F6FA;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#072B5A">'
    || '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #E1E7EF">'
    || '<tr><td style="height:6px;background:#0B4DA2;background-image:linear-gradient(90deg,#0B4DA2,#2BB3E6);font-size:0;line-height:0">&nbsp;</td></tr>'
    || '<tr><td style="padding:22px 28px 16px;border-bottom:1px solid #EEF2F7">'
    ||   '<img src="' || v_site || 'email/voluen-logo.png" width="132" height="32" alt="Voluen" style="display:block;border:0;width:132px;height:auto">'
    ||   '<div style="margin-top:10px;font-size:13px;color:#5A6B85"><b style="color:#0B4DA2">Imperatriz em Alerta</b> &middot; Imperatriz-MA</div>'
    || '</td></tr>'
    || '<tr><td style="padding:24px 28px 8px">'
    ||   '<h1 style="margin:0 0 12px;font-size:22px;line-height:1.3;color:#072B5A">' || html_seguro(v_titulo) || '</h1>'
    ||   '<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#33445C">' || html_seguro(v_texto) || '</p>'
    ||   case when p_status = 'recusada'
           then '<div style="margin:0 0 16px;background:#FFF1F2;border-left:4px solid #E11D48;padding:12px 14px;border-radius:8px;font-size:14px;line-height:1.5;color:#33445C"><b style="color:#9F1239">Motivo:</b><br>'
                || html_seguro(coalesce(nullif(trim(p_mensagem), ''), nullif(trim(o.motivo_recusa), ''), 'Não informado.')) || '</div>'
                || '<p style="margin:0 0 16px;font-size:14px;line-height:1.6;color:#33445C"><b style="color:#072B5A">O que fazer agora?</b> Se o problema continua, você pode registrar de novo com mais detalhes: o local exato, uma foto clara e uma boa descrição ajudam a equipe a aprovar. Se tiver dúvida, é só responder a este e-mail.</p>'
         when nullif(trim(p_mensagem), '') is not null
           then '<div style="margin:0 0 16px;background:#F3F6FA;border-left:4px solid #2BB3E6;padding:12px 14px;border-radius:8px;font-size:14px;line-height:1.5;color:#33445C"><b style="color:#072B5A">Mensagem da equipe:</b><br>' || html_seguro(p_mensagem) || '</div>' else '' end
    ||   '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 20px;font-size:14px;color:#33445C">'
    ||     '<tr><td style="padding:2px 12px 2px 0;color:#5A6B85">Protocolo</td><td style="font-family:Consolas,monospace;font-weight:bold;color:#072B5A">' || html_seguro(o.protocolo) || '</td></tr>'
    ||     '<tr><td style="padding:2px 12px 2px 0;color:#5A6B85">Local</td><td>' || html_seguro(o.rua) || ', ' || html_seguro(o.bairro) || '</td></tr>'
    ||   '</table>'
    ||   case when p_status = 'recusada'
           then '<a href="' || v_site || '#/registrar" style="display:inline-block;background:#0B4DA2;color:#ffffff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold;font-size:15px">Registrar de novo</a>'
                || '<div style="margin-top:12px;font-size:13px"><a href="' || v_link || '" style="color:#0B4DA2">Ver o protocolo</a></div>'
           else '<a href="' || v_link || '" style="display:inline-block;background:#0B4DA2;color:#ffffff;padding:12px 22px;border-radius:999px;text-decoration:none;font-weight:bold;font-size:15px">Acompanhar meu aviso</a>' end
    || '</td></tr>'
    || '<tr><td style="padding:20px 28px 24px">'
    ||   '<p style="margin:0;font-size:12px;line-height:1.5;color:#7A8AA0">Em emergência, ligue para a Defesa Civil (199) ou o Corpo de Bombeiros (193).</p>'
    ||   '<p style="margin:8px 0 0;font-size:12px;line-height:1.5;color:#7A8AA0">Você recebe este e-mail porque informou este endereço ao registrar o aviso. '
    ||   'Para não receber mais avisos ou pedir a exclusão dos seus dados, responda a este e-mail.</p>'
    || '</td></tr>'
    || '<tr><td style="background:#072B5A;padding:14px 28px;font-size:12px;color:#B9C7DA">Imperatriz em Alerta, por <b style="color:#ffffff">Voluen</b> &middot; Tecnologia e inteligência para resolver problemas reais.</td></tr>'
    || '</table></div>';

  perform net.http_post(
    url := 'https://api.brevo.com/v3/smtp/email',
    headers := jsonb_build_object('api-key', v_chave, 'content-type', 'application/json', 'accept', 'application/json'),
    body := jsonb_build_object(
      'sender', jsonb_build_object('name', 'Imperatriz em Alerta · Voluen', 'email', v_remetente),
      'replyTo', jsonb_build_object('email', v_remetente),
      'to', jsonb_build_array(jsonb_build_object('email', o.contato_email)),
      'subject', v_titulo || ' · protocolo ' || o.protocolo,
      'htmlContent', v_html)
  );
exception when others then
  -- Se o e-mail falhar, o registro e a mudança de situação continuam valendo.
  raise warning 'Aviso por e-mail não enviado: %', sqlerrm;
end $$;

-- Só o próprio banco chama esta função (nem visitantes nem a equipe podem usá-la direto).
revoke all on function public.avisar_morador(uuid, text, text) from public, anon, authenticated;
revoke all on function public.html_seguro(text) from public, anon, authenticated;

-- Dispara o aviso sempre que entra uma linha nova no histórico (registro ou mudança de situação).
create or replace function public.ao_mudar_historico() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.avisar_morador(new.ocorrencia_id, new.status, new.mensagem);
  return new;
end $$;

drop trigger if exists avisar_morador on public.historico;
create trigger avisar_morador after insert on public.historico
  for each row execute function public.ao_mudar_historico();

-- =====================================================================
-- DEPOIS DE RODAR: guarde a chave da Brevo e o e-mail remetente no cofre.
-- Rode isto numa consulta nova (troque os dois textos entre aspas):
--   select vault.create_secret('COLE-AQUI-A-CHAVE-DA-BREVO', 'brevo_api_key');
--   select vault.create_secret('seu-email-verificado-na-brevo@exemplo.com', 'email_remetente');
-- Para trocar a chave depois:
--   select vault.update_secret((select id from vault.secrets where name = 'brevo_api_key'), 'NOVA-CHAVE');
-- Para ver se os envios deram certo (últimos 10):
--   select status_code, content from net._http_response order by created desc limit 10;
-- =====================================================================
