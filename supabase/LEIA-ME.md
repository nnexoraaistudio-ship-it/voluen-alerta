# Arquivos SQL do banco (Supabase)

Estes arquivos são **remendos aplicados em sequência**: vários redefinem as mesmas funções, e o último a rodar vence.
Por isso **nunca rode um arquivo antigo de novo num banco em uso**.

Ordem para montar um banco NOVO:

1. `schema.sql`
2. `seguranca.sql`
3. `seguranca-2.sql`
4. `notificacoes.sql` (e guardar a chave da Brevo no Vault, como explica o arquivo)
5. `testes.sql`
6. `duas-fotos.sql`
7. `tempo-real.sql`
8. `seguranca-3.sql` (auditoria de 05/12/2026)

`login-cpf.sql` e `login-social.sql` já estão dentro do `schema.sql` (só servem de histórico).

Para um banco que já está em uso, rode apenas o arquivo novo que for entregue (hoje: `seguranca-3.sql`, que pode ser repetido sem problema).

Pendente: juntar tudo em um único `schema.sql` atual, gerado do banco real (`supabase db dump --schema public`).
