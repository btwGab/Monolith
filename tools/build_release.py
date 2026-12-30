"""Build the download for people without Python: dist/Monolith-<version>-windows.zip.

Usage: python tools/build_release.py   (needs PyInstaller; the app itself never uses this file)

The zip holds Monolith.exe, its files and LEIA-ME.txt. Everything is built in a temporary folder
from the source files only, so the personal data/ folder never gets near it, and the result is
checked before the zip is written.
"""
import hashlib
import marshal
import re
import subprocess
import sys
import tempfile
import zipfile
from pathlib import Path

LAUNCHER_DIR = Path(__file__).resolve().parent.parent
DIST_DIR = LAUNCHER_DIR / "dist"

README_TXT = """Monolith {version}

COMO ABRIR
1. Extraia o zip inteiro para uma pasta sua, como Documentos.
   Não abra o programa de dentro do zip e não use a pasta Arquivos de Programas.
2. Abra Monolith.exe.
3. Na aba Gerenciar, escolha a pasta da sua biblioteca e clique em Criar Emulador.

O Windows pode avisar que protegeu o computador, porque o programa não tem assinatura digital
paga. Se você baixou da página oficial, clique em Mais informações e em Executar assim mesmo.

Precisa do Windows 10 ou 11 e do Google Chrome ou do Microsoft Edge.
O Monolith não vem com jogos, emuladores nem BIOS.

COMO ATUALIZAR
Quando sair versão nova, o Monolith avisa: clique em Atualizar agora.
Se preferir fazer à mão, feche o Monolith e extraia a versão nova por cima da antiga, na mesma pasta.
NÃO apague a pasta data: é nela que ficam suas configurações, horas de jogo e listas,
e também os jogos, se você não escolheu outra pasta para a biblioteca.
"""

VERSION_INFO = """VSVersionInfo(
  ffi=FixedFileInfo(filevers={numbers}, prodvers={numbers}, mask=0x3f, flags=0x0, OS=0x40004,
                    fileType=0x1, subtype=0x0, date=(0, 0)),
  kids=[
    StringFileInfo([StringTable('041604B0', [
      StringStruct('FileDescription', 'Monolith'),
      StringStruct('FileVersion', '{version}'),
      StringStruct('InternalName', 'Monolith'),
      StringStruct('OriginalFilename', 'Monolith.exe'),
      StringStruct('ProductName', 'Monolith'),
      StringStruct('ProductVersion', '{version}')])]),
    VarFileInfo([VarStruct('Translation', [1046, 1200])])
  ]
)
"""


def read_version() -> str:
    text = (LAUNCHER_DIR / "storage.py").read_text(encoding="utf-8")
    found = re.search(r'^APP_VERSION = "(\d+\.\d+\.\d+)"', text, re.M)
    if not found:
        sys.exit("APP_VERSION não encontrado em storage.py (formato esperado: 1.0.0).")
    return found.group(1)


def run_pyinstaller(tmp: Path, version: str) -> Path:
    numbers = tuple(int(n) for n in version.split(".")) + (0,)
    version_file = tmp / "version_info.txt"
    version_file.write_text(VERSION_INFO.format(numbers=numbers, version=version), encoding="utf-8")
    subprocess.run(
        [
            sys.executable, "-m", "PyInstaller", str(LAUNCHER_DIR / "launch.pyw"),
            "--name", "Monolith", "--onedir", "--windowed", "--noconfirm", "--clean", "--noupx",
            "--contents-directory", f"_internal-{version}",
            "--log-level", "WARN",
            "--icon", str(LAUNCHER_DIR / "assets" / "monolith.ico"),
            "--version-file", str(version_file),
            "--add-data", f"{LAUNCHER_DIR / 'web'}:web",
            "--paths", str(LAUNCHER_DIR),
            "--distpath", str(tmp / "out"), "--workpath", str(tmp / "work"), "--specpath", str(tmp),
        ],
        check=True,
        cwd=tmp,
    )
    app_dir = tmp / "out" / "Monolith"
    (app_dir / "LEIA-ME.txt").write_text(README_TXT.format(version=version), encoding="utf-8-sig", newline="\r\n")
    return app_dir


def packed_code(exe: Path):
    """Yield (name, bytes) for the code stored inside the .exe, which is compressed there."""
    from PyInstaller.archive.readers import CArchiveReader

    archive = CArchiveReader(str(exe))
    for name in archive.toc:
        if name.lower().endswith(".pyz"):
            modules = archive.open_embedded_archive(name)
            for module in modules.toc:
                code = modules.extract(module)
                if code is not None:
                    yield f"{exe.name}:{module}", marshal.dumps(code)
        else:
            yield f"{exe.name}:{name}", archive.extract(name)


def find_problems(app_dir: Path, version: str) -> list[str]:
    problems = []
    # Each version has a folder of its own, and self_update.py refuses a zip with anything else.
    expected = {"Monolith.exe", "LEIA-ME.txt", f"_internal-{version}"}
    found = {p.name for p in app_dir.iterdir()}
    if found != expected:
        problems.append(f"arquivos inesperados na raiz do pacote: {sorted(found ^ expected)}")
    source_web = {p.relative_to(LAUNCHER_DIR / "web") for p in (LAUNCHER_DIR / "web").rglob("*") if p.is_file()}
    packed_web = app_dir / f"_internal-{version}" / "web"
    for rel in sorted(source_web):
        if not (packed_web / rel).is_file():
            problems.append(f"falta web/{rel.as_posix()}")

    secrets = set()
    for folder in (Path.home(), LAUNCHER_DIR):
        for text in (str(folder), folder.as_posix(), str(folder).replace("\\", "\\\\")):
            secrets.add(text.lower())
    needles = [s.encode(enc) for s in secrets for enc in ("utf-8", "utf-16-le")]

    def blobs():
        for path in app_dir.rglob("*"):
            if path.is_file():
                yield path.relative_to(app_dir).as_posix(), path.read_bytes()
        yield from packed_code(app_dir / "Monolith.exe")

    for name, blob in blobs():
        low = blob.lower()
        if any(needle in low for needle in needles):
            problems.append(f"caminho deste computador dentro de {name}")
    for name in ("data", "config.json", "state.json", "app_profile"):
        if any(app_dir.rglob(name)):
            problems.append(f"dado pessoal no pacote: {name}")
    return problems


def write_zip(app_dir: Path, version: str) -> Path:
    DIST_DIR.mkdir(exist_ok=True)
    target = DIST_DIR / f"Monolith-{version}-windows.zip"
    partial = target.with_suffix(".tmp")
    with zipfile.ZipFile(partial, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for path in sorted(app_dir.rglob("*")):
            if path.is_file():
                zf.write(path, Path("Monolith") / path.relative_to(app_dir))
    partial.replace(target)
    return target


def main():
    version = read_version()
    with tempfile.TemporaryDirectory(prefix="monolith-build-") as tmp:
        app_dir = run_pyinstaller(Path(tmp).resolve(), version)
        problems = find_problems(app_dir, version)
        if problems:
            sys.exit("Zip não criado:\n- " + "\n- ".join(problems))
        target = write_zip(app_dir, version)
    print(f"Pronto: {target.relative_to(LAUNCHER_DIR)} ({target.stat().st_size / 1048576:.1f} MB)")
    print(f"SHA-256: {hashlib.sha256(target.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    main()
