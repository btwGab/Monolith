"""Native Windows file/folder dialog helper run as a clean one-shot subprocess."""
import json
import sys
import tkinter as tk
from tkinter import filedialog


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "files"
    title = sys.argv[2] if len(sys.argv) > 2 else "Selecionar"

    root = tk.Tk()
    root.withdraw()
    root.attributes("-topmost", True)
    root.update()

    paths = []
    if mode == "files":
        res = filedialog.askopenfilenames(
            parent=root,
            title=title,
            filetypes=[
                (
                    "Jogos e Compactados",
                    "*.rom *.iso *.bin *.cue *.chd *.cso *.rvz *.wbfs *.gcm *.gcz *.nsp *.xci *.nsz *.gba *.gb *.gbc *.nes *.sfc *.smc *.z64 *.n64 *.v64 *.nds *.3ds *.cci *.cia *.md *.gen *.sms *.gdi *.cdi *.m3u *.pbp *.wua *.wux *.zip *.7z *.rar",
                ),
                ("Todos os arquivos", "*.*"),
            ],
        )
        paths = list(res) if res else []
    elif mode == "folder":
        res = filedialog.askdirectory(parent=root, title=title)
        if res:
            paths = [res]
    elif mode == "emu_archive":
        res = filedialog.askopenfilename(
            parent=root,
            title=title,
            filetypes=[
                ("Arquivos compactados", "*.zip *.7z *.rar"),
                ("Todos os arquivos", "*.*"),
            ],
        )
        if res:
            paths = [res]
    elif mode == "emu_exe":
        res = filedialog.askopenfilename(
            parent=root,
            title=title,
            filetypes=[
                ("Executável do Emulador", "*.exe"),
                ("Todos os arquivos", "*.*"),
            ],
        )
        if res:
            paths = [res]
    elif mode == "images":
        res = filedialog.askopenfilenames(
            parent=root,
            title=title,
            filetypes=[
                ("Imagens (Screenshots)", "*.png *.jpg *.jpeg *.webp"),
                ("Todos os arquivos", "*.*"),
            ],
        )
        paths = list(res) if res else []
    elif mode == "json":
        res = filedialog.askopenfilename(
            parent=root,
            title=title,
            filetypes=[
                ("Credenciais JSON (Google Cloud)", "*.json"),
                ("Todos os arquivos", "*.*"),
            ],
        )
        if res:
            paths = [res]

    root.destroy()
    # Plain ASCII on purpose: a pipe uses the Windows code page, which breaks accented folders.
    print(json.dumps({"paths": paths}))


if __name__ == "__main__":
    main()
