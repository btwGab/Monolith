# Monolith

<p align="center">
  <img src="assets/monolith.png" width="112" alt="Monolith" />
</p>

Cliente desktop portátil para organizar sua coleção de consoles, emuladores, jogos, screenshots e backups de saves numa interface escura, onde os jogos são monólitos de vidro que iluminam a tela com a cor da capa.  
**Zero dependências externas** — usa apenas Python 3 (biblioteca padrão) + interface HTML/CSS/JS local aberta em modo aplicativo (Chrome/Edge).

## Recursos
- **Biblioteca personalizável:** destaque **Continuar jogando** com o último jogo; barra lateral com busca (`/`) e agrupamento por consoles ou listas, tudo reordenável por drag-and-drop; prateleiras recolhíveis e com cor customizável (**Jogados recentemente**, suas listas personalizadas e **Todos os jogos** com filtros e ordenação).
- **Página do Jogo:** topo cinematográfico com a capa refletida; sinopse, ano e gêneros automáticos (Wikipédia PT-BR/EN, conferidos na Wikidata para não pegar o artigo do console ou da série) e editáveis à mão, avaliação 1–5 estrelas, anotações pessoais com auto-save e galeria de prints (com banner personalizado). Capa, arquivo, emulador, renomear e backup/restauração de saves (máx. 3 backups por jogo, auto-backup ao fechar) ficam na gaveta **Editar**.
- **Estatísticas e Hall da Fama:** tempo de jogo rastreado automaticamente, diário de atividade de 14/30 dias, ranking de jogos e consoles, sorteador de jogos e vitrine dos jogos zerados.
- **Temas, densidade e sons:** 4 temas (*Monolith*, um salão em 3D com os jogos em monólitos de vidro; *Cartucho 16-bit*, em que o app vira um console com cartuchos, mundos animados, mapa dos jogos e sala do tesouro; *Portátil 8-bit*, uma tela de bolso em 4 tons com palco, mascote, níveis por tempo de jogo e vitrine de medalhas; e *Canais*, uma parede clara de TVs em que cada jogo é um canal animado), cada um com suas cores, cards `P / M / G`, tela de início e efeitos sonoros estilo console (*Switch* / *PS5*) sintetizados via Web Audio API.
- **Navegação por controle (Gamepad):** controle o app inteiro pelo gamepad (Xbox/PS/Switch) com 0% de CPU quando desconectado.
- **Checagem de BIOS:** a aba Emuladores avisa quando falta a BIOS do PS1/PS2, as chaves e o firmware do Switch ou o firmware do PS3, mostra a pasta onde o emulador procura e copia o arquivo para lá se ele já estiver em outro lugar do PC.
- **Gerenciador integrado:** adicione jogos (com extração inteligente de `.zip`/`.7z`/`.rar`), remova com segurança para a Lixeira, troque emuladores ou crie novos consoles a partir de 14 presets.
- **Capas automáticas multi-fonte:** Tinfoil, GameTDB, Libretro Thumbnails e Wikipédia, além de upload local ou URL.
- **Atualização com um clique:** ao abrir, o app consulta a página de Releases e avisa se houver versão nova, sem enviar nenhum dado seu. **Atualizar agora** baixa, confere, troca e abre de novo; se a nova não abrir direito, a antiga volta sozinha. Dá para desligar em **Aparência**.
- **Seguro por padrão:** servidor acessível só pelo próprio PC (`127.0.0.1`) e que recusa requisições vindas de outros sites abertos no navegador.

## Requisitos
- Windows 10/11
- [Python 3.10+](https://www.python.org/downloads/) (com `pythonw` ou `pyw` no PATH), só para rodar pelo código; a versão com `Monolith.exe` já traz o Python dentro
- Google Chrome ou Microsoft Edge (para abrir em janela dedicada sem barras do navegador; sem eles, o app abre no navegador padrão)

## Como usar (100% portátil)

### Baixar pronto (sem instalar o Python)
1. Na página de [Releases](../../releases/latest), baixe `Monolith-<versão>-windows.zip`.
2. Extraia o zip inteiro para uma pasta sua (como Documentos) e abra **`Monolith.exe`**. Se o Windows avisar que protegeu o computador, clique em **Mais informações** e **Executar assim mesmo**: o programa não tem assinatura digital paga.
3. Quando sair versão nova, clique em **Atualizar agora** no aviso. Quem está na 1.1.0 ou anterior precisa atualizar à mão uma vez: feche o Monolith e extraia a versão nova por cima. Não apague a pasta `data/`, onde ficam suas configurações e horas de jogo.

### Pelo código
1. Clone ou baixe este repositório em qualquer pasta do seu PC.
2. Dê um duplo clique em **`Monolith.vbs`** (ou rode `Criar Atalho.bat` para gerar um atalho **`Monolith.lnk`** com o ícone oficial).
3. Na aba **GERENCIAR**, escolha a pasta raiz da sua biblioteca (ou use a pasta padrão) e clique em **`+ Criar Emulador`** para configurar seus consoles e jogos.

## Estrutura do projeto
Todo o código fica isolado dentro da pasta `Launcher/`:
- `Monolith.vbs` — inicializador portátil (sem janela de terminal)
- `Criar Atalho.bat` — gera o atalho `Monolith.lnk` com o ícone oficial
- `launch.pyw` — inicia o servidor local e abre a janela em modo app
- `server.py` — servidor HTTP local, rastreamento de tempo de jogo e rotas da API
- `storage.py` — caminhos portáveis, `config.json`, `state.json` e pastas por console
- `scanner.py` — varredura de ROMs e montagem da biblioteca
- `installer.py` — extração de arquivos compactados e instalação de jogos/emuladores
- `covers.py` — buscador de capas e metadados multi-fonte
- `saves_media.py` — screenshots e backup/restauração de saves
- `themes.py` — temas do app e cores de cada um
- `updates.py` — aviso de versão nova (última Release do GitHub)
- `self_update.py` — botão Atualizar agora da versão com `Monolith.exe`
- `presets.py` — catálogo de consoles e perfis de emuladores
- `file_picker.py` — seletor nativo do Windows
- `config.example.json` — modelo mínimo de configuração
- `tests/` — suíte automatizada (`unittest`)
- `web/` — frontend sem etapa de build:
  - `index.html`, `styles.css` (importa os módulos de `css/`)
  - `js/` — módulos da interface (`main.js`, `api.js`, `state.js`, `sidebar.js`, `home.js`, `game-page.js`, `emulators-manage.js`, `stats.js`, `modals.js`, `update.js`, `theme-16bit.js`, `pages-16bit.js`, `stage-16bit.js`, `scene-16bit.js`, `mascot-16bit.js`, `start-16bit.js`, `theme-8bit.js`, `stage-8bit.js`, `mascot-8bit.js`, `covers-8bit.js`, `art-8bit.js`, `start-8bit.js`, `theme-monolith.js`, `hall-monolith.js`, `theme-canais.js`, `wall-canais.js`, `channel-canais.js`, `pages-canais.js`, `start-canais.js`, `stage-canais.js`, `scene-canais.js`, `arrow-keys.js`)
  - `icons.js`, `sounds.js`, `boot.js`, `gamepad.js` — ícones SVG, sons, tela de início e navegação por controle
  - `assets/`, `icon.png`, `favicon.ico`, `favicon.svg` — emblemas e ícones da janela
- `assets/` — ícone oficial (`monolith.svg`, `monolith.png` e `monolith.ico`)
- `tools/render_icons.py` — ferramenta de desenvolvimento onde fica o desenho do ícone; gera todos os arquivos de ícone (requer Chrome/Edge e Pillow)
- `tools/build_release.py` — monta o zip de download com o `Monolith.exe` em `dist/` (requer PyInstaller)
- `data/` *(ignorado pelo Git)* — `config.json`, `state.json`, cache de capas e perfil do app

ROMs, emuladores, screenshots e backups de saves ficam na pasta da biblioteca (`Arquivos/<Console>/` por padrão), fora do `Launcher/`.

## Testes
A partir da pasta acima de `Launcher/`:

```powershell
python -m unittest discover -s Launcher/tests -v
```

## Gerar o zip de download
Suba `APP_VERSION` em `storage.py` e rode, na mesma pasta dos testes:

```powershell
python Launcher/tools/build_release.py
```

O zip sai em `Launcher/dist/`. Anexe esse arquivo a uma Release do GitHub com a tag da mesma versão (como `v1.1.0`), e não mude o nome do zip, porque é por eles que o app avisa e atualiza quem já usa; não compacte a pasta `Launcher/` à mão, porque ela contém seus dados pessoais em `data/`.

A documentação técnica completa está em [`ESPECIFICACAO.md`](ESPECIFICACAO.md).
