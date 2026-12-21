# Tarkov Squad Companion — Agent e colaboração

Estas regras aplicam-se ao repositório inteiro. Se uma pasta tiver instruções locais próprias, siga-as junto com este arquivo. Em conflito, mensagens recentes e explícitas do proprietário prevalecem sobre instruções antigas.

## Produto e stack

- Produto: aplicativo desktop Windows **Tarkov Squad Companion**. O site Astro foi removido por decisão do proprietário; não recrie site, Pages ou publicação web sem pedido novo.
- Stack ativa: Go `1.25.0` conforme `go.mod`, Wails v2, React 18, TypeScript estrito, Vite e Tailwind. Supabase fornece os serviços gerenciados de conta e party.
- Preserve os fluxos e a capacidade já existentes: setup, dashboard, mapa e minimap, screenshots/logs, quests e providers, party/social, notices e updater. Uma refatoração visual não pode remover ou alterar silenciosamente comportamento de produto.
- O padrão do produto é Tarkov PvE: toda seleção de modo Tarkov deve iniciar em PvE quando não houver uma preferência explícita salva. Manter essa escolha consistente entre setup, quests/providers e superfícies que venham a expor o modo; não voltar silenciosamente para PvP.
- A paleta escura com teal/âmbar e o estilo atual são referências do estado existente, não uma decisão final para o redesign planejado. Não escolher uma nova direção visual antes da etapa de descoberta e aprovação descrita em [`docs/plans/visual-design-refactor.md`](docs/plans/visual-design-refactor.md).

## Arquitetura e limites

- `ui-wails/` é o shell desktop. Go/Wails mantém filesystem, watchers, screenshot/log parsing, janelas Windows, storage local, updater e integrações locais.
- `ui-wails/frontend/` é a interface React/TypeScript. Use tipos estritos, componentes funcionais e APIs Wails específicas. Não exponha filesystem, tokens ou APIs genéricas ao renderer.
- Mantenha bindings Wails estreitos. Arquivos em `ui-wails/frontend/wailsjs/` são gerados; altere o código Go e regenere bindings com Wails quando necessário, nunca edite o gerado como fonte de verdade.
- Não adicionar Electron, outro servidor próprio de party ou serviço gerenciado próprio. Não duplicar no Go protocolos que já foram migrados para o cliente autenticado Supabase.
- Supabase é o backend próprio autorizado: ref `vsxqrdmtnzimxnmrnsxk`, projeto `tarkov-squad-companion`, região `sa-east-1`, URL `https://vsxqrdmtnzimxnmrnsxk.supabase.co`.
- Nunca incluir `service_role`, secret keys, credenciais de banco ou tokens administrativos no cliente. RLS e grants são a fronteira de autorização; IDs fornecidos pelo cliente nunca bastam para autorizar membership ou party.
- Antes de alterar DDL, RLS, Auth, Realtime ou Storage, confira projeto/ref, leia documentação Supabase atual, registre migration versionada no repo, inspecione o diff e rode verificações/advisors depois da aplicação. Não resetar banco hosted como atalho.
- Tarkov.dev, TarkovTracker, GitHub Releases e notices são providers externos independentes. Não criar proxies próprios para eles nem mudar seus contratos como parte de uma tarefa visual.
- Não ler/modificar memória do jogo, injetar no processo, interceptar tráfego ou ampliar as integrações além do que o app atual usa.

## Design e experiência

- O plano atual de redesign é [`docs/plans/visual-design-refactor.md`](docs/plans/visual-design-refactor.md). Implementar por fatias; não iniciar uma reescrita visual ampla sem baseline, descoberta e critérios de aceitação.
- Impeccable é a ferramenta de trabalho visual deste redesign. A direção aprovada pelo proprietário é minimalista e focada no Tarkov Squad Companion: hierarquia clara, leitura rápida durante o uso do app e ornamentação reduzida. A identidade do produto deve vir de decisões visuais deliberadas, não de decoração genérica; detalhes de paleta e tipografia ainda passam pela descoberta documentada no plano.
- Antes de escolher cores, metáforas, fontes ou direção visual, faça a descoberta com o proprietário. Verifique a ausência/presença de `PRODUCT.md` e `DESIGN.md`; registre produto e sistema visual somente com contexto confirmado.
- Para trabalho visual, aplique Impeccable: inventarie a tela real, preserve o conteúdo e comportamento útil, traduza a direção minimalista em decisões consistentes, use tokens compartilhados, trate estados e acessibilidade, e revise o resultado renderizado nos tamanhos suportados.
- Coloque cores, superfícies, tipografia, espaçamento, bordas, foco, sombras e movimento em tokens reutilizáveis. Não crie cores locais concorrentes sem motivo documentado. Se Tailwind e CSS definirem o mesmo token, mantenha uma fonte de verdade.
- Menus, barras de título, controles de janela, scrollbars e overlays devem funcionar com mouse, teclado, foco visível e leitores de tela. A área draggable da janela não pode capturar botões ou menus.
- Animação deve explicar mudança de estado ou orientar atenção. Respeite `prefers-reduced-motion`, mantenha conteúdo legível sem animação e evite loops decorativos, tremores ou movimento que bloqueie tarefas.
- Trate o app como desktop, não como página mobile. Verifique limites Wails, escala/DPI, tamanhos mínimos de janela, WebView2, redimensionamento e minimap/overlay separadamente.
- Para novo asset, confira licença, origem, resolução e contraste. Preserve notices, créditos e MIT License.

## Git, branches e publicação

- `main` é a linha estável. **Não faça push, merge, reset ou force-push para `main` sem um pedido direto do proprietário.** Nunca publique release, Winget ou deploy sem pedido explícito.
- `dev` é a linha de integração e foi criada a partir da `main` atual. A implementação normal começa em `dev` ou em branches de feature baseadas no HEAD mais recente de `dev`.
- Crie uma branch por feature/fatia usando o tipo de trabalho como prefixo: `feat/<slug>`, `fix/<slug>`, `docs/<slug>`, `ci/<slug>`, `refactor/<slug>` ou `test/<slug>` (por exemplo `fix/party-invites`). Evite o prefixo `codex/` e evite trabalhar diretamente em `main` ou manter uma feature sem escopo e critério de conclusão.
- É permitido manter várias branches de feature abertas. Cada uma deve ter uma responsabilidade clara, base documentada e dependências explícitas. Antes de integrar, traga mudanças recentes de `dev` para a feature sem reescrever branch compartilhada.
- Após os checks da fatia, preserve seus commits e faça merge da feature em `dev`; não use squash por padrão. Remova a branch da feature depois que o merge estiver confirmado. Faça push das branches de feature e de `dev` quando necessário; a regra de autorização especial aplica-se a `main`.
- Para promover `dev` a `main`, espere comando explícito do proprietário. Confirme que `main` é ancestral do conteúdo que será promovido; se houver divergência, pare e apresente a situação em vez de forçar.
- Commits usam Conventional Commits, com escopo quando ajuda: `feat(ui): ...`, `fix(window): ...`, `style(ui): ...`, `refactor(ui): ...`, `test(ui): ...`, `docs(plan): ...`, `ci: ...`.
- Um commit deve representar uma alteração coesa e revisável. Não empilhe limpeza sem relação, backend, interface, pipeline e documentação em um único commit. Atualize plano/matriz na mesma fatia quando o estado do plano mudar.
- Antes de cada commit: `git diff --check`, revisar o diff completo e `git status`. Não incluir `.env`, tokens, chaves, screenshots de usuário, arquivos temporários, logs ou artefatos gerados de build.

## Testes e evidência

- Frontend, em `ui-wails/frontend/`: `npm ci`, `npm test`, `npm run build`.
- Go, na raiz: `go test ./...` e `go vet ./...`. O frontend precisa ser compilado antes porque `ui-wails/main.go` embute `frontend/dist`.
- Desktop Windows: `wails dev` para desenvolvimento e `wails build -platform windows/amd64` para validar packaging. Verifique `wails --help` se a versão local mudar antes de usar flags.
- Para cada comportamento alterado, valide estado normal, vazio/loading, erro/desconexão, foco/teclado e limites de tamanho aplicáveis. Visual deve ser inspecionado em janela mínima 800×600 e baseline 1280×800; acrescente DPI/tamanhos que exponham problemas.
- Teste local/mocks provam lógica determinística, não segurança hosted. Fluxos Supabase multiusuário só podem ser chamados de verificados hosted quando identidades autorizadas realmente os executarem.
- Não declarar compatibilidade, release ou CI prontos sem o comando e resultado observados. Registre bloqueios com estado, impacto e próxima ação necessária.

## Estado operacional atual

- Branches: `main` e `dev`; o histórico original e os commits do projeto estão em sequência no HEAD atual de ambas. A árvore de trabalho deve ficar limpa ao iniciar uma feature.
- O plano de refatoração visual é o próximo trabalho; nenhum redesenho de telas foi iniciado nesta etapa de planejamento.
- A remoção do antigo diretório local de configuração foi concluída e confirmada ausente neste workstation.
- A validação hosted Auth/RLS/Realtime entre duas identidades segue sem evidência por falta de contas de teste autorizadas; esse limite está documentado em `docs/backend/service-parity.md`.
