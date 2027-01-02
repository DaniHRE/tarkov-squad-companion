# Tarkov Companion — instruções de trabalho

Estas instruções valem para todo o repositório. Instruções em subpastas podem acrescentar regras. Um pedido recente e explícito do proprietário prevalece sobre instruções antigas.

## Produto

- O produto e a marca atuais são **Tarkov Companion**. Não use “Squad Companion” em interface, título, executável, pacote novo, README, documentação atual, changelog novo ou metadados de release.
- O aplicativo é um companion solo para Windows: posição própria enviada à sessão tarkov.dev, mapa/minimapa, setup, dashboard, quests/providers, screenshots e logs locais, notices e updater.
- Tarkov PvE é o padrão quando não há preferência salva. Preserve escolhas explícitas do usuário.
- O site Astro foi removido. Não recrie site, GitHub Pages ou publicação web sem novo pedido.
- A marca visual aprovada é minimalista, legível durante o uso e focada no mapa. Consulte `PRODUCT.md`, `docs/plans/visual-design-refactor.md` e evidências reais antes de propor mudanças visuais.

## Compatibilidade de nomes antigos

- Os nomes antigos só podem permanecer em identificadores técnicos que preservem dados, upgrades ou interoperabilidade já existentes. Documente a razão junto ao código e não os mostre na interface.
- `%APPDATA%/TarkovSquadCompanion`, o identificador antigo de instância e o namespace antigo do cache de notas são dados compatíveis. Não os renomeie sem migração comprovadamente segura e cobertura de testes.
- O updater novo prefere `TarkovCompanion_windows_amd64.zip`, mas também aceita `TarkovSquadCompanion_windows_amd64.zip` para instalações e releases antigos. Mantenha o alias e seu SHA-256 nos builds novos para que versões antigas consigam atualizar; os dois ZIPs contêm o mesmo executável novo. No Windows, renomeie o executável antigo durante o reinício sem remover configurações, logs ou estado salvo.
- URLs com o slug anterior podem existir apenas como compatibilidade de notas salvas e redirecionamentos históricos. Links novos usam `DaniHRE/tarkov-companion`.
- Não reescreva histórico Git nem altere identificadores externos publicados como Winget sem considerar a migração dos usuários existentes.

## Stack e limites

- Go `1.25.0`, Wails v2, React 18, TypeScript estrito, Vite e Tailwind.
- `ui-wails/` controla filesystem, watchers, parsing local, janelas, storage, updater e integrações locais. O renderer React não recebe acesso genérico ao filesystem, tokens ou APIs locais.
- Mantenha bindings Wails estreitos. `ui-wails/frontend/wailsjs/` é gerado; corrija a fonte Go e regenere quando necessário.
- Não adicione Electron, backend próprio ou posição compartilhada. Não crie proxies para tarkov.dev, TarkovTracker, GitHub Releases ou notices, nem altere contratos externos sem escopo explícito.
- Não leia ou modifique memória do jogo, injete no processo, intercepte tráfego ou amplie integrações além das existentes.

## Interface e acessibilidade

- Faça mudanças visuais em fatias pequenas, com baseline e critérios de aceitação. Preserve capacidades e conteúdo útil.
- Impeccable está aposentado neste projeto: não invoque, instale, configure, atualize ou remova sua ferramenta, skill, servidor, gerador ou hooks.
- Use tokens compartilhados para cor, superfície, tipografia, espaçamento, bordas, foco, sombra e movimento. Evite fontes de verdade duplicadas entre Tailwind e CSS.
- Menus, controles, overlays e scrollbars precisam de mouse, teclado, foco visível e semântica acessível. A região arrastável não pode capturar controles.
- Movimento deve comunicar estado, respeitar `prefers-reduced-motion` e manter conteúdo legível sem animação.
- Trate o app como desktop Windows: valide WebView2, DPI, redimensionamento, tamanho mínimo 800×600 e baseline 1280×800. Inspecione minimapa e overlay separadamente quando afetados.
- Para assets novos, confirme licença, origem, resolução e contraste. Preserve atribuições, notices e MIT License.

## Git e branches

- Comece verificando `git status`, `git fetch origin`, HEAD de `dev`, branches e divergência com refs remotas. Não descarte trabalho do usuário.
- `dev` é a linha local de integração; `main` é Stable. “Mandar para DEV” autoriza merge local em `dev`, não push. Commit não autoriza push.
- Crie branch curta a partir do `dev` local: `feat/`, `fix/`, `docs/`, `ci/`, `refactor/` ou `test/`. Use Conventional Commits. Não trabalhe diretamente em `main`.
- Antes de cada commit, revise o diff completo, `git status` e `git diff --check`. Faça commits coesos. Não inclua segredos, `.env`, logs, screenshots privados ou artefatos de build.
- Para integrar em `dev`: validar, commitar na branch, `git merge --no-ff` em `dev`, confirmar ancestralidade e árvore limpa, então remover a branch de trabalho. Não faça squash nem rebase para essa integração.
- Push requer pedido explícito. Antes de enviar `dev`, confirme que `origin/dev` é ancestral do `dev` local. Push em `dev` dispara CI e build/publicação Beta; acompanhe todos os jobs e confirme assets e metadados daquele SHA.
- Promoção Stable: prepare changelog e versão em branch baseada em `dev`; integre em `dev`; após autorização literal de push, valide CI e build remoto; confirme `origin/main` ancestral de `origin/dev`; faça apenas fast-forward de `main` para `origin/dev`; envie `main`; crie tag SemVer no commit já enviado a `main`.
- A pipeline Stable cria Draft. Confira commit, versão, ZIP, checksum, BUILD-INFO e notas legíveis derivadas do changelog. Publicar requer autorização explícita para aquela release.
- Release/tag/assets já publicados são imutáveis por padrão. Substituí-los, mover tag publicada, apagar release ou force-push exige pedido explícito que identifique a versão e o impacto. Se a versão instalada já for igual à versão sobrescrita, o updater não oferecerá essa substituição; use nova versão para atualização automática.
- Nunca misture branch incompleta em `dev` nem contorne gate por meio de `main`. Pare diante de divergência inesperada e mostre os SHAs.

## Validação

- Frontend: em `ui-wails/frontend/`, `npm ci`, `npm test` e `npm run build`.
- Go: na raiz, `go test ./...` e `go vet ./...`; compile o frontend antes porque `ui-wails/main.go` embute `frontend/dist`.
- Windows: `wails build -platform windows/amd64`. Confira `wails --help` antes de usar flags se a versão instalada mudar.
- Para comportamentos alterados, cubra sucesso, loading/vazio, erro/desconexão, teclado/foco e tamanhos relevantes. Não declare provider externo validado sem observação real.
- Relate comandos e resultados observados; diferencie build local, CI, Beta e Stable publicada.

## Estado a verificar

- Repositório público: `DaniHRE/tarkov-companion`.
- `dev` e `main` devem permanecer na mesma linha de integração; verifique refs e release Stable atuais no começo de cada tarefa.
- A última versão publicada pode divergir do código local. Confirme tag, commit, assets e feed do updater antes de qualquer promoção ou substituição.
- O histórico pode conter nomes e URLs antigos. Não os reescreva sem autorização explícita para invalidar tags/releases e alterar histórico remoto.
