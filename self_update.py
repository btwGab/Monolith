"""Monolith self-update, only for the packaged app (Monolith.exe).

Every release keeps its files in a folder with its own version (_internal-1.2.0), so the new one is
unpacked beside the one in use and nothing that is running gets touched. The steps:

1. The running app downloads the zip, checks it against the SHA-256 published by GitHub, and unpacks
   the new folder plus Monolith.new.exe.
2. It opens Monolith.new.exe --finish-update. Only when that program answers (so the new version does
   run on this computer) the app closes its window and exits.
3. Monolith.new.exe replaces Monolith.exe, a single rename: at any moment the program there is either
   the whole old version or the whole new one. Then it opens it and checks that it works. If it does
   not, the old program and the settings come back.
4. The app that ends up open deletes the leftovers (clean_leftovers).

A later release must keep understanding "--finish-update <pid> <version>" and the ready file, because
the version that calls it is always an older one.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import zipfile
from pathlib import Path

from storage import APP_VERSION, CONFIG_PATH, DATA_DIR, FROZEN, LAUNCHER_DIR, RESOURCE_DIR, STATE_PATH

MAIN_EXE = LAUNCHER_DIR / "Monolith.exe"
NEW_EXE = LAUNCHER_DIR / "Monolith.new.exe"
OLD_EXE = LAUNCHER_DIR / "Monolith.old.exe"
SWAP_EXE = LAUNCHER_DIR / "Monolith.swap.exe"
README = "LEIA-ME.txt"
WORK_DIR = DATA_DIR / "update"
READY_PATH = WORK_DIR / "ready.json"
RESULT_PATH = DATA_DIR / "update-result.json"
MAX_UNPACKED = 1024 * 1024 * 1024

BUSY_MESSAGE = "Tem um jogo ou uma tarefa em andamento. Termine e clique em Atualizar agora de novo."


class UpdateError(Exception):
    """The message is shown to the user."""


class Cancelled(Exception):
    pass


# Set by launch.pyw: closes the window, which ends the program.
close_app = None

_FILES = threading.Lock()  # held by whoever is touching the update files
_JOB_LOCK = threading.Lock()
_job = {"phase": "idle", "percent": 0, "version": "", "error": ""}
_cancel = threading.Event()


def installable(package: dict | None) -> bool:
    return bool(FROZEN and os.name == "nt" and close_app and package)


def job() -> dict:
    with _JOB_LOCK:
        return dict(_job)


def _set(**values) -> None:
    with _JOB_LOCK:
        _job.update(values)


def working() -> bool:
    return job()["phase"] in ("downloading", "installing", "restarting")


def cancel() -> None:
    _cancel.set()


def start(package: dict, version: str, is_busy) -> None:
    if is_busy():
        raise UpdateError(BUSY_MESSAGE)
    with _JOB_LOCK:
        if _job["phase"] in ("downloading", "installing", "restarting"):
            return
        _job.update(phase="downloading", percent=0, version=version, error="")
    _cancel.clear()
    threading.Thread(target=_run, args=(package, version, is_busy), name="self-update", daemon=True).start()


def _run(package: dict, version: str, is_busy) -> None:
    helper = None
    done = False
    try:
        with _FILES:
            remove_leftovers()
            WORK_DIR.mkdir(parents=True, exist_ok=True)
            archive = WORK_DIR / "package.zip"
            download(package, archive)
            _set(phase="installing", percent=100)
            unpack(archive, version)
            archive.unlink()
            if _cancel.is_set():
                raise Cancelled
            helper = open_helper(version)
            if is_busy():
                raise UpdateError(BUSY_MESSAGE)
            _set(phase="restarting")
            done = True
        time.sleep(1.5)  # time for the window to say what is about to happen
        close_app()
    except Cancelled:
        _set(phase="idle")
    except UpdateError as err:
        _set(phase="error", error=str(err))
    except OSError:
        _set(phase="error", error="Não deu para gravar os arquivos da versão nova. Veja se há espaço no disco.")
    except Exception:
        _set(phase="error", error="A atualização falhou. Nada mudou no seu Monolith.")
    if not done:
        if helper:
            helper.kill()
            helper.wait(10)
        with _FILES:
            remove_leftovers()


# --- Step 1: download and unpack ---------------------------------------------


def download(package: dict, target: Path) -> None:
    request = urllib.request.Request(package["url"], headers={"User-Agent": "MonolithLauncher"})
    digest = hashlib.sha256()
    size, got = package["size"], 0
    try:
        with urllib.request.urlopen(request, timeout=20) as resp:
            with open(target, "wb") as out:
                while True:
                    if _cancel.is_set():
                        raise Cancelled
                    chunk = resp.read(65536)
                    if not chunk:
                        break
                    got += len(chunk)
                    if got > size:
                        break
                    try:
                        out.write(chunk)
                    except OSError as err:
                        raise UpdateError("Não deu para gravar o download. Veja se há espaço no disco.") from err
                    digest.update(chunk)
                    _set(percent=min(99, got * 100 // size))
    except (Cancelled, UpdateError):
        raise
    except Exception as err:  # http.client errors are not OSError
        raise UpdateError("O download parou no meio. Confira a internet e tente de novo.") from err
    if got < size:
        raise UpdateError("O download parou no meio. Confira a internet e tente de novo.")
    if got > size or digest.hexdigest() != package["sha256"]:
        raise UpdateError("O arquivo baixado não bate com o publicado e foi descartado. Tente de novo.")


def unpack(archive: Path, version: str) -> None:
    """Only the files a release has, each to its fixed place. Anything else refuses the whole zip."""
    folder = f"_internal-{version}"
    if (LAUNCHER_DIR / folder) == RESOURCE_DIR:
        raise UpdateError("Esta versão já está em uso.")
    odd = UpdateError("O pacote da versão nova veio diferente do esperado. Baixe pela página de download.")
    targets = {}
    try:
        with zipfile.ZipFile(archive) as zf:
            members = [m for m in zf.infolist() if not m.is_dir()]
            if sum(m.file_size for m in members) > MAX_UNPACKED:
                raise odd
            for member in members:
                parts = member.filename.split("/")
                unsafe = any(p in ("", ".", "..") or re.search(r'[\\:*?"<>|]', p) for p in parts)
                if unsafe or parts[0] != "Monolith":
                    raise odd
                if parts[1:] == ["Monolith.exe"]:
                    targets[NEW_EXE] = member
                elif parts[1:] == [README]:
                    targets[WORK_DIR / README] = member
                elif len(parts) > 2 and parts[1] == folder:
                    targets[LAUNCHER_DIR.joinpath(*parts[1:])] = member
                else:
                    raise odd
            if NEW_EXE not in targets or LAUNCHER_DIR / folder / "web" / "index.html" not in targets:
                raise odd
            for target, member in targets.items():
                target.parent.mkdir(parents=True, exist_ok=True)
                with zf.open(member) as src, open(target, "wb") as out:
                    shutil.copyfileobj(src, out)
    except zipfile.BadZipFile as err:
        raise odd from err


# --- Step 2: the new program proves it runs ----------------------------------


def _open_program(*args: str) -> subprocess.Popen:
    # A packaged program tells its children they belong to it; these are programs of their own.
    env = {**os.environ, "PYINSTALLER_RESET_ENVIRONMENT": "1"}
    return subprocess.Popen(list(args), cwd=str(LAUNCHER_DIR), env=env, close_fds=True)


def open_helper(version: str, timeout: float = 60.0) -> subprocess.Popen:
    READY_PATH.unlink(missing_ok=True)
    refused = "O Windows ou o antivírus não deixou a versão nova abrir. Nada mudou no seu Monolith."
    try:
        helper = _open_program(str(NEW_EXE), "--finish-update", str(os.getpid()), version)
    except OSError as err:
        raise UpdateError(refused) from err
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline and helper.poll() is None:
        if (read_json(READY_PATH) or {}).get("version") == version:
            return helper
        time.sleep(0.1)
    helper.kill()
    helper.wait(10)
    raise UpdateError(refused)


# --- Step 3: runs inside Monolith.new.exe ------------------------------------


def finish(args: list[str]) -> int:
    pid, version = int(args[0]), args[1]
    if version != APP_VERSION:
        return 2
    old_app = _process_handle(pid)
    write_json(READY_PATH, {"version": version})
    if old_app and not _wait_exit(old_app, 90):
        return 3  # still open: leave everything as it was

    kept = {}
    for path in (CONFIG_PATH, STATE_PATH):
        if path.exists():
            kept[path] = path.read_bytes()
    write_json(RESULT_PATH, {"version": version})
    try:
        shutil.copy2(MAIN_EXE, OLD_EXE)
        put_program(NEW_EXE)
    except OSError:
        _open_program(str(MAIN_EXE))  # nothing was replaced: open the old version again
        return 4
    try:
        shutil.copy2(WORK_DIR / README, LAUNCHER_DIR / README)
    except OSError:
        pass

    app = _open_program(str(MAIN_EXE))
    if opened_well(app, version):
        return 0

    _kill_tree(app)
    put_program(OLD_EXE)
    for path, content in kept.items():
        tmp = path.with_suffix(".tmp")
        tmp.write_bytes(content)
        tmp.replace(path)
    write_json(RESULT_PATH, {"version": version})
    _open_program(str(MAIN_EXE))
    return 5


def put_program(source: Path, tries: int = 60) -> None:
    """Make source the Monolith.exe. An antivirus may hold the file for a moment, so insist."""
    shutil.copy2(source, SWAP_EXE)
    for left in range(tries, 0, -1):
        try:
            os.replace(SWAP_EXE, MAIN_EXE)
            return
        except OSError:
            if left == 1:
                raise
            time.sleep(0.5)


def opened_well(app: subprocess.Popen, version: str, timeout: float = 120.0) -> bool:
    """True when the new app answers with its version, its page and the library."""
    port = int((read_json(CONFIG_PATH) or {}).get("port", 47821))
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        try:
            if json.loads(_get(port, "/api/health", 2)).get("version") == version:
                return b"<html" in _get(port, "/", 10) and "games" in json.loads(_get(port, "/api/library", 60))
        except Exception:
            pass
        if app.poll() is not None:
            return app.returncode == 0  # opened and already closed by the user
        time.sleep(0.2)
    return False


def _get(port: int, path: str, timeout: float) -> bytes:
    with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=timeout) as resp:
        return resp.read()


def _process_handle(pid: int):
    import ctypes

    kernel32 = ctypes.WinDLL("kernel32")
    kernel32.OpenProcess.restype = ctypes.c_void_p
    return kernel32.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE


def _wait_exit(handle, seconds: float) -> bool:
    import ctypes

    kernel32 = ctypes.WinDLL("kernel32")
    return kernel32.WaitForSingleObject(ctypes.c_void_p(handle), int(seconds * 1000)) == 0


def _kill_tree(proc: subprocess.Popen) -> None:
    """The app and the window it opened."""
    if proc.poll() is None:
        subprocess.run(
            ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
            capture_output=True,
            creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        )
        try:
            proc.wait(15)
        except subprocess.TimeoutExpired:
            proc.kill()


# --- Step 4: leftovers and result --------------------------------------------


def remove_leftovers() -> bool:
    """Delete what earlier updates left. False while Monolith.new.exe is still working: until it
    exits, the old version has to stay there in case it must come back."""
    if not FROZEN or Path(sys.executable).name.lower() != MAIN_EXE.name.lower():
        return True
    try:
        NEW_EXE.unlink(missing_ok=True)
    except OSError:
        return False
    for exe in (OLD_EXE, SWAP_EXE):
        try:
            exe.unlink(missing_ok=True)
        except OSError:
            pass
    for folder in LAUNCHER_DIR.glob("_internal*"):
        ours = re.fullmatch(r"_internal(-\d+\.\d+\.\d+)?", folder.name)
        if ours and folder.is_dir() and folder.resolve() != RESOURCE_DIR.resolve():
            shutil.rmtree(folder, ignore_errors=True)
    shutil.rmtree(WORK_DIR, ignore_errors=True)
    return True


def clean_leftovers(first_wait: float = 10.0) -> None:
    """Background task of every start."""
    time.sleep(first_wait)
    for _ in range(40):
        if working():
            return  # a new update cleans before it starts
        with _FILES:
            if working() or remove_leftovers():
                return
        time.sleep(5)


def take_result() -> dict | None:
    """What the last update did, told only once: this version is the new one, or the old came back."""
    result = read_json(RESULT_PATH)
    if not result:
        return None
    RESULT_PATH.unlink(missing_ok=True)
    version = str(result.get("version", ""))
    return {"version": version, "ok": version == APP_VERSION}


def read_json(path: Path) -> dict | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def write_json(path: Path, data: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data), encoding="utf-8")
    tmp.replace(path)
