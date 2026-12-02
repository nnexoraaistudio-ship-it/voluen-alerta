# Ambiente de demonstração do Voluen Alerta

Site separado (`demo.voluen.com.br`) para apresentar o Voluen Alerta à Prefeitura **sem dados reais**. É o mesmo
código do aplicativo, compilado em modo demonstração. Nada aqui altera o aplicativo de produção
(`imperatriz.voluen.com.br`).

## Arquitetura

| Parte | Como é |
| --- | --- |
| Código | Mesmo repositório (`voluen-alerta`). O build da demonstração liga `VITE_MODO_DEMO=1` (`npm run build:demo`). |
| Hospedagem | Segundo site no GitHub Pages, no repositório `voluen-alerta-demo` (só tem o fluxo de publicação, em `demo/repositorio-demo/`). |
| Versão publicada | Só uma tag aprovada `demo-vN` do `voluen-alerta`. Publicação manual (nunca automática). |
| Dados | 150 ocorrências fictícias geradas por `src/lib/demoDados.js`, guardadas só no navegador (localStorage). |
| Banco, e-mail, login Google | Não existem na demonstração. O build troca `supabaseApi` e `endereco` por versões locais (`*.demo.js`, ver `vite.config.js`). |
| Rede | CSP da demo: `connect-src 'self'`. Única conexão externa: imagens dos mapas do OpenStreetMap. |
| GPS | Desativado (`navigator.geolocation` removido). Endereço = bairros e ruas de exemplo. |
| Fotos | Só uma foto ilustrativa (desenho). Não há envio de arquivo. |
| E-mails | Simulados: aparecem na tela, nada é enviado. |
| Identificação | Faixa fixa em todas as telas (não fecha, é impressa), título "DEMONSTRAÇÃO", `noindex`, protocolos `DEMO-AAAA-NNNNN`, PDFs com faixa em toda página, marca d'água e arquivo `DEMO-…pdf`. |
| Permissões | `demo.js` repete a regra de `mudar_status` do banco real. São simuladas: não são segurança, e a tela do login diz isso. |

## Conceitos padronizados (`src/lib/conceitos.js`, vale também para a produção)

- **Pendente:** aguardando moderação. **Recusada:** conferida e não publicada.
- **Aprovada:** recebida, em análise, encaminhada ou resolvida. **Aberta:** aprovada e não resolvida. **Resolvida:** aprovada e solucionada.
- **Taxa de resolução = resolvidas ÷ aprovadas** (90 ÷ 132 = 68%).

## Base fictícia

150 ocorrências · 15 bairros · 6 categorias · 6 meses até o dia da geração. 90 resolvidas, 42 em aberto (14 recebidas, 16 em análise, 12 encaminhadas), 8 aguardando moderação (as mais recentes), 10 recusadas. Categorias: alagamento 48, bueiro 30, canal 25, lixo 20, escoamento 18, outro 9. Contatos, quando existem, são inventados (`@demo.invalid`). A base é regerada sozinha depois de 14 dias, para o histórico continuar sendo "os últimos 6 meses".

## Testes

```
npm run verificar:demo      # 27 verificações da base, cronologia, indicadores, permissões e fluxo
npm run build:demo && npm run verificar:artefato
npm run testar:demo         # navegador real (Playwright): precisa de `npm run build:demo` antes
```
Última execução: 27/27 e 38/38 (resultados e capturas de tela em `/mnt/project-files/voluen-demo/testes/`).

## Publicar (depois de aprovado)

1. Merge do pull request na `main` (decisão do dono do projeto) e criar a tag: `git tag demo-v1 && git push origin demo-v1`.
2. Criar o repositório público `voluen-alerta-demo` e copiar para ele o conteúdo de `demo/repositorio-demo/`. Em Settings › Pages, escolher Source = GitHub Actions.
3. Actions › **Publicar demonstração** › Run workflow › `demo-v1`. Conferir o endereço `*.github.io/voluen-alerta-demo/`.
4. Só então: Settings › Pages › Custom domain = `demo.voluen.com.br` e, no registro.br, um registro `CNAME demo` apontando para `nnexoraaistudio-ship-it.github.io`. Ativar Enforce HTTPS quando o certificado sair (pode levar cerca de uma hora).

## Restaurar e reverter

- **Restaurar a base:** botão "Restaurar base original" na faixa (pede confirmação). Apaga registros, protocolos e e-mails simulados deste navegador.
- **Reverter uma publicação:** rodar o fluxo de novo com a tag anterior (`demo-v1`).
- **Tirar a demo do ar:** apagar o registro `CNAME demo` no registro.br (o aplicativo real não é afetado).

## Limitações

- Cada navegador tem a sua própria base; alterações num aparelho não aparecem em outro. O fluxo completo roda num único aparelho trocando de perfil.
- Os mapas dependem de internet (OpenStreetMap). Sem internet, o mapa fica sem fundo.
- A demo mostra comportamento, não o desempenho do banco real nem os e-mails reais.
- Cadastro de pessoas da equipe (pede CPF) fica desligado na demonstração.
- Os textos de Sobre e Privacidade descrevem o produto real e têm um aviso de demonstração no topo.
