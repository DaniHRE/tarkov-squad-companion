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

- **Significado padrão de DEV:** quando o proprietário disser “mandar para DEV”, “integrar em DEV” ou apenas “DEV”, isso significa integrar na branch **local** `dev`. Não faça push, não publique artefato e não altere `origin/dev` por inferência. “Commitar” também não autoriza push.
- `main` é a linha Stable; `dev` é a linha local de integração. Todo trabalho entra primeiro em `dev`, sem commit direto em `main` nem integração de feature diretamente em `main`.
- **Push remoto exige pedido literal.** Só envie alterações quando o proprietário disser explicitamente para subir/enviar ao repositório remoto, fazer push, ou atualizar `origin/dev`. Não faça push de branch de trabalho como etapa automática. Um pedido para integrar em `dev` autoriza apenas o merge local.
- Antes de começar: confira `git status`, HEAD local de `dev`, branches abertas e refs remotas com `git fetch origin` para informação. Comece com árvore limpa. A branch de trabalho parte do HEAD mais recente de `dev` **local**. Se `origin/dev` estiver divergente, mostre os SHAs e não faça pull, merge, rebase ou reset automático; reconcilie só quando isso for necessário e autorizado para a ação pedida.
- Crie uma branch curta por fatia a partir de `dev` local, com prefixo pelo tipo de trabalho: `feat/<slug>`, `fix/<slug>`, `docs/<slug>`, `ci/<slug>`, `refactor/<slug>` ou `test/<slug>`. Use Conventional Commits. Não use `codex/` no nome das branches.
- Cada branch tem escopo e critério de conclusão claros. Se `dev` local avançar durante o trabalho, integre o HEAD local recente à branch antes de validar; não reescreva branches já compartilhadas.
- **Sequência obrigatória para integrar localmente em DEV:** (1) revisar diff completo, status e `git diff --check`; (2) executar checks aplicáveis e registrar resultados; (3) fazer commits pequenos na branch de trabalho; (4) integrar em `dev` local sem squash e sem rebase, preferindo `git merge --no-ff`; (5) confirmar que os commits estão ancestrais de `dev` e que a árvore está limpa; (6) remover a branch local de trabalho. Esta sequência não envia nada ao remoto.
- **Sequência remota, somente após pedido literal de push:** (1) confirmar o pedido e explicar que push em `dev` dispara CI e o workflow de Windows/Beta, que publica atualização no canal Beta conforme configurado; (2) verificar se `origin/dev` ainda é ancestral do `dev` local; se houver divergência, parar e apresentar os SHAs, sem resolver automaticamente; (3) enviar somente `dev`; (4) conferir o SHA remoto e todos os workflows disparados; (5) remover eventual branch remota apenas se ela tiver sido enviada e seus commits estiverem preservados em `origin/dev`. Push de Beta não significa autorização para promover `main` nem publicar Stable.
- Nunca misture uma branch incompleta em `dev` e nunca use `main` para contornar um check que falhou. Se um gate falhar, mantenha a branch aberta, corrija a causa e repita os checks antes de prosseguir.
- Quando autorizado, push em `dev` dispara CI e build Windows/Beta e pode publicar a atualização no canal Beta. Aguarde todos os workflows daquele SHA terminarem; confirme sucesso, nome/versão, assets, checksum e commit de origem antes de chamar a Beta de pronta ou usá-la como candidata Stable. Um job iniciado ou um artifact isolado não equivale a build remoto validado.
- **Promoção Stable sem back-merge:** `dev` é a única linha de integração e `main` recebe exatamente um fast-forward do conteúdo já integrado e validado em `dev`. Não crie commits exclusivos em `main`; merges de feature em `dev` podem usar `--no-ff`, mas promoção `dev` → `main` deve usar `--ff-only`. Assim, entre promoções, `main` permanece ancestral de `dev` e não há back-merge.
- **Sequência obrigatória para Stable:** (1) preparar changelog, metadados de versão e instruções em branch baseada no `dev` local; (2) integrar a branch em `dev` local sem squash; (3) somente depois de pedido literal, enviar `dev` e aguardar CI/build Windows/Beta passarem no SHA remoto; (4) testar/revisar a candidata e corrigir falhas ainda em `dev`; (5) atualizar refs e confirmar que `origin/main` é ancestral de `origin/dev`; se não for, parar, apresentar os SHAs e inspecionar a divergência, sem reset, force-push, merge de reconciliação ou back-merge; (6) por pedido explícito para promoção Stable, avançar `main` somente com `git merge --ff-only origin/dev` e enviar `main`; se o fast-forward falhar, parar e explicar a causa, sem criar merge commit; (7) criar a tag SemVer estável (`vMAJOR.MINOR.PATCH`) **no commit já enviado a `main`**, nunca diretamente em `dev`; (8) aguardar o workflow da tag e verificar Draft Release, arquivos Windows, SHA-256, metadados e notas; (9) publicar a Draft somente com autorização explícita para aquela release e confirmar que aparece no feed Stable do updater. Não pular nem antecipar etapas.
- A publicação de uma release não gera um commit de sincronização. Após o fast-forward, `main` e `dev` apontam para o mesmo commit; novos trabalhos entram em `dev`, que pode avançar até a próxima promoção. Se alguém criar um commit diretamente em `main` ou ele deixar de ser ancestral de `dev`, pare e apresente a divergência para correção explícita; não faça back-merge automaticamente.
- A pipeline de tag Stable cria uma Draft Release depois de compilar/testar o commit marcado. Draft não é release publicada e não aparece para usuários do canal Stable. Winget, quando configurado, é uma etapa posterior separada e requer a autorização prevista.
- Antes de mudar o repositório para público, audite arquivos atuais, branches, tags, releases, artefatos e histórico Git por referências/credenciais/metadados que não podem ser expostos. Limpar apenas a árvore atual não apaga dados de commits antigos. Se a limpeza exigir reescrever histórico, invalidar tags/releases ou force-push, não faça isso sem autorização explícita que nomeie esse impacto; mantenha privado até a limpeza ser concluída e verificada.
- Remova branches de trabalho locais somente após confirmar que os commits foram preservados em `dev` local. Remova branch remota apenas se ela tiver sido enviada mediante pedido explícito e os commits estiverem preservados no remoto de destino. Mantenha `main` e `dev`; não apague, renomeie ou force-push branches principais como atalho.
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

- `dev` e `main` incluem a tag de commit `v1.0.0` e as capturas atuais do README. A Stable `v1.0.0` passou CI/build Windows e foi publicada com ZIP Windows x64, SHA-256 e `BUILD-INFO.txt`. O repositório continua privado; usuários externos não conseguem baixar a release enquanto essa visibilidade não mudar. Revalidar refs e estado da release no início da próxima sessão.
- As branches locais/remotas `docs/public-repository-cleanup` e `docs/stable-v1.0.0` foram confirmadas como ancestrais de `dev`/`main` e removidas depois da integração.
- O histórico ainda contém referências anteriores ao nome atual do produto em commits antigos. A árvore atual foi limpa, mas o repositório permanece privado até qualquer decisão autorizada e validação de limpeza do histórico.
- O plano de refatoração visual está em andamento por fatias; verificar `docs/plans/visual-design-refactor.md` para estado e próximos critérios.
- A remoção do antigo diretório local de configuração foi concluída e confirmada ausente neste workstation.
- A validação hosted Auth/RLS/Realtime entre duas identidades segue sem evidência por falta de contas de teste autorizadas; esse limite está documentado em `docs/backend/service-parity.md`.
