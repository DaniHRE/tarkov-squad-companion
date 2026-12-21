# Tarkov Squad Companion — regras do repositório

## Direção do produto

Preservar o aplicativo Tarkov Squad Companion existente e sua arquitetura de produto: Go 1.25, Wails v2 e a interface React/Vite atual. O trabalho ativo parte do snapshot importado em `main` e migra os serviços próprios de conta, party, convites, amigos, presença e posição para o Supabase do produto. Não iniciar uma reescrita Electron/TypeScript nem substituir as telas Wails sem nova instrução explícita.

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

- Branch de trabalho atual: `main`, único branch local e remoto. O histórico original até `909a0223f9bcc6ba8562d209971247bf2ba0069e` (54 commits) forma a base; os 54 commits posteriores do projeto foram reaplicados em sequência linear, preservando autoria, mensagens e a árvore de arquivos. Os hashes mudaram por causa dos novos pais. A atualização remota de `main` foi feita com `--force-with-lease` contra o HEAD esperado, conforme pedido explícito do proprietário; não usar force-push sem nova autorização explícita. Um bundle recuperável do grafo anterior à linearização está em `%TEMP%/tarkov-squad-companion-before-linear-history-20261221.bundle`.
- O proprietário autorizou rebrand, atualização dos destinos GitHub, remoção das branches excedentes e descarte das configurações locais antigas. Não publicar release nem fazer deploy sem pedido direto.
- Fazer commits pequenos, autônomos e revisáveis, um comportamento/camada por vez. Não combinar party, updater, site, pipeline ou limpeza de legado em um único commit.
- Não incluir saídas de build, `.env`, tokens, chaves, arquivos temporários de ferramentas nem alterações não relacionadas. Revisar `git diff --check`, `git diff` e `git status` antes de cada commit.
- Atualizar roadmap e matriz na mesma fatia funcional, registrando comandos, resultado, evidência, limitações e próximo marco.

## Validação

- App Go: `go test ./...` na raiz. `ui-wails/main.go` embute `ui-wails/frontend/dist`, então construir o frontend antes dos testes Go de pacote.
- Party/social: lógica de produto fica no Supabase e no cliente autenticado; não recriar um servidor privado nem manter um segundo protocolo Go.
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
6. A arquitetura não contém serviço próprio de party. Os caminhos Go/Wails e módulos standalone sem caller foram removidos depois de conferir a paridade da UI Supabase. Validar a remoção nos checks do app e manter os gates de fluxo hosted pendentes até haver identidades autorizadas.
7. O site Astro e o workflow Pages foram removidos pelo proprietário. O rebrand para Tarkov Squad Companion, atualização dos destinos GitHub, assets, updater e manifests foram concluídos e commitados. O branch único é `main`; a limpeza da antiga pasta AppData local segue pendente por bloqueio do revisor automático. A sequência, paleta, branch e evidências ficam em [`docs/rebrand-and-cleanup-plan.md`](docs/rebrand-and-cleanup-plan.md).
