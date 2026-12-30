# Monolith — Especificação Completa do Aplicativo

Documento técnico e funcional de ponta a ponta do **Monolith**, um launcher de emulação local, portável e sem dependências externas para Windows (com aplicativo complementar para Android).

---

## 1. Visão Geral e Filosofia do Projeto

O **Monolith** é um hub unificado de jogos de emulação projetado para oferecer a experiência visual e tátil de um cliente desktop moderno (inspirado em Steam, Playnite, Nintendo Switch, Nintendo 3DS e PS5) mantendo simplicidade radical na arquitetura:

- **Zero dependências externas**: backend 100% em **Python 3 (biblioteca padrão)** e frontend 100% em **HTML5, CSS3 e JavaScript puro** (sem Node.js, Electron, React, bancos de dados ou instaladores).
- **100% local e offline-first**: nenhum login, conta ou dependência de nuvem. A internet é usada apenas de forma opcional e assíncrona para buscar capas e sinopses de jogos e para saber se há versão nova do app.
- **Portabilidade total**: nenhum caminho pessoal fixo no código. Todo caminho gravado em `config.json` é armazenado de forma relativa à raiz do projeto sempre que possível, permitindo mover a pasta inteira para outro disco ou PC sem perder a biblioteca.
- **Desempenho silencioso**: rastreamento de tempo de jogo orientado a eventos do sistema operacional (`proc.wait()`, 0% CPU em idle), navegação por controle suspensa quando não há gamepad conectado (0% CPU) e animações compostas puramente na GPU (`transform` / `opacity`).

---

## 2. Requisitos do Sistema

### 2.1 Monolith Desktop (Windows)
| Requisito | Especificação |
| :--- | :--- |
| **Sistema Operacional** | Windows 10 ou Windows 11 (x64) |
| **Runtime** | Python 3.10+ (`pythonw` no `PATH`, ou o Python Launcher `pyw` como alternativa). Dispensado na versão empacotada (`Monolith.exe`, seção 3.3) |
| **Navegador App Mode** | Google Chrome (prioridade) ou Microsoft Edge, usado em modo `--app --start-maximized`; fallback automático para o navegador padrão |
| **Extração de Arquivos** | Nativa para `.zip` (`zipfile` do Python) e via `tar` nativo do Windows para `.7z` e `.rar` |
| **Seletor de Arquivos** | `tkinter` (incluso na instalação padrão do Python para Windows) |
| **Dependências `pip` / `npm`** | Nenhuma para usar o app; PyInstaller só para montar o zip de download |
| **Rede** | Opcional (busca automática de capas e sinopses, aviso e download de versão nova) |

### 2.2 Monolith Android (Companion App — `LauncherAndroid/`)
> O app Android é um projeto separado e **não faz parte desta pasta `Launcher/`**; esta seção descreve apenas seus requisitos.

| Requisito | Especificação |
| :--- | :--- |
| **Plataforma** | Android 8.0+ (Kotlin + Jetpack Compose + Material 3) |
| **Armazenamento** | Acesso a pasta raiz única configurada pelo usuário (auto-organizada por console) |
| **Execução** | Abertura direta de ROMs via *Intents* nativos para os emuladores instalados no aparelho |

---

## 3. Arquitetura de Ponta a Ponta

O Monolith Desktop opera no padrão **Local Web App Container**:

```mermaid
flowchart LR
    VBS["Monolith.vbs / Atalho"] --> LAUNCH["launch.pyw"]
    LAUNCH --> SRV["server.py (HTTP + Sessões)"]
    LAUNCH --> WIN["Edge / Chrome (--app --start-maximized)"]
    WIN <-->|"HTTP + JSON (/api/*)"| SRV
    SRV --> STORE["storage.py (Config, State, Caminhos)"]
    SRV --> SCAN["scanner.py (Scanner de ROMs)"]
    SRV --> INST["installer.py (Extrator & Instalador)"]
    SRV --> COVERS["covers.py (Capas + Wikipedia/Wikidata)"]
    SCAN --> BIOS["bios_check.py (BIOS, chaves e firmware)"]
    SRV --> SAVES["saves_media.py (Saves + Screenshots)"]
    INST --> PICKER["file_picker.py (Seletor Nativo)"]
    SCAN --> PRESETS["presets.py (Catálogo de Consoles)"]
    STORE --> FS["Arquivos/<Console>/(Jogos | Emulador | Screenshots | Backups)"]
    STORE --> DATA["Launcher/data/(config.json | state.json | covers/)"]
```

### 3.1 Grafo de Dependências (Sem Ciclos)
- **Backend Python**: `presets / covers / saves_media` → `storage` → `scanner` → `installer` → `server` → `launch.pyw`.
- **Frontend ES Modules (zero build step)**: `icons.js / sounds.js / boot.js` → `js/state.js` → `js/api.js` → módulos de tela (`sidebar.js`, `home.js`, `game-page.js`, `emulators-manage.js`, `stats.js`, `modals.js`), temas (`scene-16bit.js` → `stage-16bit.js` → `pages-16bit.js` → `start-16bit.js` → `theme-16bit.js`; `art-8bit.js` → `covers-8bit.js` → `stage-8bit.js` → `start-8bit.js` → `theme-8bit.js`; `hall-monolith.js` → `theme-monolith.js`; `scene-canais.js` → `stage-canais.js` → `wall-canais.js`, `channel-canais.js`, `pages-canais.js`, `start-canais.js` → `theme-canais.js`; os quatro usam `arrow-keys.js`, e o sorteio de cenário por gênero, `sceneryOf`, vem de `scene-16bit.js`) → `js/main.js` (orquestrador + registro `nav.*` para evitar importações circulares).
- **CSS em Cascata Ordenada**: `web/styles.css` importa os 10 módulos em `web/css/` na ordem exata de cascata; o `server.py` envia `Cache-Control: no-store` para `.html`, `.js`, `.css` e `.svg` (eliminando query strings `?v=` manuais).

### 3.2 Ciclo de Vida da Execução
1. **Inicialização silenciosa**: o usuário abre `Monolith.vbs` (ou o atalho gerado por `Criar Atalho.bat`), que dispara `pythonw launch.pyw` sem exibir janela de console (se `pythonw` não estiver no `PATH`, tenta `pyw`; se nenhum existir, exibe um aviso pedindo a instalação do Python 3).
2. **Servidor local inteligente (`launch.pyw`)**:
   - Consulta `GET /api/health` na porta configurada (`47821` por padrão).
   - Se já houver um servidor antigo de uma versão anterior do código (`codeMtime` desatualizado), envia `POST /api/shutdown` para reciclar o processo automaticamente.
   - Sobe um `ThreadingHTTPServer` em `127.0.0.1:<porta>` em thread daemon.
3. **Janela nativa em modo App (`--start-maximized`)**:
   - Localiza o Chrome (Arquivos de Programas ou `LocalAppData`) e, se não houver, o Edge, e abre com `--app=http://127.0.0.1:47821/`, `--user-data-dir=Launcher/data/app_profile`, `--start-maximized`, `--no-first-run`, `--no-default-browser-check`, `--disable-sync` e `--autoplay-policy=no-user-gesture-required` (permitindo que o acorde de abertura toque imediatamente).
   - **Sempre maximizado**: o Chrome reabre a janela de app no último tamanho salvo no perfil e ignora `--start-maximized`. Por isso o `launch.pyw` marca como maximizada a posição salva em `data/app_profile/Default/Preferences` antes de abrir (`force_saved_placement_maximized`) e, como garantia, localiza a janela (pelo processo ou pelo título "Monolith") e a maximiza via Win32 (`maximize_app_window`).
   - Utiliza os controles nativos da janela do Windows (`_ [] X`) mantendo a barra de tarefas visível embaixo sem bordas extras ou duplicação de botões.
   - **Fallback sem Chrome/Edge**: abre a URL no navegador padrão do sistema; nesse modo o servidor permanece ativo enquanto a página enviar `POST /api/ping` (heartbeat) e se encerra após 30s sem sinal.
4. **Encerramento limpo**:
   - Ao fechar a janela do Monolith (`×` nativo do Windows ou `Alt + F4`), o `launch.pyw` detecta o encerramento via `proc.wait()`, executa `flush_active_sessions()` (gravando o tempo de qualquer jogo ainda aberto) e desliga o `ThreadingHTTPServer` sem deixar processos órfãos.
   - Se o servidor já estava rodando (outra janela aberta) e o código não mudou, a nova janela apenas se conecta a ele, sem assumir o controle do seu ciclo de vida.

### 3.3 Versão Empacotada (`Monolith.exe`)
`tools/build_release.py` gera `dist/Monolith-<versão>-windows.zip` com o PyInstaller (pasta com `Monolith.exe`, `_internal-<versão>/` e `LEIA-ME.txt`), para quem não tem Python. O código é o mesmo; `storage.FROZEN` indica que está empacotado, e muda só isto:
- **Caminhos**: a interface vem de dentro do pacote (`RESOURCE_DIR/web`) e `data/` fica ao lado do `Monolith.exe`. A raiz dos caminhos relativos continua sendo a pasta acima, então extrair uma versão nova por cima preserva os dados.
- **Seletor de arquivos**: sem um Python separado, o `Monolith.exe` abre a si mesmo com `--picker` (`PICKER_COMMAND`).
- **Emuladores**: o empacotador faz o Windows procurar DLLs na pasta do app, e os programas abertos herdariam isso; `restore_child_environment` desfaz antes de qualquer jogo abrir.
- **Atualização**: `codeMtime` usa a data do `Monolith.exe`.
- **Conferência**: o script monta tudo em uma pasta temporária, só com o código, e não gera o zip se faltar arquivo da interface, se houver dado pessoal ou se algum arquivo (inclusive o código compactado no `.exe`) contiver caminhos do computador de quem gerou.

O número da versão fica em `APP_VERSION` (`storage.py`) e aparece nas propriedades do `.exe` e em `/api/health`. Nas duas versões do app (pelo código e empacotada), se a pasta não permitir gravação (como Arquivos de Programas), o app avisa e fecha.

### 3.4 Versão Nova: Aviso e Atualização
- **Consulta (`updates.py`)**: ao abrir, a janela pede `GET /api/update` e o servidor lê a última Release pública do repositório na API do GitHub, sem enviar nada do usuário. A resposta vale por 6 horas (5 minutos se falhar). Sem internet ou com resposta estranha, nada aparece.
- **Aviso (`js/update.js`)**: se a versão publicada for maior que `APP_VERSION`, uma janela aparece quando a tela está livre: depois da tela de início, sem outra janela aberta e sem jogo rodando. **Atualizar agora** instala (só na versão empacotada; pelo código, o botão é **Abrir página de download**); **Novidades** abre a página da Release no navegador padrão; **Pular versão** guarda `updateSkipped`; fechar com `Esc`, `✕` ou `B` deixa para a próxima abertura.
- **Aparência**: mostra a versão em uso, liga ou desliga a consulta (`updateCheck`) e, havendo versão nova, mantém o botão **Atualizar para a versão X** (ou **Baixar a versão X**, pelo código), mesmo que ela tenha sido pulada.
- **Instalação (`self_update.py`)**: só começa com o clique do usuário e nunca com um jogo, cópia ou backup em andamento.
  1. Baixa o zip, com progresso e **Cancelar**, e confere o tamanho e o SHA-256 publicados pelo GitHub. Sem esse SHA-256, o app só oferece a página de download.
  2. Extrai a versão nova ao lado da atual: cada versão tem a sua pasta `_internal-<versão>`, e o programa entra como `Monolith.new.exe`. Um zip com qualquer arquivo fora do esperado é recusado inteiro.
  3. Abre `Monolith.new.exe --finish-update <pid> <versão>`. Se ele não responder (antivírus, arquivo ruim), nada muda e o app continua aberto. Se responder, a janela fecha.
  4. O programa novo substitui o `Monolith.exe` com uma única troca de nome: se faltar luz, o que está lá é uma versão inteira, a antiga ou a nova. Depois abre o app e confere se ele responde com a versão, a página e a biblioteca.
  5. Se não abrir direito, a versão antiga volta com `config.json` e `state.json` como estavam, um aviso explica o que houve e aquela versão fica como pulada.
  6. O app que ficou aberto apaga as sobras (`clean_leftovers`).
- Os endereços da página e do download são montados com o repositório fixo no código. Da resposta do GitHub só valem o número da versão, o tamanho e o SHA-256.
- **Compatibilidade**: quem chama o `--finish-update` é sempre uma versão mais antiga. As próximas versões precisam manter esse argumento, o `ready.json` e o formato do zip.
- Tudo depende da Release: a tag precisa ter o formato `v1.2.3`, igual ao `APP_VERSION`, e o zip anexado precisa manter o nome gerado, `Monolith-1.2.3-windows.zip`.

---

## 4. Estrutura de Arquivos e Organização de Dados

### 4.1 Código do Launcher (`Launcher/`)

#### Backend Python
| Arquivo | Responsabilidade |
| :--- | :--- |
| `Monolith.vbs` | Inicializador silencioso sem janela de terminal (`pythonw`, com fallback para `pyw`) |
| `config.example.json` | Modelo mínimo de `config.json` (nome, porta `47821`, tela cheia padrão, `libraryRoot` e lista de consoles vazia) |
| `Criar Atalho.bat` | Gera atalho `.lnk` com ícone oficial do Monolith na Área de Trabalho / pasta raiz |
| `launch.pyw` | Orquestrador de startup: gerencia o servidor HTTP e a janela `--app --start-maximized` |
| `storage.py` | Caminhos portáveis, `config.json`, `state.json`, diretórios por console (`Screenshots/`, `Backups/`) e migração automática |
| `scanner.py` | Varredura de ROMs (`scan_console_games`), limpeza de títulos, IDs estáveis e montagem de `build_library` |
| `installer.py` | Diálogos nativos, extração `.zip`/`.7z`/`.rar`, detecção de console e instalação de jogos/emuladores |
| `server.py` | Servidor HTTP local (`127.0.0.1`), estado em memória (`APP`), rastreamento de sessões ao vivo, rotas REST e bloqueio de requisições de outros sites (`_request_rejection`) |
| `covers.py` | Motor de capas multi-provedor (`COVER_ENGINE_VERSION = 2`) e busca de sinopse, ano e gêneros (Wikipédia para achar o artigo, Wikidata para confirmar que é um jogo; `META_VERSION = 2`) |
| `bios_check.py` | Checagem de BIOS (PS1/DuckStation, PS2/PCSX2), chaves e firmware (Switch: família yuzu/Eden e Ryujinx) e firmware do PS3 (RPCS3), olhando onde cada emulador procura, e cópia segura quando o arquivo está em outro lugar do PC |
| `saves_media.py` | Detecção de pastas de saves e screenshots por emulador, compactação `.zip`, limite de 3 backups e restauração segura |
| `themes.py` | Registro dos temas e das cores de cada um, com validação e conversão das preferências salvas antes da separação entre tema e cor |
| `presets.py` | Catálogo de 14 presets prontos de consoles adicionais e detecção automática por extensão / manifesto / Title ID |
| `updates.py` | Consulta da última versão publicada no GitHub e comparação com `APP_VERSION` (seção 3.4) |
| `self_update.py` | Atualização da versão empacotada: download conferido, troca do programa e volta automática (seção 3.4) |
| `file_picker.py` | Processo isolado para seletores nativos do Windows (arquivos, imagens, pastas) |
| `tests/test_metadata_bios.py` | Testes offline da escolha de artigo (títulos, tipo de item, ano, gêneros, falha de rede) e da checagem de BIOS em pastas temporárias |
| `tests/test_smoke.py` | Suíte automatizada `unittest` (backend, temas e cores, backups máx. 3, screenshots, Hall da Fama, bloqueio de requisições de outros sites, integridade de ES Modules/CSS/SVG, zero emojis e portabilidade) |
| `assets/` | Ícone oficial: `monolith.svg` (vetor mestre), `monolith.png` (512 px) e `monolith.ico` (16 a 256 px, usado pelo atalho), todos gerados por `tools/render_icons.py` |
| `tools/render_icons.py` | Ferramenta de desenvolvimento (não usada pelo app) onde fica a geometria do ícone (`build_svg`, `FACET_HALF_WIDTH`): gera `assets/monolith.svg`, `monolith.png`, `monolith.ico`, `web/favicon.ico`, `web/icon.png` e `web/favicon.svg`; `--preview` gera só uma folha de prévia. Requer Chrome/Edge e Pillow |
| `tools/render_pixel_font.py` | Ferramenta de desenvolvimento (não usada pelo app): desenha a fonte pixel própria do tema Cartucho 16-bit, com acentos do português, e grava `web/fonts/`. Só biblioteca padrão |
| `tools/render_8bit_font.py` | O mesmo para a letra quadrada do tema Portátil 8-bit (`monolith-8bit.ttf`). Usa o gravador de TrueType do arquivo acima |
| `tools/render_round_font.py` | O mesmo para a letra redonda do tema Canais (`monolith-redonda-500.ttf` e `-700.ttf`) |
| `tools/build_release.py` | Ferramenta de desenvolvimento (não usada pelo app): monta e confere o zip de download com o `Monolith.exe` (seção 3.3). Requer PyInstaller |

#### Frontend Web (`Launcher/web/`)
| Arquivo | Responsabilidade |
| :--- | :--- |
| `index.html` | Shell principal, overlay da tela de início, barra superior, sidebar, modais e lightbox |
| `styles.css` | Ponto de entrada CSS que importa os 10 módulos ordenados em `web/css/` |
| `css/01-base-shell.css` | Tokens-base do tema Monolith e suas cores (`graphite`, `oled`, `steam`, `retro`), densidade de cards, topbar, sidebar e botões |
| `css/02-game-page.css` | Hero da Página do Jogo, galeria de screenshots/lightbox, painel de saves, HUD do controle e modal de Aparência |
| `css/03-library-lists.css` | Prateleiras da Home, cards de capa e tela Minhas Listas |
| `css/04-emulators-manage.css` | Abas Emuladores e Gerenciar, controles de capa e estados vazios |
| `css/05-modals-effects.css` | Modais gerais, toasts e motor visual do efeito 3D holográfico nas capas |
| `css/06-stats-hof-boot.css` | Estatísticas + Diário 3DS, Hall da Fama, ícones SVG e animação da Intro de Boot |
| `css/07-theme-16bit.css` | Tema **Cartucho 16-bit** completo, todo dentro de `:root[data-theme="16bit"]` (CSS aninhado), com as cores do tema no fim do arquivo; fora disso ficam só a fonte, o cartão do tema em Aparência e o que os outros temas escondem (`.only-16bit`, `.stats-key`, `.top-game-blocks`) |
| `css/08-theme-8bit.css` | Tema **Portátil 8-bit** completo, todo dentro de `:root[data-theme="8bit"]`: primeiro zera a aparência herdada, depois monta as telas com 4 tons. As cores ficam no fim do arquivo |
| `css/09-theme-monolith.css` | Tema **Monolith**, todo dentro de `:root[data-theme="monolith"]`: palco do salão, telas rearranjadas, capas sobre vidro, botões e diálogos. As cores do salão (`--hall-ground`, `--hall-haze`, `--hall-stone`) ficam no início |
| `css/10-theme-canais.css` | Tema **Canais** completo, todo dentro de `:root[data-theme="canais"]`: zera a aparência herdada, monta painel, parede, canal e as outras páginas, e termina com a tela de início e as cores |
| `fonts/` | Fontes próprias: `monolith-pixel-400.ttf` e `monolith-pixel-700.ttf` (16-bit, `tools/render_pixel_font.py`) e `monolith-8bit.ttf` (8-bit, `tools/render_8bit_font.py`), `monolith-redonda-500.ttf` e `monolith-redonda-700.ttf` (Canais, `tools/render_round_font.py`) |
| `icons.js` | Biblioteca própria de 31 ícones vetoriais geométricos em SVG (zero emojis) + `LEGACY_ICON_MAP`, que converte emojis/símbolos antigos salvos em `state.json` para as chaves vetoriais |
| `assets/` | Emblemas vetoriais dedicados (`emblem-trophy.svg`, `emblem-gamepad.svg`) |
| `favicon.ico`, `favicon.svg`, `icon.png` | Ícones da janela/aba do aplicativo, gerados por `tools/render_icons.py`; o `favicon.svg` (variante com a face de luz mais larga para 16 a 32 px) também é o ícone da barra superior |
| `sounds.js` | Sintetizador Web Audio API sem arquivos MP3 externos (perfis `Switch`, `PS5`, `Desligado` + acorde de boot), os sons do tema Cartucho 16-bit (com eco), os três canais do tema Portátil 8-bit (`CHIP_NOTES` melodia, `CHIP_BASS` grave, `CHIP_HITS` ruído), os tons do salão do tema Monolith (`HALL_TONES`) e os do tema Canais (`TV_TONES` notas, `TV_STATIC` chiado) |
| `boot.js` | Tela de início: quando aparece, o que a faz sair (clique, tecla ou controle) e o cache instantâneo em `localStorage`. Desenha a do tema Monolith (~2,5s; a animação fica em `css/06-stats-hof-boot.css`); os outros temas desenham a sua com `MonolithBoot.use(tema, { start, leave })` |
| `gamepad.js` | Navegação espacial 2D via Web Gamepad API com HUD discreto e atalhos de controle. Expõe `window.MonolithPad` para os temas de console usarem a mesma navegação nas setas do teclado; `MonolithPad.intercept` deixa uma tela (o mapa, a tela título) receber os comandos antes |
| `js/state.js` | Estado compartilhado (`state`), referências DOM (`els`), helpers de ícones e registro `nav` |
| `js/api.js` | Cliente HTTP (`apiGet`/`apiPost`), formatadores, toasts, renderização de capas/cards e ações de execução |
| `js/sidebar.js` | Árvore da barra lateral esquerda com reordenação drag-and-drop de grupos e jogos |
| `js/home.js` | Início da Biblioteca (prateleiras customizáveis com cores/ordem) e tela Minhas Listas |
| `js/game-page.js` | Página do Jogo completa (sinopse, notas, avaliação, capas, galeria/lightbox de prints e painel de saves) |
| `js/emulators-manage.js` | Abas Emuladores e Gerenciar Biblioteca (adicionar/remover jogos e consoles) |
| `js/stats.js` | Estatísticas, Diário estilo *3DS Activity Log*, Hall da Fama, sorteador de jogos e modal de zeramento |
| `js/theme-16bit.js` | Comportamento do tema Cartucho 16-bit: console no Início e na página do jogo, troca de cartuchos, JOGAR, baú, sorteio, transições e volta da tela de início. Parado nos outros temas |
| `js/pages-16bit.js` | Telas próprias do tema 16-bit: Mapa, fase das Estatísticas e Sala do tesouro |
| `js/start-16bit.js` | Tela de início do tema 16-bit: logotipo, viagem pelos cenários, entrada e saída |
| `js/stage-16bit.js` | Peças comuns do tema 16-bit: cores e rótulos tirados das capas, faixa de cenário animada, cartuchos em `<canvas>`, transições, faíscas e texto digitado |
| `js/scene-16bit.js` | Desenhos do tema 16-bit em pixels, sem DOM: cenários, horas do dia, cartucho, baú, cristal e tocha |
| `js/mascot-16bit.js` | Mascote do tema 16-bit (um cartucho vivo): corpo, rosto, braços, tênis e todas as poses |
| `js/theme-monolith.js` | Comportamento do tema Monolith: o que fica no salão em cada tela, Jogar, sorteio, jogo zerado e comandos. Parado nos outros temas |
| `js/hall-monolith.js` | O salão em 3D (`SlabHall`): monólitos, luz, reflexos e poeira em WebGL2 puro, sem bibliotecas |
| `js/arrow-keys.js` | Setas, `Enter` e `Esc` em todos os temas |
| `js/art-8bit.js` | Desenhos do tema Portátil 8-bit em 4 tons: cenários, horta, façanhas e letreiro |
| `js/mascot-8bit.js` | Mascote do tema Portátil 8-bit: corpo, rosto da caixa de texto e todas as poses |
| `js/covers-8bit.js` | Capas e medalhas em pixels do tema Portátil 8-bit, e a passagem dos tons para as cores |
| `js/stage-8bit.js` | Telas vivas do tema Portátil 8-bit: palco do Início, níveis, façanhas, horta, vitrine de medalhas, faixas das outras páginas e efeitos de tela cheia |
| `js/start-8bit.js` | Tela de início do tema Portátil 8-bit (quem decide quando ela aparece é o `boot.js`) |
| `js/theme-8bit.js` | Junta as peças do tema Portátil 8-bit: item escolhido, caixa de texto, ficha do jogo, transições, sorteio, teclado e tempo sem uso. Parado nos outros temas |
| `js/theme-canais.js` | Junta as peças do tema Canais: painel da frente, visor, linha do topo, guia, troca de páginas, sorteio e comandos. Parado nos outros temas |
| `js/wall-canais.js` | A parede de TVs: páginas, escolha do aparelho e chiado |
| `js/channel-canais.js` | Página do jogo do tema Canais: a TV que cresce até a tela cheia, o zapping, Jogar e zerar |
| `js/pages-canais.js` | Hall da Fama (vitrine de TVs) e Estatísticas (previsão do tempo) do tema Canais |
| `js/start-canais.js` | Tela de início do tema Canais: a TV na sala escura |
| `js/stage-canais.js` | Peças comuns do tema Canais: relógio único das animações, número dos canais, aparelhos e selos |
| `js/scene-canais.js` | Desenhos do tema Canais por código: cenários, chiado e céu da previsão |
| `js/modals.js` | Modais de List Picker, Editor de Listas, Integrar Emulador, Criar Console e Aparência |
| `js/update.js` | Aviso de versão nova, progresso da atualização e a opção em Aparência |
| `js/main.js` | Ponto de entrada (`<script type="module">`), navegação entre abas, tilt 3D, atalhos globais e heartbeat |

### 4.2 Separação entre Dados do Launcher e Biblioteca de Jogos
Todo conteúdo pessoal é mantido fora do controle de versão (`.gitignore` bloqueia `data/`, caches e executáveis):

```text
<Raiz>/
├── Launcher/
│   ├── ... (código versionável e portável)
│   └── data/                        # Ignorado pelo Git
│       ├── config.json              # Consoles, pastas, emuladores, porta, libraryRoot
│       ├── state.json               # Listas, tempo de jogo, sessões, notas, notas 1-5, Hall da Fama, layouts, preferências
│       ├── covers/                  # Cache local de capas baixadas ou enviadas (<gameId>.png/jpg/webp)
│       └── app_profile/             # Perfil isolado do navegador em modo App
└── Arquivos/                        # libraryRoot configurável pelo usuário
    └── <Console>/
        ├── Jogos/                   # ROMs / ISOs do console
        ├── <Pasta do Emulador>/     # Executável e arquivos do emulador
        ├── Screenshots/
        │   └── <Nome_do_Jogo>/      # Prints e banners personalizados do jogo
        └── Backups/
            └── <Nome_do_Jogo_ou_Console>/  # Até 3 backups .zip (+ 1 cópia pre_restore)
```

### 4.3 Estrutura de `config.json` e `state.json`

**`config.json`**: `appName`, `port` (padrão `47821`), `defaultFullscreen`, `libraryRoot` e `consoles[]`. Cada console guarda:

| Campo | Conteúdo |
| :--- | :--- |
| `id`, `name`, `shortName` | Identificação do console |
| `accent`, `gradient` | Cor de destaque e gradiente (2 cores) usados na interface |
| `folder` | Pasta de jogos (relativa à raiz quando possível, ex.: `Arquivos/<Console>/Jogos`) |
| `exe`, `emulatorName` | Executável do emulador vinculado e seu nome exibido (vazio = console pendente) |
| `args`, `fullscreenArgs` | Argumentos de execução normal e em tela cheia, com o marcador `{rom}` |
| `extensions` | Extensões de ROM aceitas |
| `libretroSystems`, `switchTitleIdLookup` | Dicas para o motor de capas |

**`state.json`**: `recent` (até 40 jogos), `playtime`, `sessions` (até 1000), `banners`, `gameMeta` (título personalizado, nota, anotações, zeramento etc.), `lists`, `homeLayout`, `sidebarLayout`, `settings`, `coverMisses` e `coverEngineVersion`.

Preferências em `settings` (com valores padrão):

| Chave | Padrão | Descrição |
| :--- | :--- | :--- |
| `fullscreen` | `defaultFullscreen` do config (`true`) | Iniciar jogos em tela cheia |
| `autoFetchCovers` | `true` | Buscar capas automaticamente |
| `autoBackupSaves` | `true` | Backup automático de saves ao fechar o jogo |
| `theme` | `monolith` | Tema do app: `monolith`, `16bit`, `8bit` ou `canais` (lista em `themes.py`) |
| `colors` | primeira cor de cada tema | Cor escolhida em cada tema, por exemplo `{"monolith": "graphite", "16bit": "steam"}`. Para mudar, `POST /api/settings` com `color`, que vale para o tema ativo |
| `cardSize` | `md` | Tamanho dos cards: `sm` (P), `md` (M) ou `lg` (G) |
| `uiSound` | `switch` | Perfil de som: `switch`, `ps5` ou `off` |
| `uiSoundVolume` | `0.45` | Volume dos sons (ajustável de 5% a 100%) |
| `cover3dEffect` | `true` | Efeito 3D e brilho holográfico nas capas (sem efeito nos temas `16bit`, `8bit` e `canais`) |
| `crtLines` | `false` | Linhas de TV sobre a tela (só no tema `16bit`) |
| `pixelCoversColor` | `false` | Todas as capas em pixels com cor, e não só a escolhida (só no tema `8bit`) |
| `bootIntro` | `true` | Tela de início ao abrir e após 3 minutos sem uso, em todos os temas. A antiga `titleScreen`, só do 16-bit, é convertida para esta ao carregar |
| `updateCheck` | `true` | Perguntar ao GitHub, ao abrir, se há versão nova |
| `updateSkipped` | vazio | Versão que o usuário escolheu pular, por exemplo `1.1.0` |

---

## 5. Funcionalidades Implementadas

### 5.1 Tela de Início
Cada tema tem a sua, com as mesmas regras (`boot.js`):
- Aparece ao abrir e espera "Aperte qualquer tecla": clique, tecla ou botão do controle entra, inclusive no meio da animação. Ao entrar, `boot.js` dispara `monolith:enter`, e o tema anima a chegada.
- Volta, sem som, após 3 minutos sem uso. A contagem não corre com jogo aberto, e ela não aparece com janela aberta ou campo de texto em foco.
- Uma única opção em *Aparência* (`bootIntro`), com cache imediato em `localStorage` (se desligada, não pisca nem por 1 frame), e o botão **Ver a tela de início**.

**Tema Monolith** (desenhada no próprio `boot.js`):
- Sequência de ~2,5s com o mesmo desenho do ícone:
  1. Sobre fundo radial escuro, o prisma em obsidiana desce enquanto seu reflexo sobe, e os dois se encontram no "piso espelhado" (com um brilho especular passando pelo topo).
  2. A face chanfrada da aresta da frente acende de cima para baixo (~0,95s, junto com o acorde harmônico grave sintetizado via Web Audio API), com a luz vazando suavemente para o topo e as laterais; a luz continua pelo reflexo e acende um brilho no ponto onde toca o chão, enquanto o halo de fundo se expande.
  3. O wordmark **MONOLITH** e uma linha luminosa se revelam.
- Animações restritas a `transform` e `opacity` na GPU.
- Depois fica esperando, no tom da cor escolhida; uma gota de luz desce pela fenda de tempos em tempos. Na entrada, a fenda vira uma linha da altura da tela, o escuro se abre para os dois lados e, 300 ms depois, os monólitos sobem.

**Tema Cartucho 16-bit** (`js/start-16bit.js`):
- O logotipo vem girando de longe sobre um campo de estrelas, bate com um clarão e um som grave, e o mundo do último jogo surge em blocos atrás dele. O "I" do nome é o próprio monólito, com a fenda acesa.
- O mascote atravessa os cenários da biblioteca, um a cada 9 s. O cartucho, o nome do jogo e o cenário aparecem embaixo, com o total de jogos e de cartuchos dourados.
- Na entrada o mascote pula, a tela fecha em círculo em volta dele e abre em volta do console, onde o cartucho encaixa. Na volta após 3 minutos, os losangos fecham o app e abrem na tela, sem o voo do logotipo.

**Tema Portátil 8-bit** (`js/start-8bit.js`):
- Ocupa só a tela do aparelho, com a moldura à vista. O logotipo desce como em um console sendo ligado e surge a cena: noite, monólito aceso, mascote, letreiro e uma linha com jogos, medalhas e nível. Ao apertar algo, o mascote corre para dentro da luz, o clarão toma a tela e o app abre em blocos. Na volta após 3 minutos, vem sem o logotipo.

**Tema Canais** (`js/start-canais.js`):
- Uma TV antiga em uma sala escura, com a hora no videocassete. Ela liga sozinha após 4,5 s e o nome do Monolith passeia pela tela, batendo nas bordas; no canto exato, comemora. Ao apertar algo, a câmera entra na TV, um clarão toma a tela e os aparelhos da parede ligam.

### 5.2 Biblioteca (Estilo Cliente Desktop)
- **Barra Lateral Esquerda fixa**:
  - Atalhos rápidos para **Início**, **Minhas Listas** e **Hall da Fama**, em lista vertical; o item atual (atalho ou jogo aberto) é marcado pela **aresta de luz** (traço vertical branco com brilho).
  - Busca instantânea com atalho de teclado `/`.
  - Alternância de agrupamento entre **Consoles** e **Listas**.
  - **Drag-and-drop completo**: arraste para reordenar grupos (consoles ou listas) e jogos dentro de cada grupo, persistido via `/api/sidebar-layout`.
  - Indicador pulsante em tempo real para jogos atualmente em execução.
- **Destaque do Início**: o jogo jogado por último, com console, última sessão, tempo total, **Jogar** e **Ver página do jogo**. Cada tema o mostra do seu jeito; no Monolith ele é o primeiro de uma fila de monólitos (veja 6.2).
- **Prateleiras Personalizáveis no Início**:
  - **Jogados recentemente** (até 8 últimos títulos com tempo relativo).
  - **Prateleiras de Listas Personalizadas** (Favoritos, Jogando Agora, Finalizados e qualquer lista criada pelo usuário).
  - **Todos os Jogos** com filtros por console e ordenação (`A–Z`, `Mais Recentes`, `Tempo de Jogo`, `Melhor Avaliados`, `Console`).
  - Cada prateleira pode ser reordenada via arrastar, recolhida/expandida e ter sua cor de destaque personalizada (`/api/home-layout`); a cor aparece só no traço ao lado do título (padrão: branco), e os controles de arrastar/cor surgem ao passar o mouse.
  - Filtros por console em chips arredondados monocromáticos (o ativo fica branco).
- **Cards de Colecionador**:
  - Só capa, título e uma linha de meta: ponto na cor do console + sigla + tempo relativo (prateleira de recentes) ou tempo jogado. O tamanho do arquivo fica na gaveta **Editar** da página do jogo.
  - Sobre a capa: nota em estrelas, selo dourado do Hall da Fama (incluindo contador de replays `2x`, `3x`...), indicadores de listas e status `JOGANDO`.
  - **Hover** (tema Monolith): a borda esquerda da capa acende como a aresta de luz do ícone e as outras capas da prateleira escurecem.
  - **Efeito 3D & Brilho Holográfico**: inclinação em perspectiva acompanhando o cursor + reflexo especular suave (ativável/desativável em *Aparência* via `cover3dEffect`).

### 5.3 Página Dedicada do Jogo
A página separa o que é para **ler e jogar** (sempre visível) do que é **gestão** (gaveta **Editar**).
- **Cabeçalho Cinematográfico**: banner de fundo personalizável (ou capa desfocada dinâmica), pôster com efeito 3D e reflexo no piso, etiquetas de console (com ponto na cor do console), ano de lançamento, gêneros e listas vinculadas, aviso laranja quando falta BIOS/chaves ao emulador do console, e o título grande.
- **Ações (dentro do cabeçalho)**:
  - Botão **JOGAR** (ou **Integrar emulador** se o console ainda estiver pendente), com checkbox sincronizado **Tela cheia** (padrão ligado) tanto na barra superior quanto na página do jogo.
  - **Listas**, **Marcar zerado / Hall da Fama**, avaliação de **1 a 5 estrelas** e, à direita, **Editar** (abre a gaveta).
  - Linha de telemetria: tempo jogado (atualizado ao vivo), última sessão e emulador vinculado.
- **Corpo de leitura** (seções sem caixas):
  - **Sobre o jogo**: sinopse, ano, gêneros e link da Wikipédia buscados automaticamente (veja 5.6.1), com **Atualizar**; sinopses longas aparecem recolhidas e expandem com um clique.
  - **Minhas anotações**: bloco de notas com salvamento automático (senhas, dicas, onde parou).
  - **Prints**: colagem direta com `Ctrl + V`, seleção de imagens do PC, importação automática das pastas de prints do emulador, visualização em Lightbox em tela cheia e definição de qualquer print como banner de fundo.
- **Gaveta "Editar"** (painel lateral à direita, fecha no **X**, clicando fora, com `Esc` ou `B` no controle; continua aberta se a própria página se redesenhar, por exemplo ao trocar a capa):
  - **Capa**: buscar opções (várias fontes), escolher do PC, salvar por URL e remover capa.
  - **Informações**: ano, gêneros (separados por vírgula) e sinopse editáveis à mão (**Salvar informações** marca o jogo como `metaManual` e a busca automática não o sobrescreve mais); campo **Veio o artigo errado? Indique o certo** aceita link ou título de um artigo da Wikipédia e preenche tudo a partir dele. **Atualizar** em *Sobre o jogo* volta para a busca automática.
  - **Arquivo e emulador**: arquivo, formato, tamanho, console e emulador, com **Abrir pasta**, **Abrir emulador**, **Trocar emulador** e **Renomear** (edita o título exibido, `customTitle`, direto no cabeçalho).
  - **Saves**: detecção automática de saves individuais (`.sav`, `.srm`, `.dsv`, Title ID de Switch, etc.) ou pastas de saves do emulador (Memory Cards de PS1/PS2, Dolphin, PPSSPP, etc.), toggle de **Auto-backup ao fechar**, backup manual em 1 clique, restauração com cópia de segurança automática (`pre_restore`), histórico limitado a **no máximo 3 backups** por jogo/console (e 1 `pre_restore`), e atalhos para abrir/redefinir pastas.

### 5.4 Estatísticas, Diário estilo *Nintendo 3DS Activity Log* e Hall da Fama
- **Painel de KPIs**: tempo total jogado, zerados (taxa de conclusão da biblioteca), sessões registradas (com média por sessão) e maior maratona registrada.
- **Diário de atividade (14 ou 30 dias)**: gráfico de barras diário com horas por dia e tooltip detalhado de sessões. Barras brancas em fade; a de hoje acende com brilho.
- **Ritmo por dia da semana**: distribuição de horas de domingo a sábado; o dia de pico acende em branco.
- **Jogos Mais Jogados & Tempo por Console**: ranking dos top 8 títulos e barras proporcionais por plataforma.
- **Histórico Cronológico de Sessões**: registra automaticamente `gameId`, `consoleId`, `startedAt`, `endedAt` e `durationSec` (até 1000 sessões) a cada execução.
- **Sortear jogo**: escolhe aleatoriamente um título (priorizando jogos ainda não zerados) e abre sua página.
- **Hall da Fama**:
  - Vitrine dedicada de clássicos zerados (acessível pela sidebar e pelas Estatísticas) com capas em 3D, selo dourado de conclusão, contador de replays, data, horas acumuladas, estrelas e veredito pessoal.
  - Modal próprio para registrar/editar data de conclusão, quantidade de vezes zerado (`1x` a `99x`) e frase final.

### 5.5 Aba Emuladores e Aba Gerenciar
- **Emuladores**: visão de todos os consoles instalados com extensões suportadas, status do executável, abertura direta de cada emulador, pastas rápidas e botão **Backup geral de saves** (faz backup de todos os consoles de uma vez dentro de `Arquivos/<Console>/Backups/`).
- **Checagem de BIOS** (`bios_check.py`, campo `bios` de cada console na biblioteca): para emuladores que não rodam jogos sem arquivos extras, o card mostra o estado (ponto branco = ok, laranja = falta) e o botão da pasta certa:
  - **PS1 (DuckStation)**: lê `settings.ini` (`[BIOS] SearchDirectory`) na pasta portátil ou em `%LOCALAPPDATA%\DuckStation`; aceita arquivos de 512 KB, 1 MB ou 4 MB.
  - **PS2 (PCSX2)**: lê `inis/PCSX2.ini` (`[Folders] Bios` e `[Filenames] BIOS`) na pasta portátil ou em `Documentos\PCSX2`; avisa também quando há BIOS na pasta, mas nenhuma selecionada.
  - **Switch (yuzu, Eden/Eglantine, suyu, sudachi, citron, torzu)**: `prod.keys` em `user/keys` (pasta `user` ao lado do `.exe` ou `%APPDATA%\<emulador>`) e firmware (`.nca`) em `nand/system/Contents/registered`, respeitando `nand_directory` do `qt-config.ini`. **Ryujinx**: `system/prod.keys` e `bis/system/Contents/registered`.
  - **PS3 (RPCS3)**: `dev_flash/vsh/module/vsh.self`.
  - Quando o arquivo existe em outro lugar (ao lado do emulador, na pasta do console ou em outro emulador de Switch já configurado), aparece **Copiar ... para a pasta certa** / **Copiar chaves e firmware do <emulador>**. O servidor refaz a checagem antes de copiar (a página só informa o console), só copia e nunca sobrescreve nem move nada.
- **Gerenciar Biblioteca**:
  - Alteração da pasta raiz (`libraryRoot`) e seletor de modo de transferência (**Mover** ou **Copiar**).
  - Adição rápida de jogos (arquivos soltos, arquivos compactados `.zip`/`.7z`/`.rar` com extração inteligente e limpeza de subpastas redundantes, ou pastas completas como `.cue` + `.bin` de PS1).
  - Detecção automática de console por extensão, playlist `.m3u` e Title ID de Switch.
  - **Integração de Emuladores**: seleciona `.zip`/`.7z` do emulador (extrai automaticamente e lista os `.exe` candidatos) ou escolhe `.exe` já extraído, com presets automáticos de argumentos de janela e tela cheia (`{rom}`, `-f`, `--fullscreen`, `-batch`, etc.).
  - Criação de novos consoles a partir de **14 presets prontos** (NDS, 3DS, GBC, GB, Wii U, Mega Drive, Master System, Dreamcast, Saturn, PS3, PS Vita, Xbox 360, Atari 2600, Arcade/MAME) ou consoles totalmente personalizados.

### 5.6 Motor de Capas (`covers.py`)
Busca em cascata com cache local, travas por jogo (`COVER_FETCH_LOCKS`) para evitar requisições duplicadas e controle de falhas (`coverMisses`):
1. **Tinfoil Media** (para Nintendo Switch via Title ID).
2. **GameTDB** (HQ / padrão / 3D para Wii, GameCube, DS, 3DS, Wii U, Switch, PS1/PS2/PS3/PSP).
3. **Libretro Thumbnails** (GitHub + CDN oficial com normalização inteligente de nomes e variações de região).
4. **Wikipedia REST/Query API**.

#### 5.6.1 Sinopse, ano e gêneros
- **Escolha do artigo** (`find_game_entity`): busca na Wikipédia em inglês (`"<título> video game"`, depois só o título) e em português, e confere cada resultado na **Wikidata**: só vale item que seja jogo (`P31` = jogo eletrônico, coletânea, remake ou expansão, ou que tenha plataforma `P400`); séries, consoles e homônimos são descartados. Entre os jogos, vence o título mais parecido (rótulos em inglês, português e `mul`, apelidos e nomes dos artigos, com `" - "` virando `": "` e sem tags como `(USA)`; o subtítulo também conta, com desconto, para coletâneas como *Super Mario Advance 2 - Super Mario World*), com bônus se a plataforma bater com o console. Abaixo de 0,62 de semelhança, nada é salvo: melhor sem sinopse do que com a errada.
- **Dados**: sinopse do artigo em português (ou inglês, se não houver), **ano** = data de lançamento mais antiga (`P577`), **gêneros** = `P136` traduzidos para rótulos curtos (Plataforma, Ação e aventura, RPG, Corrida...; no máximo 3), com o texto do artigo como reserva.
- **Limite da Wikimedia**: clientes anônimos têm cerca de 10 requisições por minuto somando todos os sites; `_wm_json` usa um balde de 8 fichas que repõe 9 por minuto, respeita `Retry-After` em 429/503 e lança `LookupUnavailable` em falha de rede, para que um problema de conexão nunca apague dados já salvos.
- **Atualização**: dados salvos com a busca antiga (`metaVersion` menor que `META_VERSION`) ficam `metaStale` e são refeitos ao abrir a página do jogo; uma tarefa em segundo plano (`metadata_refresh_worker`, ligada por `start_background_tasks` tanto no `launch.pyw` quanto no `run_server`) preenche aos poucos todos os jogos sem dados ou desatualizados, um por vez, e tenta de novo em 10 minutos se a Wikipédia estiver fora. Jogos editados à mão (`metaManual`) nunca são sobrescritos.

### 5.7 Controle (Gamepad) e Áudio de Navegação
- **Web Gamepad API (`gamepad.js`)**:
  - Ativa o loop `requestAnimationFrame` apenas quando há controle conectado (0% CPU desconectado).
  - Navegação espacial direcional (D-Pad e analógico esquerdo com repetição acelerada ao segurar). O foco anda primeiro dentro da mesma área (barra superior, barra lateral, página ou janela); para os lados, só na mesma linha. Só passa para outra área quando não há mais nada naquela direção, e só para um item já visível.
  - Mapeamento universal Xbox / PlayStation:
    - `A / ×` abre o item focado; `B / ○` volta, fecha o modal ou fecha a gaveta **Editar** (com a gaveta aberta, o foco fica preso dentro dela).
    - `X / □` inicia o jogo (na Página do Jogo); `Y / △` alterna a tela cheia da janela do Monolith.
    - `LB / RB` trocam as abas principais (ou navegam entre prints quando o Lightbox está aberto).
    - `Select / View` volta ao Início da Biblioteca; `Start / Menu` leva o foco ao botão **JOGAR**.
  - HUD discreto no rodapé exibido somente com controle ativo; anel de foco branco (não verde, que é reservado ao jogo em execução), ocultado automaticamente ao mexer o mouse.
- **Áudio Sintetizado (`sounds.js`)**:
  - 3 perfis: **Switch** (cliques táteis e pops), **PS5** (acordes vítreos suaves) e **Desligado**. No tema Portátil 8-bit, os dois primeiros viram som de console de bolso (onda quadrada, grave e ruído); o volume e **Desligado** continuam valendo. O tema Canais também tem sons próprios (cliques de botão, chiado e notas suaves), iguais nos dois perfis.
  - Controle de volume (`5%` a `100%`) e botão de teste no modal de Aparência.

---

## 6. Decisões Visuais e Design System

### 6.1 Identidade Monolith
- **Símbolo**: prisma de base quadrada em perspectiva isométrica, em obsidiana com fade para o preto, centralizado num quadrado arredondado grafite. A aresta da frente é chanfrada numa face estreita que emite luz branca: a luz nasce no topo (vazando suavemente para a face superior e as laterais), desce em fade e continua no reflexo do prisma sobre um piso espelhado. Sóbrio e atemporal, sem texto nem cor.
- **Fonte única**: a geometria do ícone fica em `tools/render_icons.py` (`build_svg`), que gera o `assets/monolith.svg` e todos os arquivos de ícone (PNG, ICO, favicons); o prisma da tela de início usa a mesma geometria. Tamanhos até 32 px usam uma face de luz mais larga para continuar visível.
- **Aresta de luz como linguagem da interface**: a face de luz do ícone vira o indicador de "onde estou" em todo o app: sublinhado da aba principal ativa, traço vertical no atalho/jogo ativo da sidebar, borda esquerda da capa no hover dos cards (e das capas em Gerenciar), borda esquerda dos cards de emulador e das linhas de ranking/sessões no hover, pilares do diário das Estatísticas, quina dos monólitos, borda da gaveta **Editar** e marcador dos avisos (toasts; vermelho em erros). Nos jogos zerados a aresta fica dourada. Nas abas e na sidebar ela desliza até o novo item.
- **Tipografia calma**: textos em caixa normal (sem maiúsculas forçadas) e pesos médios; títulos usam `Segoe UI Variable Display` (`--font-display`). O único texto todo em maiúsculas é o wordmark **MONOLITH**, espaçado.
- **Interface monocromática** (vale para todas as telas e modais): superfícies translúcidas brancas (`--surface`, `--surface-2`) no lugar de caixas com borda; botões secundários sem borda; o estado "ligado" de toggles, checkboxes, seleções (tema, executável, preset, lista) e controles segmentados é branco. Botões de confirmar em modais usam o botão primário branco.
- **Zero emojis na interface**: todos os indicadores, botões, títulos e ícones de listas utilizam um pacote próprio de **31 ícones vetoriais SVG** (`web/icons.js`) com traço uniforme (`stroke-width: 2`, cantos arredondados) que herdam `currentColor` e se adaptam a todos os temas, complementados por dois emblemas geométricos dedicados (`emblem-trophy.svg` em obsidiana/ouro metálico e `emblem-gamepad.svg` prismático).

### 6.2 Paleta e Temas (`styles.css`)
A aparência tem duas escolhas independentes, em tempo real, além de 3 escalas de cards (`P`, `M`, `G`):
- **Tema**: a forma do app (disposição, letra, materiais, animações). Vai em `data-theme` no `<html>`.
- **Cor**: a paleta dentro do tema. Vai em `data-color`. Cada tema tem a sua lista de cores e lembra a última escolhida.

A lista de temas e cores fica só em `themes.py`: ela valida o que o servidor aceita, vai em `/api/library` (`themes`) e monta os cartões da janela de Aparência. A primeira cor de cada tema é a padrão.

| Tema | Chave | Característica Visual |
| :--- | :--- | :--- |
| **Monolith** *(padrão)* | `monolith` | Salão escuro em 3D, com os jogos em monólitos de vidro que iluminam o ambiente com a cor da capa |
| **Cartucho 16-bit** | `16bit` | Console de 16 bits: carcaça de plástico, botões moldados, fonte pixel e capas em cartuchos (dourados nos jogos zerados) |
| **Portátil 8-bit** | `8bit` | Tela de console de bolso em 4 tons, com palco, mascote, níveis, horta de estatísticas e vitrine de medalhas |
| **Canais** | `canais` | Tema claro: uma parede de TVs, com cada jogo em um canal que tem cenário animado próprio |

Cores do Monolith e do Cartucho 16-bit:

| Cor | Chave | No Monolith | No Cartucho 16-bit |
| :--- | :--- | :--- | :--- |
| **Clássico claro** | `classic` | — | Carcaça cinza-clara e botões roxos *(padrão)* |
| **Grafite** | `graphite` | Quase preto neutro (`#0c0c0e`), sem tom azulado *(padrão)* | Carcaça grafite, cartuchos cinza-escuros, botões roxos |
| **Preto OLED** | `oled` | Preto absoluto com superfícies `#0b0b0d` | Área principal em preto absoluto, carcaça quase preta |
| **Azul Steam** | `steam` | Azul-petróleo (`#1b2838`) com brilho azul-celeste | Carcaça e cartuchos azul-petróleo, botões azuis |
| **Roxo arcade** | `retro` | Roxo profundo (`#15101f`) com toques de magenta | Carcaça e cartuchos roxos, botões magenta |

Cores do Portátil 8-bit, sempre com 4 tons e uma moldura:

| Cor | Chave | Tela e moldura |
| :--- | :--- | :--- |
| **Noite** | `night` | Verde-claro sobre verde quase preto, moldura escura *(padrão)* |
| **Verde clássico** | `green` | Verde-escuro sobre verde-oliva claro, moldura cinza; a única tela clara |
| **Cinza** | `gray` | Branco sobre preto, moldura grafite |
| **Âmbar** | `amber` | Âmbar sobre marrom quase preto, moldura marrom |

Cores do Canais:

| Cor | Chave | Característica |
| :--- | :--- | :--- |
| **Porcelana** | `porcelain` | Branco com azul-petróleo *(padrão)* |
| **Pêssego** | `peach` | Rosado claro com vermelho-tijolo |
| **Menta** | `mint` | Verde bem claro com verde-escuro |
| **Sala de noite** | `night` | A única escura: azul-noite com azul-claro |

No Cartucho 16-bit, cada cor só redefine a lista de papéis no início de `07-theme-16bit.css` (`--shell` carcaça, `--bay` área principal, `--cart` cartucho, `--accent` botões, e seus tons). O dourado dos zerados e as cores dos botões A, B, X e Y são iguais em todas.

#### Tema Monolith
- **Salão**: o topo do Início, a página do jogo, as Estatísticas e o Hall da Fama dividem um mesmo cenário 3D: um piso polido e monólitos do formato do ícone. A luz do ambiente e da quina vem da cor da capa em destaque; jogo zerado tem contorno dourado.
- **Monólitos**: têm todos o mesmo tamanho. A capa fica centralizada, na proporção original, e a sobra acima e abaixo vira vidro polido que reflete a própria capa e se desfaz nas cores dela. Jogo sem capa mostra o nome gravado.
- **Início**: fila com o último jogo na frente e até 9 jogos ao todo, completada com outros da biblioteca quando há poucos recentes. Setas, clique num monólito ou nas marcas trocam o da frente.
- **Página do jogo**: o monólito fica à direita e acompanha o mouse. Os textos ficam à esquerda; os dados e as últimas sessões, à direita. Um print definido como banner vira a parede do fundo do salão.
- **Estatísticas**: cada dia é um pilar de luz com a altura do tempo jogado; passar por ele mostra o tempo e os jogos.
- **Hall da Fama**: todos os jogos têm lugar, em ordem de console e depois alfabética. Os não zerados ficam com a capa borrada e um "?". Um jogo recém-zerado é revelado na primeira visita.
- **Trocas**: monólitos entram e saem pelo piso, e nada abaixo dele é desenhado. Início e página do jogo dividem os mesmos monólitos; as outras telas começam com o salão vazio e os seus sobem em sequência. Quem está escondido surge já no lugar, sem atravessar os outros.
- **Jogar**: o monólito vira de quina, a luz desce e abre uma porta até o jogo estar rodando. Corre em paralelo à abertura do emulador, sem atrasá-la.
- **Sortear jogo**: a fila corre e para no sorteado. **Zerar**: uma luz dourada sobe pelo monólito.
- **Desempenho**: metade dos quadros quando nada muda, e parado com um jogo aberto e o Monolith em segundo plano. Com *movimento reduzido* no Windows, não há animações.
- **Sem WebGL2**, ou se a placa de vídeo perder o cenário 3 vezes, as telas aparecem na forma simples, com o mesmo estilo.
- **Limites**: seletores `:has()` sobre os cards travam bibliotecas grandes (segundos por tela); use uma classe ligada no JS, como `lit-shelf-m`.

#### Tema Cartucho 16-bit
Assim como o Portátil 8-bit, muda a forma das telas, e não só as cores. As regras de 6.1 e 6.3 (aresta de luz, interface monocromática, verde só para jogo aberto) valem para o tema Monolith.
- **Console no topo**: o destaque do Início e o topo da página do jogo viram um console, com o cartucho no slot, uma luz de estado (*Cartucho pronto*, *Trocando*, *Ligando*, *Jogando*) e os botões sobre o plástico.
- **Mundos**: atrás do cartucho passa um cenário em camadas onde o mascote corre e pula; clicar no cenário também faz pular. O cenário sai do gênero e do título do jogo, com tons tirados da capa, e a hora do dia depende da cor do tema. Na página do jogo, o botão **Cenário** troca o mundo, e a escolha fica no `localStorage` (`monolith.scenes16`). Um print definido como banner vira o fundo padrão daquele jogo.
- **Mascote** (`mascot-16bit.js`): um cartucho vivo, com o rosto na etiqueta, luvas e tênis. A etiqueta usa a cor da capa do jogo em cena (`world.art`), e o plástico fica dourado se o jogo está zerado. Poses: `idle` (respira, olha em volta e acena), `run`, `jump`, `fall`, `land`, `cheer` (ao zerar um jogo e ao chegar a uma fase do Mapa), `sit` (no kart) e `badge` (ao lado do nome do app). Cada parte ganha seu contorno em `place()` antes da próxima.
- **Início**: clicar num cartucho o encaixa no console, e o lugar dele na prateleira fica vazio (*No console*). Clicar de novo, ou no cartucho encaixado, abre a página do jogo.
- **Página do jogo**: ficha em janelas de texto: História (escrita letra por letra na entrada), Minhas anotações, Partidas salvas, Status, Baú e Prints. Marcar como zerado pela primeira vez abre o baú e deixa o cartucho dourado.
- **JOGAR**: o cartucho sai, leva um sopro e volta, o mascote dispara e a tela fecha em círculo quando o jogo está mesmo rodando. Corre em paralelo à abertura do emulador, sem atrasá-la.
- **Sortear jogo** (também na barra lateral): uma roda de cartuchos gira e para no sorteado, que vai para o console.
- **Mapa** (só neste tema): cada console é uma ilha e cada jogo é uma fase: vermelha (não jogado), azul (jogado) ou dourada com bandeira (zerado). Consoles grandes ocupam várias ilhas, e bibliotecas grandes viram vários mapas ligados pelas pontas.
- **Estatísticas**: a atividade vira uma fase em que cada dia é uma torre de blocos; passar por um dia mostra o tempo e os jogos. As outras barras também usam blocos inteiros, com legenda de quanto vale cada um.
- **Hall da Fama**: vira a *Sala do tesouro*, com os zerados em pedestais e a frase final do jogo escolhido.
- **Listas, Emuladores e Gerenciar**: o título fica sobre uma faixa de cenário, e cartões, diálogos e painel lateral usam a mesma janela de texto.
- **Tela de início**: passeia pelos cenários da biblioteca (veja 5.1).
- **Teclado**: setas movem, `Enter` escolhe e `Esc` volta ao Início. No mapa, as setas e o direcional do controle andam entre as fases.
- **Desempenho**: as animações param com um jogo rodando e o Monolith em segundo plano, e o console não é redesenhado quando sai da tela.
- **Controle**: os comandos ficam numa barra no rodapé, com A, B, X e Y coloridos, só quando há controle.
- **Limites**: a fonte pixel só é usada em múltiplos de 8px, e textos longos continuam em Segoe UI. Os cartuchos têm tamanho fixo (`CARD_LABEL` em `theme-16bit.js`), para cada pixel desenhado ocupar pixels inteiros. Com *movimento reduzido* no Windows, não há animações. O tema não usa logos nem nomes de marcas.

#### Tema Portátil 8-bit
A janela é um console de bolso, e um mascote (um prisma de cachecol) vive dentro da tela.

- **4 tons**: tudo usa só `--c0` (fundo), `--c1`, `--c2` e `--c3` (texto). Cores de verdade só no jogo em destaque, no item escolhido, nas medalhas e na luz da bateria.
- **Desenhos por código**: `art-8bit.js` guarda um tom por pixel e desenha 12 cenários (o mesmo sorteio por gênero do tema 16-bit, `sceneryOf`), a horta, os ícones das façanhas e o letreiro. Os tons são papéis (0 é o fundo, 3 é a tinta), então a mesma arte serve para telas escuras e claras.
- **Capas em pixels**: `covers-8bit.js` reduz cada capa em um `<canvas>` sobre a imagem original, com pontilhado para caber nos 4 tons. A capa escolhida (mouse, teclado ou controle) se dissolve nas cores reais e volta ao sair. A opção **Capas sempre coloridas** em Aparência mantém todas com cor. Só são convertidas as capas perto de aparecer, para bibliotecas grandes abrirem rápido.
- **Moldura**: a luz da bateria fica acesa enquanto houver jogo aberto. Os comandos de teclado ficam embaixo e dão lugar aos do controle quando há um conectado.
- **Mascote** (`mascot-8bit.js`): prisma visto de canto, com o rosto na face larga, cachecol, luvas e botas. Poses de `drawHero`: `idle` (respira, olha em volta e acena), `run`, `jump`, `cheer`, `play` (joga em um portátil), `water` (rega a horta) e `sleep` (gorro e "z"). Usa a medalha no peito quando o jogo do palco ou do Hall está zerado. Uma linha da cor do fundo contorna a figura para ela não sumir no cenário. O rosto da caixa de texto é o `drawFace`.
- **Caixa de texto**: o rosto do mascote descreve o item escolhido (console, nível, tempo, última vez, zerado). Por isso os cards não têm nome embaixo.
- **Início**: o destaque é um palco com o cenário do jogo, o mascote e a capa. `←` e `→` (ou **Trocar jogo**) chamam os últimos 8 jogos jogados, completados com outros da biblioteca até 6. Com um jogo aberto, o mascote joga também; sem uso, ele dorme.
- **Níveis**: cada jogo e o jogador têm um nível pelo tempo jogado, `1 + √(minutos / 6)`, até 99 (`levelOf`). É só uma leitura do tempo já gravado, nada novo é salvo. Ao fechar um jogo que subiu de nível, a caixa de texto avisa, com som próprio.
- **Página do jogo**: `layoutGamePage` move os elementos já criados por `game-page.js` para uma ficha; nada é copiado, então os botões seguem com as mesmas funções. As 8 **façanhas** (`FEATS`) também vêm só de dados já salvos.
- **Estatísticas**: a atividade vira a **Horta dos dias**: cada dia é uma planta e cada folha vale o tempo escrito acima do gráfico. O mascote vai até o dia escolhido e rega. As demais barras continuam em blocos.
- **Hall da Fama**: vitrine com um lugar fixo para cada jogo, por console e depois por nome, sem separação. Os zerados são medalhas; os outros ficam com "?" e a capa irreconhecível. O lugar escolhido aparece grande no topo.
- **Efeitos**: ao zerar, uma tela cheia mostra a medalha caindo (4 s, ou até apertar algo). **Jogar** fecha a tela em espiral, em paralelo à abertura do emulador. A página nova surge tom por tom, exceto com mais de 300 capas. O sorteio passa capas e nomes até parar.
- **Relógio único**: tudo se mexe em passos de 110 ms (`startClock8`), só no que está visível, e para com a janela escondida ou com um jogo aberto em primeiro plano.
- **Limites**: a fonte só é usada em 16, 24, 32 e 48px, e textos longos continuam em Segoe UI. As cores das prateleiras não aparecem. Com *movimento reduzido* no Windows, não há animações.

#### Tema Canais
Cada jogo é um canal, e a página de um jogo é a TV dele em tela cheia.

- **Painel da frente**: a barra de abas fica embaixo, como o painel de um aparelho, com um visor que mostra o canal e o nome do item escolhido. O botão de energia chama a tela de início. A barra lateral vira a linha do topo; a árvore de consoles e listas abre no **Guia**.
- **Canais**: o número vem da ordem de consoles e jogos da barra lateral (`lineupTv`), então muda se ela for reordenada. Nada novo é salvo. Digitar o número escolhe o canal; número sem jogo mostra *Canal vazio*.
- **Parede**: aparelhos em páginas, com quantidade definida pela janela e pelo **Tamanho dos cards**. Só existem no documento a página atual e as vizinhas, para bibliotecas grandes custarem o mesmo. Setas, roda do mouse e `PageUp`/`PageDown` trocam a página.
- **Escolha e chiado**: ao escolher um aparelho, a imagem chia e o cenário começa a se mexer. Com o mouse, só depois de 90 ms parado sobre ele (`REST_MS`). Todo aparelho que deixa de ser o escolhido passa por `putOut`, que devolve a imagem parada e a capa; sem isso, o chiado fica preso.
- **Página do jogo**: o aparelho cresce até ocupar a tela, com a ficha no terço de baixo. As setas para os lados trocam de canal. Anotações e prints ficam ao rolar.
- **Zerados**: aparelho dourado com selo na parede e moldura dourada no canal. Zerar solta uma chuva dourada.
- **Jogar**: o canal vira um clarão com o nome do jogo, em paralelo à abertura do emulador. **Sortear jogo** passa por vários canais até parar.
- **Hall da Fama**: vitrine com uma TV para cada jogo, por console e depois por nome. Os não zerados mostram barras de cores e um "?".
- **Estatísticas**: previsão do tempo da semana, em que mais tempo jogado é mais sol. O tempo por console vira termômetros.
- **Relógio único**: um só `requestAnimationFrame` (`paintingTv`), que para com um jogo aberto e o Monolith em segundo plano. Com *movimento reduzido* no Windows, não há animações.
- **Limites**: não usa logos nem nomes de marcas no visual do tema. As prateleiras do Início dão lugar à parede; os jogos das listas ficam em **Minhas listas** e no Guia.

### 6.3 Cor Semântica e Microinterações
- **Ação Primária (Jogar)**: botão branco, o mais forte da tela. O verde (`#22c55e`) fica reservado ao jogo aberto (botão *Jogando*, ponto pulsante, selo `JOGANDO`); ações como abrir emulador, sortear jogo, backup e salvar usam botões neutros.
- **Acento por Console**: cada console possui cor e gradiente próprios, mostrados só em pontos pequenos (grupos da sidebar, linha de meta dos cards, etiqueta de console, títulos dos cards de emulador e das linhas de Gerenciar), no traço do bloco do emulador em Gerenciar, nas barras finas de "Tempo por console" e no fundo de reserva quando falta capa.
- **Avisos**: laranja (`#f59e0b`) para emulador pendente; vermelho para ações destrutivas (aparece no hover) e erros.
- **Hall da Fama**: acento dourado metálico (`#fbbf24` / `#f59e0b`) reservado exclusivamente para conquistas de jogos zerados e avaliações em estrelas (troféus, selo "Zerado", estrelas, contadores e a aresta dourada dos cards do Hall da Fama).
- **Barra Superior Enxuta**: utiliza o `_ [] X` nativo da janela maximizada do Windows (mantendo a barra de tarefas visível embaixo), deixando na barra do Monolith apenas o checkbox **Iniciar em Tela Cheia** (para os jogos), **Aparência** e **Atualizar**.

---

## 7. Referência Rápida da API Local (`server.py`)

Todas as rotas respondem localmente em `http://127.0.0.1:<porta>` em formato JSON (exceto arquivos estáticos e mídia binária).

Antes de qualquer rota, o servidor valida a origem da requisição (ver seção 8) e responde `403` com `{"ok": false, "error": ...}` quando ela não vem da própria janela do Monolith. Toda rota `POST` exige o cabeçalho `Content-Type: application/json`.

### 7.1 Rotas `GET`
| Rota | Descrição |
| :--- | :--- |
| `/api/health` | Status do servidor e `codeMtime` para detecção de atualização |
| `/api/update` | Versão em uso, a mais nova publicada, se há atualização, se dá para instalar, se o usuário pulou essa versão e o resultado da última atualização (uma vez só) |
| `/api/update/progress` | Etapa e porcentagem da atualização em andamento |
| `/api/library` | Snapshot completo da biblioteca (`?rescan=1` força nova varredura) |
| `/api/cover/<gameId>` | Serve a capa local ou dispara busca automática em segundo plano |
| `/api/screenshots/<gameId>/<fileName>` | Serve a screenshot diretamente da pasta `Arquivos/<Console>/Screenshots/<Jogo>/` |

### 7.2 Rotas `POST`
| Grupo | Rotas |
| :--- | :--- |
| **Ciclo de Vida** | `/api/ping`, `/api/shutdown`, `/api/update/open` (abre a página de download no navegador padrão), `/api/update/install`, `/api/update/cancel` |
| **Execução & Pastas** | `/api/launch/game`, `/api/launch/emulator`, `/api/open-folder` |
| **Listas & Layouts** | `/api/lists/create`, `/api/lists/update`, `/api/lists/delete`, `/api/lists/toggle-game`, `/api/home-layout`, `/api/sidebar-layout` |
| **Configurações** | `/api/settings`, `/api/settings/library-root` |
| **Capas & Metadados** | `/api/cover/upload`, `/api/cover/reset`, `/api/cover/search`, `/api/covers/retry-missing`, `/api/game/meta` (também `synopsis`, `releaseYear`, `genres`), `/api/game/fetch-info` (`force`, `article`) |
| **Gerenciamento** | `/api/install/pick`, `/api/install/execute`, `/api/install/quick-add`, `/api/console/create`, `/api/console/delete`, `/api/game/delete` |
| **Emuladores** | `/api/emulator/pick`, `/api/emulator/extract-archive`, `/api/emulator/link`, `/api/emulator/open-folder`, `/api/emulator/bios-open`, `/api/emulator/bios-fix` |
| **Screenshots** | `/api/screenshots/list`, `/api/screenshots/pick`, `/api/screenshots/upload`, `/api/screenshots/import-emu`, `/api/screenshots/delete`, `/api/screenshots/set-banner` |
| **Backups de Saves** | `/api/saves/info`, `/api/saves/backup`, `/api/saves/restore`, `/api/saves/delete-backup`, `/api/saves/pick-folder`, `/api/saves/open-folder` |

---

## 8. Segurança Local e Portabilidade

- **Escopo estrito de rede**: o servidor escuta exclusivamente em `127.0.0.1` (loopback local), inacessível pela rede externa.
- **Bloqueio de requisições de outros sites**: como qualquer página aberta em qualquer navegador do PC consegue enviar requisições para `127.0.0.1`, o `server.py` recusa com `403` (via `_request_rejection`, aplicado a todo `GET` e `POST`) quando:
  - o cabeçalho `Host` não é `127.0.0.1`, `localhost` ou `[::1]` na porta do app (bloqueia ataques de *DNS rebinding*);
  - o cabeçalho `Origin` aponta para outro site, outra porta ou `null`;
  - o navegador marca a requisição como vinda de outro site (`Sec-Fetch-Site` diferente de `same-origin` / `none`);
  - em rotas `POST`, o `Content-Type` não é `application/json` (o que força uma verificação CORS prévia que o servidor nunca aprova).

  Isso impede que um site malicioso vincule um executável arbitrário como emulador, inicie processos, apague jogos ou desligue o servidor. Clientes locais sem navegador (como o `launch.pyw`) continuam funcionando, pois não enviam `Origin`.
- **Proteção contra Path Traversal**: todas as rotas que leem ou apagam screenshots, backups ou extraem arquivos `.zip` validam o caminho resolvido (`Path.relative_to`) dentro dos diretórios autorizados.
- **Sem vazamento de dados pessoais**: configurações, histórico de sessões, capas em cache e perfil do navegador vivem exclusivamente em `Launcher/data/` (ignorado pelo `.gitignore`), enquanto ROMs, emuladores, screenshots e backups ficam isolados dentro da pasta configurada pelo usuário (`Arquivos/`).
- **Resiliência multi-disco**: ROMs armazenadas em unidades diferentes da pasta do launcher recebem fallback seguro de identificação sem erro de caminho relativo.

---

## 9. Guia Rápido de Manutenção e Testes

### Onde mexer em cada parte do app
| Objetivo | Arquivos principais |
| :--- | :--- |
| Nova configuração global (`settings`) | `storage.py` (`default_state`), `server.py` (`handle_settings`), `web/index.html`, `web/js/modals.js`, `web/js/api.js` |
| Novo campo de metadado por jogo | `scanner.py` (`build_library`), `server.py` (`handle_game_meta_update`), `web/js/game-page.js` |
| Nova tela ou aba principal | `web/index.html`, `web/js/<nova-tela>.js`, `web/js/main.js`, `web/css/` |
| Novo preset de console | `presets.py` (`CONSOLE_PRESETS` e `UNIQUE_EXT_TO_CONSOLE`) |
| Novo provedor de capas ou sinopse | `covers.py` |
| Escolha do artigo da Wikipédia, gêneros e ano | `covers.py` (`find_game_entity`, `WD_GAME_TYPES`, `CONSOLE_PLATFORM_LABELS`, `WD_GENRE_KEYWORDS`); ao mudar a regra, subir `META_VERSION` para refazer os dados antigos |
| Checagem de BIOS de um novo emulador | `bios_check.py` (`check_console` e uma função `check_<emulador>`), `web/js/emulators-manage.js` (`renderBiosStatus`) |
| Regra de detecção de saves ou prints | `saves_media.py` |
| Nova versão para download | Subir `APP_VERSION` em `storage.py` e rodar `python Launcher/tools/build_release.py`; o zip sai em `Launcher/dist/` (ignorado pelo Git) |
| Aviso e instalação de versão nova | `updates.py` (repositório e consulta), `self_update.py` (instalação), `web/js/update.js` e `web/index.html` (`#update-modal`) |
| Novo ícone vetorial da interface | `web/icons.js` (`ICONS`) |
| Ícone do aplicativo | Editar `build_svg` / `FACET_HALF_WIDTH` em `tools/render_icons.py` e rodar `python Launcher/tools/render_icons.py` (use `--preview` para conferir antes); se a geometria mudar, ajustar também o SVG da tela de início em `web/index.html` (`#boot-intro`) |
| Tela de início | Regras em `web/boot.js`. Monolith: `web/index.html` (`#boot-intro`) e `web/css/06-stats-hof-boot.css` (seção *MONOLITH BOOT INTRO*). Outros temas: `web/js/start-16bit.js`, `web/js/start-8bit.js` e `web/js/start-canais.js` |
| Nova rota da API | `server.py` (`do_GET` ou o dicionário `routes` em `do_POST`) e `web/js/api.js` (`apiGet` / `apiPost`) |
| Regras de acesso à API (origem, host, Content-Type) | `server.py` (`_request_rejection`, `_allowed_hosts`) |
| Tokens visuais (cores, superfícies, aresta de luz, fonte de títulos) | `web/css/01-base-shell.css` (`:root`: `--surface`, `--surface-2`, `--hair`, `--seam`, `--seam-h`, `--font-display`; cores do tema em `:root[data-theme="monolith"][data-color=...]`) |
| Tema Monolith | Visual em `web/css/09-theme-monolith.css`; telas e animações em `web/js/theme-monolith.js`; luz, vidro e reflexos nos shaders de `hall-monolith.js`. O tema move os elementos já prontos da página: mudou o Início, a página do jogo ou as Estatísticas? Conferir `layoutHome`, `layoutGame` e `layoutStats` |
| Tema Cartucho 16-bit | Visual em `web/css/07-theme-16bit.css`; telas e animações em `web/js/theme-16bit.js` e `pages-16bit.js`; desenhos em `scene-16bit.js`; letras em `tools/render_pixel_font.py`. O tema move os elementos já prontos da página: mudou o Início, a página do jogo ou as Estatísticas? Conferir `layoutHomeHero`, `layoutGamePage` e `layoutResults16` |
| Tema Portátil 8-bit | Visual em `web/css/08-theme-8bit.css`; telas em `web/js/stage-8bit.js`, desenhos em `web/js/art-8bit.js`, ligação em `web/js/theme-8bit.js`; letras em `tools/render_8bit_font.py`. Tela ou botão novo sai sem estilo por causa do reset no início do CSS: dar um estilo a ele ali. Mudou a página do jogo? Conferir `layoutGamePage` |
| Tema Canais | Visual em `web/css/10-theme-canais.css`; ligação em `web/js/theme-canais.js` (`mount` é chamado a cada tela nova), telas em `wall-`, `channel-` e `pages-canais.js`, desenhos em `scene-canais.js`; letras em `tools/render_round_font.py`. O CSS começa com um reset: tela ou botão novo precisa de estilo ali. Mudou a página do jogo? Conferir `layoutChannelTv` |
| Animação de tema ao jogar ou sortear | Incluir a função em `nav.launchEffects` ou `nav.rouletteEffects` (`js/state.js`); cada uma confere se o seu tema está ativo |
| Nova cor de um tema | Entrada em `themes.py` e bloco `:root[data-theme="..."][data-color="..."]` no CSS do tema. O cartão em Aparência aparece sozinho |
| Novo tema | Entrada em `themes.py` e um arquivo `web/css/0N-theme-<id>.css` com tudo dentro de `:root[data-theme="<id>"]`, importado em `web/styles.css`; o desenho do cartão fica em `.theme-preview[data-preview="<id>"]` |
| Destaque "Continuar jogando" do Início | `web/js/home.js` (`renderContinueHero`) e `web/css/03-library-lists.css` (seção *HOME: "CONTINUAR JOGANDO" HERO*) |
| Gaveta "Editar" da página do jogo | `web/js/game-page.js` (`setGameDrawerOpen` / `closeGameDrawer`, IDs `gp-drawer*`), `web/css/02-game-page.css`, `web/js/main.js` (`Esc`) e `web/gamepad.js` (botão `B` e foco) |

### Como validar alterações (Suíte Automatizada)
A partir da raiz do projeto, execute:

```powershell
python -m unittest discover -s Launcher/tests -v
```

A suíte (40 testes) executa em poucos segundos em diretórios temporários isolados (sem tocar seus dados reais) e valida:
- Gravação de sessões, tempo de jogo, Hall da Fama e preferências (`bootIntro`, `cover3dEffect`, `theme`, `colors`, `crtLines`, `pixelCoversColor`), conversão das preferências antigas, e toda cor de cada tema aceita pelo servidor e com CSS próprio.
- Persistência de listas com chaves de ícones vetoriais.
- Upload/banner/exclusão de screenshots por console (`Arquivos/<Console>/Screenshots/<Jogo>/`).
- Backups por console com limite automático de **3 arquivos**, restauração e exclusão.
- Rota de encerramento do servidor (`/api/shutdown`).
- Aviso de versão nova sem rede: comparação de números, respostas inválidas, falta de internet, opção desligada, versão pulada e endereços fixos da página e do download.
- Atualização em pasta temporária: download que não confere, zip com arquivos inesperados, troca do programa, volta da versão antiga com as configurações, limpeza das sobras e recusa com jogo ou tarefa em andamento.
- Caminhos e versão do app empacotado, seletor de arquivos com acentos no caminho e abertura do emulador quando o Windows recusa separá-lo do grupo de processos.
- Bloqueio de requisições de outros sites: `Origin` externo ou `null`, porta errada, `Host` falso, `Sec-Fetch-Site: cross-site` e `Content-Type` diferente de JSON recebem `403` sem alterar `config.json` nem desligar o servidor; requisições da própria janela continuam aceitas.
- Escolha do artigo da Wikipédia sem rede (títulos de ROM, séries descartadas, ano mais antigo, gêneros, falha de conexão não apaga dados) e checagem de BIOS do DuckStation, PCSX2 e da família yuzu em pastas temporárias, incluindo a cópia.
- MIME types corretos para `.svg`, `.js` e `.ttf`, arquivos citados no CSS existentes, integridade de HTML/SVG/CSS, validação cruzada de `import`/`export` dos ES Modules em `web/js/`, ausência total de emojis pictóricos e ausência de caminhos pessoais fixos.

