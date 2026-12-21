# Tarkov Nexus — regras do repositório

## Direção do produto

Preservar o aplicativo Tarkov Nexus existente e sua arquitetura de produto: Go 1.25, Wails v2 e a interface React/Vite atual. O trabalho ativo parte do snapshot importado em `main` e migra os serviços próprios de conta, party, convites, amigos, presença e posição para o Supabase do produto. Não iniciar uma reescrita Electron/TypeScript nem substituir as telas Wails sem nova instrução explícita.

Manter o comportamento útil do aplicativo anterior. Antes de alterar uma funcionalidade, conferir sua implementação em Go e React, registrar a correspondência na matriz [`docs/backend/service-parity.md`](docs/backend/service-parity.md), e preservar os fluxos existentes de conexão por código, convites, limites, posição, quests, mapa, setup, updater e notices.

## Fronteiras de serviço

- Supabase é a infraestrutura gerenciada própria autorizada: project ref `vsxqrdmtnzimxnmrnsxk`, projeto `tarkov-squad-companion`, região `sa-east-1`, URL `https://vsxqrdmtnzimxnmrnsxk.supabase.co`.
- Substituir o `party-server` próprio por Auth, Postgres/RPC, RLS e Realtime onde a auditoria de paridade confirmar equivalência. O app desktop pode chamar APIs Supabase autenticadas; nunca distribuir `service_role`, secret keys, senha de banco ou credenciais administrativas.
- A chave publicável do projeto é pública, mas sua segurança depende de RLS e grants. Leia-a de configuração pública de build/runtime e não a trate como segredo de autorização.
- Filesystem, screenshot/log watchers, configuração de máquina, janelas e controles Windows continuam no processo Go/Wails local. Não enviar screenshots, logs brutos, caminhos locais, tokens de providers ou coordenadas além do comportamento útil já existente.
- tarkov.dev, TarkovTracker, GitHub releases e o provider de notices continuam integrações externas independentes. Não criar proxies Supabase para esses providers.
- Não persistir histórico de party/posições que não seja necessário ao produto. Preferir posição atual com expiração e sincronização Realtime autorizada por membership.

## Supabase e segurança

- Antes de qualquer DDL, alteração de RLS, Auth, Realtime ou Storage: revalidar o projeto/ref e inventariar o objeto afetado. Registrar SQL versionado no repositório antes de aplicar no hosted.
- O schema remoto já contém dados/objetos de aplicação e não deve ser resetado como atalho. A autorização histórica de reset não exige usar uma ação destrutiva quando o backend existente pode ser reaproveitado.
- Mutações de party, convite e membership devem obter identidade do JWT e usar RPC atômico quando exigirem transação. Nunca aceitar party ID como autorização. Nunca usar `user_metadata` como autoridade de RLS.
- Tabelas em schemas expostos devem manter RLS e policies específicas. Realtime deve usar tópico privado e autorização de membership. Não chamar testes locais/mocks de evidência hosted.
- Usar documentação Supabase atual para Auth, RPC/PostgREST e Realtime. Rodar advisors e consultas de verificação após qualquer migration hosted.
- Credenciais de conta de teste só podem ser usadas se fornecidas/autorizadas. Não criar contas hosted silenciosamente.

## Git e fatias de trabalho

- Branch de trabalho atual: `codex/port-from-main`, baseada no snapshot local `main` (`3067b6d`). O `dev` antigo foi preservado em `codex/parked-dev-20261220-5760`; alterações rastreadas e temporários foram guardados em stashes locais. Não aplicar esses stashes à branch ativa.
- Não deletar branches locais ou remotas, não resetar, não rebasear, não fazer push, deploy, publicação de site ou release sem pedido direto.
- Fazer commits pequenos, autônomos e revisáveis, um comportamento/camada por vez. Não combinar party, updater, site, pipeline ou limpeza de legado em um único commit.
- Não incluir saídas de build, `.env`, tokens, chaves, arquivos temporários de ferramentas nem alterações não relacionadas. Revisar `git diff --check`, `git diff` e `git status` antes de cada commit.
- Atualizar roadmap e matriz na mesma fatia funcional, registrando comandos, resultado, evidência, limitações e próximo marco.

## Validação

- App Go: `go test ./...` na raiz. `ui-wails/main.go` embute `ui-wails/frontend/dist`, então construir o frontend antes dos testes Go de pacote.
- Serviço legado (durante migração): `go test ./...` em `party-server/` para manter uma referência comparável até substituição validada.
- Frontend Wails: `npm ci`, `npm test`, `npm run build` em `ui-wails/frontend/`.
- Verificar o comando Wails de build no `wails --help` da versão disponível antes de empacotar; não assumir flags.
- Validar entradas vazias/malformadas, desconexão, expiração, reconexão, autorização entre usuários/parties, providers fora do ar e limites da UI. Distinguir teste determinístico de comportamento real no Supabase.
- Nunca ler ou modificar memória do jogo, injetar no processo do jogo, interceptar seu tráfego ou adicionar capacidades fora dos arquivos/integrações usados pelo aplicativo atual.

## Sequência atual

1. Documentar baseline importado, inventário hosted e equivalência por funcionalidade.
2. Concluídos cliente Supabase Auth no renderer, armazenamento DPAPI via três bindings Wails estreitos e UI de login/cadastro/restauração/saída. Create/join/leave, roster, posição e social usam Supabase; falta validação hosted com identidades autorizadas.
3. Party/social UI usa RPCs e RLS para create/invite/redeem/leave, roster, amigos, requests e convites; roster assina Realtime com polling de recuperação e Presence usa tópicos privados por amizade.
4. Envio local, Postgres Changes e marcadores do overlay usam `party_positions` com RLS/sessão. Criação de party, líder, invite e sessão ocorre por RPC transacional; migration `20261221010519` aplicada. Novos invites usam quatro grupos hex com 64 bits; migration `20261221011551` aplicada, mantendo resgate dos tokens de 64 hex antigos. Próximo: validar fluxo autenticado, latência, expiração e reconexão com identidades autorizadas.
5. Espelhar preferências de conta não sensíveis em `user_preferences`, mantendo paths, Remote ID, tokens e estado por máquina local. Não sincronizar progresso/cache do TarkovTracker até existir uma capacidade de conta legada equivalente; o cache atual apenas evita POSTs duplicados ao provider.
6. Desligar/deprecar party-server só quando a paridade e os gates hosted forem comprovados.
7. Semântica de pedido recíproco de amizade portada; migration `20261221010904` aplicada e ACL/guard verificados no hosted. O site Astro e seu workflow Pages foram removidos por decisão do proprietário; CI agora valida somente o desktop e o serviço de party. Próximo: validar fluxo A/B autenticado quando houver identidades autorizadas e revisar build Windows. Remover apenas serviços próprios substituídos; manter Go/Wails e licenças/créditos do snapshot original.
