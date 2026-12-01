# Monolith

<p align="center">
  <img src="assets/monolith.png" width="112" alt="Monolith" />
</p>

Cliente desktop portátil para organizar sua coleção de consoles, emuladores, jogos, screenshots e backups de saves em uma interface limpa e moderna.  
**Zero dependências externas** — usa apenas Python 3 (biblioteca padrão) + interface HTML/CSS/JS local aberta em modo aplicativo (Chrome/Edge).

## Recursos
- **Biblioteca personalizável:** prateleiras recolhíveis, reordenáveis por drag-and-drop e com cor customizável (**Jogados Recentemente**, suas listas personalizadas e **Todos os Jogos** com filtros e ordenação).
- **Página do Jogo rica:** sinopse, ano e gêneros automáticos (Wikipédia PT-BR/EN), avaliação 1–5 estrelas, anotações pessoais com auto-save, renomeação de título, galeria de screenshots (com banner personalizado) e backup/restauração de saves com 1 clique.
- **Temas, densidade e sons:** 4 temas (*Grafite Neutro*, *OLED Preto Puro*, *Azul Steam*, *Retrô Arcade*), cards `P / M / G` e efeitos sonoros estilo console (*Switch* / *PS5*) sintetizados via Web Audio API.
- **Navegação por controle (Gamepad):** controle o app inteiro pelo gamepad (Xbox/PS/Switch) com 0% de CPU quando desconectado.
- **Gerenciador integrado:** adicione jogos (com extração inteligente de `.zip`/`.7z`/`.rar`), remova com segurança para a Lixeira, troque emuladores ou crie novos consoles a partir de 14+ presets.
- **Capas automáticas multi-fonte:** Tinfoil, GameTDB, Libretro Thumbnails e Wikipédia, além de upload local ou URL.

## Requisitos
- Windows 10/11
- [Python 3.10+](https://www.python.org/downloads/) (com `pythonw` no PATH)
- Google Chrome ou Microsoft Edge (para abrir em janela dedicada sem barras do navegador)

## Como usar (100% portátil)
1. Clone ou baixe este repositório em qualquer pasta do seu PC.
2. Dê um duplo clique em **`Monolith.vbs`** (ou rode `Criar Atalho.bat` para gerar um atalho **`Monolith.lnk`** com o ícone oficial).
3. Na aba **GERENCIAR**, escolha a pasta raiz da sua biblioteca (ou use a pasta padrão) e clique em **`+ Criar Emulador`** para configurar seus consoles e jogos.

## Estrutura do projeto
Todo o código fica isolado dentro da pasta `Launcher/`:
- `Monolith.vbs` — inicializador portátil (sem janela de terminal)
- `launch.pyw` — inicia o servidor local e abre a janela em modo app
- `server.py` — servidor HTTP local, scanner de jogos e APIs
- `covers.py` — buscador de capas e metadados multi-fonte
- `saves_media.py` — screenshots e backup/restauração de saves
- `presets.py` — catálogo de consoles e perfis de emuladores
- `file_picker.py` — seletor nativo do Windows
- `web/` — frontend (`index.html`, `styles.css`, `app.js`, `gamepad.js`, `sounds.js`, `icon.png`, `favicon.svg`)
- `assets/` — ícones oficiais (`monolith.ico`, `monolith.png`)
- `data/` *(ignorado pelo Git)* — `config.json`, `state.json`, cache de capas, screenshots, backups e perfil do app
