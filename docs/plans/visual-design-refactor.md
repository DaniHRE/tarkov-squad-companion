# Plano de refatoração visual do aplicativo

> Atualização de escopo: party, amigos, login e chamadas Supabase foram
> removidos por decisão posterior do proprietário. O produto atual é solo; o
> inventário histórico abaixo não deve reintroduzir essas superfícies.

**Estado:** shell, Setup e Dashboard/mapa integrados em `dev`; o workflow de artefato Windows também foi integrado. A inspeção do Dashboard em 800×600 continua pendente.
**Alvo:** aplicativo desktop Windows Wails/React atual. O site Astro foi removido; “site” nesta solicitação foi interpretado como a interface do aplicativo.

**Direção confirmada pelo proprietário:** usar Impeccable para conduzir o trabalho e chegar a um design minimalista, funcional e distintamente focado no Tarkov Squad Companion. Esta decisão orienta hierarquia, densidade, componentes e motion. Não significa escolher uma paleta ou tipografia sem descoberta; esses detalhes serão propostos com base nas telas e tarefas reais.

**Direção visual escolhida em 2026-12-21:** “Cartografia de campo”, proposta pelo Impeccable e escolhida pelo proprietário na rodada de conceitos. O mapa compartilhado lidera a shell; coordenadas, escala de marcadores e caminhos discretos dão hierarquia aos dados. A paleta aprovada para o conceito é azul-noturno e superfícies foscas com âmbar reservado a ações/seleção. O ícone do app fica na marca da navegação lateral, fora da barra superior. O sketch code-first aprovado e os critérios da shell estão em [`../../.impeccable/surfaces/main-shell.md`](../../.impeccable/surfaces/main-shell.md). O sketch usa conteúdo ilustrativo; valores de jogadores/quests não são dados de produção.

**Padrão de produto confirmado pelo proprietário:** o app deve iniciar configurado para Tarkov PvE. Quando não houver uma preferência explícita salva, seletores e integrações que ofereçam modo de jogo devem assumir PvE. A escolha explícita do usuário deve continuar respeitada e persistida. No baseline atual, `Settings.tsx` e `app.go` usam PvP como fallback para `tarkovTrackerGameMode`; corrigir isso será uma fatia funcional separada, com testes, sem misturá-la à mudança visual.

## Objetivo

Criar uma experiência visual coesa, minimalista e focada em Tarkov Squad Companion, substituindo a aparência atual que o proprietário considera estranha, sem perder as capacidades ou fluxos do app. O trabalho cobre o sistema visual, as telas, as animações, scrollbars e a área superior da janela com menus próprios e controles Windows funcionais.

Não escolher paleta, tipografia ou metáfora antes da descoberta visual com o proprietário. Os tokens teal/âmbar atuais são baseline, não compromisso para o redesign.

## Baseline observado no código

- A janela principal já usa `Frameless: true` em `ui-wails/main.go` e uma `TitleBar` React com área draggable, minimizar, maximizar/restaurar e fechar.
- O shell atual usa barra superior, sidebar fixa, fundos “glass”, partículas, gradientes, glows e animações de hover em `Layout.tsx` e `style.css`.
- O conteúdo principal tem uma scrollbar customizada de 8 px. O estilo `.custom-scrollbar` também aparece nas notas de release; o setup e outros containers precisam ser inventariados para localizar barras nativas ou estilos inconsistentes.
- O tema é distribuído entre variáveis CSS e cores Tailwind. Há uma chave `brand-teal` duplicada em `tailwind.config.js`; a refatoração deve estabelecer uma fonte de verdade para tokens.
- As superfícies do app incluem Setup, Dashboard, Party, Settings, Logs, notices/notificações, release notes e a janela minimap separada. O mapa compacto usa uma janela própria e deve ser avaliado como superfície distinta.

## Escopo e limites

**Incluído:**

- Hierarquia, layout, tipografia, cores, espaçamento, superfícies, bordas, estados e componentes compartilhados.
- Scrollbars laterais discretas e coerentes em todos os containers roláveis.
- Menu/barra superior integrada ao app, sem a barra de menu padrão do Windows, mantendo a janela arrastável e os controles de minimizar, maximizar/restaurar e fechar.
- Menus de aplicação/contextuais com conteúdo e comandos definidos na descoberta, acessíveis por mouse e teclado.
- Animações novas e consistentes para transições e feedback, respeitando movimento reduzido.
- Ajustes visuais no minimap/overlay e nos diálogos para manter uma linguagem comum sem remover seus controles específicos.

**Fora do escopo visual:**

- Trocar Wails por Electron ou reescrever Go/React.
- Criar um novo website, Pages, backend, provider ou feature de jogo.
- Alterar regras de party, auth, posição, quests, updater ou armazenamento, salvo adaptação estritamente visual dos controles existentes.
- Remover conteúdo/funções porque não se encaixam no novo layout.

## Sequência de execução

### 0. Preparar a fatia

- Confirmar `dev` como base atual e criar uma branch própria `feat/<slug>` ou `fix/<slug>` conforme o escopo, a partir do `dev` mais recente.
- Abrir esta sequência como redesign da interface desktop; manter `main` intacta.
- Usar a skill Impeccable para a descoberta e revisão visual do trabalho. Como ainda não há `PRODUCT.md` ou `DESIGN.md`, iniciar a próxima sessão com descoberta estruturada antes de escolher mundo visual ou tokens finais.

### 1. Inventariar telas, tarefas e comportamento

- Capturar o estado atual das superfícies: Setup, Dashboard, Party, Settings, Logs, release notes, notices e minimap/overlay.
- Inspecionar tamanhos mínimo (800×600) e nominal (1280×800), escala de DPI, redimensionamento, foco, overflow e estados vazio, carregando, erro, conectado/desconectado e conteúdo longo.
- Mapear todo container rolável e sua scrollbar, bem como ações de título/contexto atualmente disponíveis e APIs Wails usadas.
- Registrar os fluxos que precisam permanecer idênticos, incluindo limites e casos extremos, antes de mexer no shell.
- Incluir no inventário a configuração do modo Tarkov em Setup, quests e providers: confirmar PvE como default sem preferência salva, persistência da escolha explícita e consistência do valor entre renderer e Go. A correção do fallback atual PvP fica em uma feature funcional própria.

### 2. Descobrir e aprovar a direção visual

- Confirmar com o proprietário a personalidade visual, hierarquia desejada, grau de densidade, tipografia, paleta, movimento e o que deve deixar de existir.
- Criar/atualizar `PRODUCT.md` com verdades duráveis do produto e documentar o sistema visual aprovado em `DESIGN.md`; não assumir cores ou composição só a partir do tema atual.
- Apresentar uma proposta visual concreta da shell e de uma tela representativa antes de espalhar tokens pelo app.

### 3. Construir a fundação do sistema visual

- Centralizar tokens de cor, superfícies, texto, tipografia, espaçamento, radius, bordas, estados, foco, elevação e motion.
- Alinhar Tailwind e CSS a uma única fonte de verdade; remover duplicações de tokens identificadas na auditoria.
- Definir componentes compartilhados para navegação, botões, cards, inputs, estados de conexão, tooltips, menus e scroll areas.
- Definir estados hover/focus/pressed/disabled/loading/error sem depender de cor isolada para transmitir significado.

### 4. Refazer a shell da janela e os menus

- Implementar o novo topo integrado ao app e, depois da descoberta, o menu principal/contextual.
- Preservar área draggable, arraste em regiões corretas, duplo clique quando acordado, minimizar, maximizar/restaurar, fechar e redimensionamento/snap do Windows.
- Garantir que botões, menus, tooltips e áreas de interação nunca sejam capturados pela região draggable.
- Tratar Escape, setas, Enter/Space, foco inicial/retorno, clique fora e estados de menu aberto/fechado.
- Manter o runtime Wails como controlador de janela; não simular controles nativos com ações que a API não suporta.

### 5. Padronizar scrollbars e superfícies roláveis

- Aplicar scrollbars compactas e discretas em todo container rolável, sem trilhos chamativos, barras brancas de WebView2 ou mudanças abruptas entre páginas.
- Manter thumb perceptível quando necessário, contraste suficiente, scroll por roda/trackpad, navegação por teclado e foco acessível.
- Verificar contêineres aninhados e scroll horizontal acidental; não esconder a barra inteira como substituto de um estilo discreto.

### 6. Refatorar as telas e o movimento

- Aplicar o sistema visual aprovado em navegação, Setup, Dashboard, Party, Settings e Logs; preservar densidade e ações que usuários precisam durante uso real.
- Atualizar notices, release notes, notificações e minimap/overlay para o mesmo sistema, mantendo diferenças de janela e interação justificadas.
- Substituir animações decorativas dispersas por motion intencional de entrada, transição, confirmação, carregamento e feedback.
- Implementar `prefers-reduced-motion`, evitar tremores/parallax permanente e garantir que conteúdo importante permaneça disponível sem animação.

### 7. Revisar, validar e integrar

- Inspecionar screenshots reais em 800×600 e 1280×800, estados de overflow, escala/DPI e a janela minimap em seu tamanho real.
- Fazer walkthrough com mouse e teclado para titlebar/menu/context menu, navegação, scrollbars e ações principais.
- Rodar testes/build frontend, checks Go e build Wails Windows; distinguir checks locais de hosted.
- Corrigir findings visuais/acessibilidade antes de integrar a fatia; não suprimir findings sem justificativa estreita e registro.
- Fazer merge da branch de feature em `dev` após os gates. `main` só avança quando o proprietário mandar.

## Critérios de aceitação

- Todas as superfícies incluídas usam tokens e padrões visuais coerentes; estados de erro, vazio, loading, foco e desconectado continuam claros.
- Ao iniciar sem preferência de modo salva, o app usa PvE nas integrações e seletores Tarkov; uma escolha explícita posterior continua persistida.
- Não há scrollbar padrão clara ou estilo incompatível em containers do app; a rolagem continua funcional por roda, teclado e touchpad.
- A área superior não exibe uma barra de menu padrão do Windows. Controles e menus próprios funcionam sem conflitar com arraste, resize, DPI ou foco.
- A aplicação continua utilizável no tamanho mínimo e nominal; conteúdo, controles e minimap não ficam cortados.
- Motion tem propósito, não bloqueia a tarefa e respeita `prefers-reduced-motion`.
- Funcionalidades anteriores permanecem presentes e os checks aplicáveis passam.
- A entrega da etapa é mergeada em `dev`; nenhuma alteração chega a `main` sem instrução direta.

## Estado de execução

- A direção “Cartografia de campo” e o foco em jogadores de squad, mapa compartilhado e estado da squad em tempo real foram confirmados pelo proprietário e registrados em `PRODUCT.md` e `.impeccable/surfaces/main-shell.md`.
- A fatia da shell e do Setup foi integrada em `dev` sem squash no commit `971e9a5`. A inspeção Wails em 800×600 e 1280×800 cobriu o Setup e os controles da janela; os checks frontend, Go e build Wails passaram nessa fatia.
- A fatia Dashboard/mapa foi integrada sem squash no merge `b3ce39b`; o workflow de artefato Windows foi integrado separadamente no merge `a585750`. As branches `codex/ui-dashboard-map` e `codex/ci-windows-artifact` foram baseadas em `dev` no commit `971e9a5d07d9b74c71b51def55912ece26895567`. O proprietário escolheu “Mapa primeiro” na rodada de estrutura do Impeccable. A proposta e critérios específicos estão em `.impeccable/surfaces/dashboard.md`.
- O código do Dashboard agora organiza estado do mapa e acesso ao mapa compartilhado como foco, com tracking, snapshot de party e resumo de quests próximos; os detalhes de conexão e TarkovTracker permanecem abaixo. Mantidos o mapa em janela Wails separada, os providers existentes, ações de mapa manual, notices, métricas e estados atuais. O scrollbar global foi alinhado ao token discreto da shell.
- Na validação combinada antes dos merges, `npm ci`, `npm test` (51/51), `npm run build`, `go test ./...` e `go vet ./...` passaram. A validação Wails Windows da fatia Dashboard já havia passado. Permanecem avisos de baseline-browser-mapping/Browserslist, diretivas `use client` ignoradas e bundle principal acima de 500 KB. `npm ci` reportou 15 vulnerabilidades; não foram aplicadas correções automáticas de dependências. O comando `impeccable audit` não é suportado pela versão local do launcher; a revisão continuou por inspeção do código e findings do hook.
- A build Wails isolada foi inspecionada em 1280×800, com perfil temporário e sem iniciar tracking: estado vazio do mapa, integração parada e resumo de sessão estavam visíveis, a ação do mapa ficou em primeiro plano e não houve overflow horizontal. A instância atual do proprietário está na rota Setup; não foi avançada para preservar a configuração pessoal. Um novo processo com `--config` e o perfil isolado ficou vazio e foi fechado. A janela 800×600 não foi validada nesta fatia porque o resize nativo não respondeu de forma confiável e a reprodução isolada atual não renderizou; não declarar esse tamanho aprovado.
- O GitHub CLI não está instalado neste workstation; não revalidei o estado remoto do workflow nesta etapa. O workflow integra o build Windows, os checks automatizados e a geração de ZIP com SHA-256.

## Próximos passos

1. Reproduzir o Dashboard isolado em 800×600 e revisar a tela/interações sem alterar a configuração pessoal do Setup; investigar por que o novo processo Wails isolado ficou vazio.
2. Seguir com fatias revisáveis para a janela minimap/overlay, Party/social, Settings, Logs, notices e release notes/updater/dialogs. Manter a correção separada do fallback PvP de TarkovTracker para PvE.
