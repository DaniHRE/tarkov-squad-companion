# Inventário Supabase para a integração Go/Wails

Inventário inicial read-only pelo conector Supabase em 2026-12-20. Alvo verificado: `tarkov-squad-companion`, ref `vsxqrdmtnzimxnmrnsxk`, região `sa-east-1`, estado `ACTIVE_HEALTHY`, PostgreSQL 17.12. A URL confirmada é `https://vsxqrdmtnzimxnmrnsxk.supabase.co`. Nenhum reset foi executado. Em 2026-12-21 foram aplicadas duas migrations incrementais, documentadas abaixo.

## Estado observado

- 12 tabelas `public`, todas com RLS habilitada e contagem reportada zero: `profiles`, `parties`, `party_members`, `party_invites`, `raid_sessions`, `raid_map_state`, `quest_progress`, `user_preferences`, `party_positions`, `friend_requests`, `friendships`, `friend_party_invites`.
- Policies: `profiles` 3; `quest_progress` 4; `user_preferences` 4; cada uma das outras nove tabelas tem uma policy. Party/membership/position usam membership autenticado; invites de código negam acesso direto; RPC controla mutações. As tabelas sociais limitam leitura a participantes.
- Migrations hospedadas: `20261220031836 single_project_pve_squad_schema`, `20261220032008 harden_private_party_rpcs`, `20261220202637 party_membership_and_live_positions`, `20261220202751 index_party_positions_user_fk`, `20261220205129 friend_relationships_and_requests`, `20261220210224 friend_presence_and_party_invites`, `20261220210949 friend_invite_list_counterparty`, `20261220211416 join_party_via_friend`, `20261221010519 atomic_party_creation`, `20261221010904 auto_accept_mutual_friend_request`, `20261221011551 human_readable_party_invites`.
- A migration `20261221010519_atomic_party_creation.sql` foi aplicada no projeto hosted. Catálogo confirmou `app_private.create_party_with_invite` como `SECURITY DEFINER` e wrapper `public.create_party_with_invite` como `SECURITY INVOKER`; ambas executáveis por `authenticated`, nenhuma por `anon`. O ledger remoto foi consultado após a aplicação. Ainda não há identidade hosted de teste para executar o fluxo end-to-end.
- A migration `20261221010904_auto_accept_mutual_friend_request.sql` foi aplicada no projeto hosted. Catálogo confirmou que `app_private.request_friend` preserva `SECURITY DEFINER`, executa sob `authenticated`, nega `anon`, mantém o guard de party comum e aceita o pedido recíproco. Advisor de segurança concluiu sem findings. Teste A/B autenticado ainda pendente por falta de identidades de teste.
- A migration `20261221011551_human_readable_party_invites.sql` foi aplicada. Funções `app_private` continuam `SECURITY DEFINER`, executáveis por `authenticated` e não por `anon`; catálogo confirmou geração via `gen_random_bytes(8)` e resgate tanto do formato agrupado quanto do legado de 64 hex. A tabela tinha zero invites imediatamente antes da migration.
- RPC wrappers públicos observados: `create_party`, `create_party_with_invite`, `create_party_invite`, `redeem_party_invite`, `start_party_session`, `end_party_session`, `leave_party`, `update_party_position`, `request_friend`, `accept_friend_request`, `decline_friend_request`, `cancel_friend_request`, `remove_friend`, `list_friend_requests`, `list_friends`, `send_friend_party_invite`, `respond_friend_party_invite`, `cancel_friend_party_invite`, `list_friend_party_invites`, `join_party_via_friend`. Os wrappers observados são `SECURITY INVOKER`; funções internas `app_private` são `SECURITY DEFINER` e exigem revisão da definição/ACL antes de qualquer alteração.
- Triggers próprios em `public`/`app_private`: nenhum encontrado. Publication `supabase_realtime` tem `all_tables=false`; quatro tabelas publicadas: `party_positions`, `friend_requests`, `friendships`, `friend_party_invites`.
- Edge Functions: nenhuma listada. Storage buckets: nenhum. Usuários Auth: contagem atual zero. Extensões instaladas observadas: `pg_stat_statements` 1.11, `pgcrypto` 1.3, `plpgsql` 1.0, `supabase_vault` 0.3.2 e `uuid-ossp` 1.1.
- O conector não expôs configuração detalhada de Auth. Revalidar no dashboard antes de implementar cadastro/login; nenhuma opção de Auth foi alterada.
- Issues/advisors consultados após o inventário: checks security, performance e health concluídos, sem findings retornados nesta consulta.

## Reprodutibilidade e fronteiras

O checkout atual contém as oito migrations que o ledger hosted registra. As duas migrations iniciais foram recuperadas sem alteração do commit local `ced41340744b9f50a05ead8a93d004c7f96c37e0`; as seis migrations seguintes foram recuperadas da branch estacionada, com apenas uma linha em branco extra no EOF normalizada. Os oito nomes/versions foram comparados com `list_migrations` no projeto. Nenhum arquivo foi aplicado novamente e não houve reset/DDL nesta etapa. `supabase` CLI não está instalado neste ambiente; continuar usando o conector para auditoria read-only e não executar push/reset até haver um fluxo de migração local instalado e revisado.

Dados de screenshot, logs brutos, caminhos locais, bounds de janela e preferências específicas da máquina permanecem locais. O Supabase recebe somente estado autenticado que precisa ser compartilhado entre usuários/parties ou preferências de conta explicitamente mapeadas. `tarkov.dev` e TarkovTracker continuam providers externos.

## Documentação consultada

- [Supabase: Subscribing to Database Changes](https://supabase.com/docs/guides/realtime/subscribing-to-database-changes) — Broadcast é recomendado para escala; Postgres Changes requer publication explícita.
- [Supabase: Realtime Authorization](https://supabase.com/docs/guides/realtime/authorization) — autorização de tópicos privados via RLS de `realtime.messages`.
- [Supabase: Row Level Security](https://supabase.com/docs/guides/database/postgres/row-level-security) — RLS como fronteira de autorização por linha.

## Verificação depois da migration

- Advisors de segurança, performance e saúde concluíram depois da aplicação. Não retornaram findings de segurança ou saúde; performance reportou 12 avisos informativos de índices ainda sem uso, anteriores a tráfego real da feature.
- A migration não criou ou alterou tabelas, policies, usuários Auth, Storage ou configuração global. A criação é atômica por uma função que chama as implementações privilegiadas existentes dentro de uma única transação SQL.

## Limitação desta auditoria

As identidades hosted atuais reportam zero usuários, então não há contas A/B autorizadas disponíveis nesta verificação. O inventário de catálogo não demonstra login, atomicidade RPC, isolamento entre duas identidades nem entrega/reconexão Realtime. Esses gates permanecem pendentes até haver identidades de teste autorizadas.
