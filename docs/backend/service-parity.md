# Matriz de paridade dos serviços

Base de código: `main` em `3067b6d`, import descrito pelo Git como ObsidianNetwork/Tarkov-Nexus em `909a0223f9bcc6ba8562d209971247bf2ba0069e`; manifesto local registra `v3.4.1`. Arquitetura preservada: Go/Wails + React/Vite. O snapshot local não inclui o histórico SQL que originou todo o schema hosted; os arquivos de migration parciais vindos da antiga branch de trabalho ficam estacionados nela até serem conciliados com as oito versões remotas.

| Capacidade | Fonte no app atual | Destino | Estado e evidência |
| --- | --- | --- | --- |
| Preferências, onboarding e caminhos de jogo | `internal/config/config.go`, `ui-wails/app.go`, `ui-wails/frontend/src/pages/Setup.tsx`, `Settings.tsx` | Configuração local para caminhos, Remote ID e opções da máquina; sincronizar apenas preferências de conta não sensíveis em `public.user_preferences` | Preservar a operação offline/local. Não há implementação de sync neste branch. |
| Screenshot watcher e posição própria | `internal/monitor/screenshot.go`, `internal/position/detector.go`, `internal/integration/integration.go` | Continua local; a posição atual pode alimentar a party Supabase e o comando tarkov.dev separado conforme comportamento atual | Watcher/parsers permanecem no desktop. Validar que só dados necessários de posição saem da máquina. |
| Tarkov logs, raid/map detection e quests | `internal/game/watcher.go`, `internal/game/quest.go`, `internal/storage/quest_storage.go`, `internal/tracker` | Leitura de logs continua local; progresso de conta elegível pode usar `quest_progress`; TarkovTracker permanece provider terceiro | A tabela hosted existe, mas modo/semântica precisam ser comparados ao modelo PvP/PvE legado antes de sincronizar. |
| Party, código e roster | `internal/party/central_client.go`, `internal/party/client.go`, `internal/party/server.go`, `party-server/internal/hub`, `PartyCentral.tsx` | Auth + RPC/Postgres + RLS no Supabase | Hosted schema já possui parties, members, invites e RPCs. Cliente Wails ainda usa WebSocket Go. Migração de cliente pendente. |
| Posições de party e mapa compartilhado | `internal/integration/integration.go`, `internal/party/central_client.go`, overlay local | Posição atual efêmera em `party_positions` com RLS/Realtime; overlay e screenshot local continuam Wails/Go | Tabela já existe e está publicada; fluxo Go ainda não usa Supabase. `raid_map_state` requer auditoria de equivalência com os fluxos antigos. |
| Amigos, requests, presença e convites direcionados | `ui-wails/app_party_central.go`, `PartyCentral.tsx`, `party-server/internal/hub` | RPCs autenticadas, `friendships`, `friend_requests`, `friend_party_invites` e Realtime privado | Schema/RPCs hosted já existem. Cliente Go continua conectado ao serviço próprio. A/B hosted ainda não comprovado. |
| WebSocket tarkov.dev | `internal/websocket/client.go`, `internal/integration/integration.go` | Continua como integração externa independente no desktop | Não enviar posições de party ao tarkov.dev. O socket próprio da aplicação é o candidato a remoção; o provider tarkov.dev permanece. |
| TarkovTracker | `internal/tracker`, `internal/storage/quest_storage.go`, Settings/Dashboard | Continua provider externo; tokens e requests não passam pelo Supabase como proxy | Não alterar endpoint/API ou formato sem evidência do código legado. |
| Overlay/window bounds, screenshot files, logs, updater e notices | `internal/overlay`, `internal/mapwindow`, `internal/logger`, `internal/updater`, `internal/notice` | Continua desktop local; notices/release providers independentes | Não mover processamento local para banco remoto. Paridade específica segue a auditar. |
| Website e pipelines | `website/`, `.github/workflows/` | Manter o site Astro e os workflows Go/Wails existentes enquanto a stack não for substituída | Nenhuma pipeline foi desativada nesta nova direção. Deploy/release não foram acionados. |

## Gates de paridade para o party backend

- Autenticação email/password, refresh e sessão protegida no Windows.
- Criar party, gerar e resgatar código, ingressar/sair, transferir liderança e respeitar limite observado no servidor legado.
- Roster, perfil/cor, requests de amizade, lista de amigos, Presence, convite direcionado e entrada pela party de amigo.
- Posição compartilhada com membership, sessão/geração e timestamp; expiração e remoção sem histórico permanente; Realtime rejoin após desconexão.
- Rejeitar usuário sem membership, código expirado/reutilizado, party cheia, replay/posição inválida e RPC cruzada.
- Testes determinísticos locais e, quando identidades autorizadas estiverem disponíveis, testes hosted A/B. Mocks não comprovam RLS/Realtime hosted.
