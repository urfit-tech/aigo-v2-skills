"""
check_update.py — aigo-v2-skills 更新檢查（零相依、多安裝感知）

比對本機技能版本與兩個來源，落後就同步：
  1. GitHub 上 `urfit-tech/aigo-v2-skills` main 的 `VERSION`
  2. 本機 `aigo` CLI 內嵌的技能版本（`aigo skills show aigo` 的 frontmatter
     `metadata.version`）——CLI 由部署的 `/cli/latest` 決定，所以這是平台要求的最低版本

本檔有兩個位置，內容完全相同（`scripts/sync_shared.py` 負責複製、CI 檢查一致）：
  - `<repo>/scripts/check_update.py`
  - `<repo>/skills/<name>/scripts/check_update.py`（單獨安裝一個技能時也能跑）

設計約束（改動前先讀）：
- 零相依：只用標準函式庫。SessionStart hook 會在任何專案裡跑。
- 永不阻斷：網路失敗、逾時、格式異常都 exit 0。已是最新版就沒有輸出；
  連不到 GitHub、完全沒有檢查到時印一行，讓 agent 分得出「不用更新」與「沒有檢查到」。
- 每則訊息都回答三件事：現在是什麼狀態、能不能先繼續、要更新的話做什麼。
- 節流管網路：遠端 VERSION 3 小時抓一次；本機與遠端的比對每次都做。
  同一份安裝對同一個遠端版本同步失敗後，3 小時內不重試。
- 多安裝註冊表：每次執行把自己登記進狀態檔，發現新版時一次處理所有落後的安裝。
- 依安裝方式決定動作：
    copy   單獨複製的技能目錄（npx skills）→ 從 main 壓縮檔鏡像覆蓋該技能目錄
    git    整個 repo 的 git clone → 工作區乾淨且在 main 時 `git pull --ff-only`；
           有本地修改、不在 main、或本機版本高於遠端（開發用副本）只提示不動
    bundle 整個 repo 但沒有 .git（plugin 快取等）→ 只提示，由安裝它的工具更新
- 公開網址抓不到時（例如 repo 被改回私有）改用 `gh api`（要先 `gh auth login`）。
- 與舊版 AI GO 的 builder skill 分開：狀態檔在 `~/.aigo-v2-skills/`，不碰 `~/.aigo/`。

用法：
    python scripts/check_update.py               # 檢查；落後就同步；已是最新版就沒有輸出
    python scripts/check_update.py --force       # 忽略節流
    python scripts/check_update.py --json        # 機器可讀
    python scripts/check_update.py --check-only  # 只報告不同步（維護者、CI 用）
"""

from __future__ import annotations

import argparse
import io
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.request
import zipfile
from pathlib import Path

REPO = "urfit-tech/aigo-v2-skills"
BRANCH = "main"
REMOTE_VERSION_URL = os.environ.get(
    "AIGO_V2_SKILLS_VERSION_URL", f"https://raw.githubusercontent.com/{REPO}/{BRANCH}/VERSION"
)
REMOTE_ARCHIVE_URL = os.environ.get(
    "AIGO_V2_SKILLS_ARCHIVE_URL", f"https://github.com/{REPO}/archive/refs/heads/{BRANCH}.zip"
)
USE_GH = os.environ.get("AIGO_V2_SKILLS_NO_GH", "") != "1"
STATE_FILE = Path(
    os.environ.get("AIGO_V2_SKILLS_STATE_FILE", str(Path.home() / ".aigo-v2-skills" / "update_check.json"))
)
THROTTLE_SECONDS = 3 * 60 * 60
HTTP_TIMEOUT = 5.0
PRESERVE_NAMES = {".git", ".venv", ".aigo", ".claude", ".env", "__pycache__"}
VERSION_RE = re.compile(r"^\d+(\.\d+){1,3}$")

HERE = Path(__file__).resolve().parent.parent


# === 版本 ===

def parse_version(text: str) -> tuple:
    return tuple(int(part) for part in text.strip().split("."))


def is_newer(candidate: str, current: str) -> bool:
    try:
        return parse_version(candidate) > parse_version(current)
    except ValueError:
        return False


def read_version(directory: Path) -> str | None:
    try:
        text = (directory / "VERSION").read_text(encoding="utf-8").strip()
    except OSError:
        return None
    return text if VERSION_RE.match(text) else None


def frontmatter_version(markdown: str) -> str | None:
    """取 SKILL.md frontmatter 裡 metadata.version 的值。"""
    if not markdown.startswith("---"):
        return None
    end = markdown.find("\n---", 3)
    if end < 0:
        return None
    match = re.search(r'^\s+version:\s*"?([0-9.]+)"?\s*$', markdown[:end], re.MULTILINE)
    return match.group(1) if match else None


# === 安裝單位 ===

def resolve_unit(start: Path = HERE) -> dict:
    """
    回傳 {"path", "kind", "skill"}。start 是本腳本的上兩層：repo 根目錄或單一技能目錄。
    技能目錄若其實在整個 repo 裡（git clone 後用連結掛載），單位是 repo。
    """
    start = start.resolve()
    if (start / "skills").is_dir():
        root = start
    elif start.parent.name == "skills" and read_version(start.parent.parent):
        root = start.parent.parent
    else:
        return {"path": str(start), "kind": "copy", "skill": start.name}
    kind = "git" if (root / ".git").exists() else "bundle"
    return {"path": str(root), "kind": kind, "skill": None}


# === 遠端 ===

def _run(cmd: list, cwd: Path | None = None, timeout: float = 60, binary: bool = False):
    try:
        proc = subprocess.run(cmd, cwd=cwd, capture_output=True, timeout=timeout)
    except (OSError, subprocess.SubprocessError):
        return 1, b"" if binary else ""
    out = proc.stdout if binary else proc.stdout.decode("utf-8", "replace")
    return proc.returncode, out


def _http(url: str, timeout: float = HTTP_TIMEOUT) -> bytes | None:
    try:
        with urllib.request.urlopen(url, timeout=timeout) as resp:
            return resp.read()
    except Exception:
        return None


def fetch_remote_version() -> str | None:
    data = _http(REMOTE_VERSION_URL)
    text = data.decode("utf-8", "replace").strip() if data else ""
    if not VERSION_RE.match(text) and USE_GH and shutil.which("gh"):
        code, out = _run(
            ["gh", "api", "-H", "Accept: application/vnd.github.raw",
             f"repos/{REPO}/contents/VERSION?ref={BRANCH}"], timeout=15)
        text = out.strip() if code == 0 else ""
    return text if VERSION_RE.match(text) else None


def fetch_archive() -> bytes | None:
    data = _http(REMOTE_ARCHIVE_URL, timeout=60)
    if data and data[:2] == b"PK":
        return data
    if USE_GH and shutil.which("gh"):
        code, out = _run(["gh", "api", f"repos/{REPO}/zipball/{BRANCH}"], timeout=120, binary=True)
        if code == 0 and out[:2] == b"PK":
            return out
    return None


def embedded_version() -> str | None:
    """本機 aigo CLI 內嵌的技能版本；沒有 aigo、舊版 CLI 沒帶版本都回 None。"""
    if os.environ.get("AIGO_V2_SKILLS_NO_CLI", "") == "1" or not shutil.which("aigo"):
        return None
    code, out = _run(["aigo", "skills", "show", "aigo"], timeout=10)
    return frontmatter_version(out) if code == 0 else None


def cli_not_v2() -> bool:
    """PATH 上有 aigo，但它不認得 skills 子命令：不是 AI GO v2 的 CLI。

    舊版 AI GO 有一支同名的工具，預設裝在同一個目錄，版號還比較大；只比版號會把它當成合格。
    """
    if os.environ.get("AIGO_V2_SKILLS_NO_CLI", "") == "1" or not shutil.which("aigo"):
        return False
    code, _ = _run(["aigo", "skills", "list"], timeout=10)
    return code != 0


def cli_too_old(directory: Path) -> tuple[str, str] | None:
    """本機 aigo CLI 低於 compat.json 要求的最低版本時回 (目前版本, 最低版本)。"""
    if os.environ.get("AIGO_V2_SKILLS_NO_CLI", "") == "1" or not shutil.which("aigo"):
        return None
    try:
        minimum = json.loads((directory / "compat.json").read_text(encoding="utf-8"))["aigo_cli"]["min_version"]
    except (OSError, ValueError, KeyError, TypeError):
        return None
    code, out = _run(["aigo", "--version"], timeout=10)
    match = re.search(r"(\d+\.\d+\.\d+)", out) if code == 0 else None
    if match and is_newer(minimum, match.group(1)):
        return match.group(1), minimum
    return None


# === 狀態 ===

def load_state() -> dict:
    try:
        state = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        return state if isinstance(state, dict) else {}
    except (OSError, ValueError):
        return {}


def save_state(state: dict) -> None:
    try:
        STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
        STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")
    except OSError:
        pass


def resolve_remote(state: dict, force: bool) -> str | None:
    cache = state.get("remote_cache") or {}
    fresh = time.time() - float(cache.get("fetched_at") or 0) < THROTTLE_SECONDS
    if cache.get("version") and fresh and not force:
        return cache["version"]
    remote = fetch_remote_version()
    if remote:
        state["remote_cache"] = {"version": remote, "fetched_at": time.time()}
        return remote
    return cache.get("version")


def recently_failed(entry: dict, target: str) -> bool:
    last = entry.get("last_sync") or {}
    return (
        last.get("target") == target
        and not last.get("ok")
        and time.time() - float(last.get("at") or 0) < THROTTLE_SECONDS
    )


# === 同步 ===

def git_state(root: Path) -> tuple[str, bool]:
    _, branch = _run(["git", "rev-parse", "--abbrev-ref", "HEAD"], cwd=root)
    _, dirty = _run(["git", "status", "--porcelain"], cwd=root)
    return branch.strip(), bool(dirty.strip())


def sync_git(root: Path) -> tuple[str, str]:
    branch, dirty = git_state(root)
    if branch not in ("main", "master"):
        return "skipped", f"在分支 {branch or '?'}，視為開發用副本，不需要處理"
    if dirty:
        return "notice", "這份技能有你自己的修改，所以沒有自動更新。可以先繼續；處理好修改後在這個目錄執行 git pull"
    code, _ = _run(["git", "pull", "--ff-only", "origin", BRANCH], cwd=root, timeout=120)
    if code == 0:
        return "synced", "git pull --ff-only"
    return "failed", "git pull --ff-only 沒有成功。可以先繼續；要更新請在這個目錄自行執行 git pull"


def archive_entries(data: bytes, skill: str) -> dict | None:
    """取出壓縮檔裡 skills/<skill>/ 底下的檔案，鍵是相對該技能目錄的路徑。"""
    try:
        archive = zipfile.ZipFile(io.BytesIO(data))
    except zipfile.BadZipFile:
        return None
    entries = {}
    for info in archive.infolist():
        parts = Path(info.filename).parts[1:]  # 去掉最上層的 <repo>-<ref>/
        if info.is_dir() or len(parts) < 3 or parts[0] != "skills" or parts[1] != skill:
            continue
        if ".." in parts:
            return None
        entries["/".join(parts[2:])] = archive.read(info)
    return entries if "SKILL.md" in entries and "VERSION" in entries else None


def mirror_into(directory: Path, entries: dict) -> None:
    for rel, content in entries.items():
        target = directory / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
    for path in sorted(directory.rglob("*"), reverse=True):
        rel = path.relative_to(directory)
        if PRESERVE_NAMES.intersection(rel.parts):
            continue
        if path.is_file() and rel.as_posix() not in entries:
            path.unlink()
        elif path.is_dir() and not any(path.iterdir()):
            path.rmdir()


def sync_copy(directory: Path, skill: str, archive: bytes | None) -> tuple[str, str]:
    entries = archive_entries(archive, skill) if archive else None
    if not entries:
        return "failed", "下載不到新版。可以先繼續；約 3 小時後會自動再試一次"
    try:
        mirror_into(directory, entries)
    except OSError as exc:
        return "failed", f"寫不進這個資料夾（{exc}）。可以先繼續；請確認這個資料夾可以寫入"
    return "synced", "已鏡像覆蓋"


def sync_unit(unit: dict, archive_box: list) -> tuple[str, str]:
    path = Path(unit["path"])
    if unit["kind"] == "git":
        return sync_git(path)
    if unit["kind"] == "bundle":
        return "notice", "這份技能是由外掛工具安裝的。可以先繼續；請用當初安裝它的工具更新"
    if not archive_box:
        archive_box.append(fetch_archive())
    return sync_copy(path, unit["skill"], archive_box[0])


# === 主流程 ===

def check(force: bool = False, check_only: bool = False) -> dict:
    state = load_state()
    installs = state.setdefault("installs", {})
    me = resolve_unit()
    local = read_version(Path(me["path"]))
    if local:
        installs.setdefault(me["path"], {}).update(
            {"local": local, "kind": me["kind"], "skill": me["skill"], "last_seen": time.time()}
        )
    remote = resolve_remote(state, force)
    embedded = embedded_version()
    required = embedded if embedded and (not remote or is_newer(embedded, remote)) else None
    target = remote or embedded
    result = {"local": local, "remote": remote, "embedded": embedded, "required_by_cli": None,
              "unchecked": remote is None,
              "cli_not_v2": False, "cli_too_old": None, "installs": []}
    if cli_not_v2():
        result["cli_not_v2"] = True  # 不是 v2 的 CLI 就不比版號，免得請使用者對錯的工具執行 aigo update
    else:
        result["cli_too_old"] = cli_too_old(Path(me["path"]))
    if local and embedded and is_newer(embedded, local):
        result["required_by_cli"] = embedded
    archive_box: list = []
    for path in list(installs):
        entry = installs[path]
        directory = Path(path)
        current = read_version(directory)
        if current is None:
            del installs[path]
            continue
        entry["local"] = current
        if not target or not is_newer(target, current):
            continue
        unit = {"path": path, "kind": entry.get("kind", "copy"), "skill": entry.get("skill")}
        if check_only:
            status, detail = "outdated", "未同步（--check-only）"
        elif required and not remote:
            status, detail = "notice", "CLI 內附的技能版本較新，但這次連不到 GitHub。可以先繼續；連得上網路後再執行一次本腳本"
        elif recently_failed(entry, target) and not force:
            continue
        else:
            status, detail = sync_unit(unit, archive_box)
            entry["last_sync"] = {"target": target, "ok": status == "synced", "at": time.time()}
            entry["local"] = read_version(directory) or current
        result["installs"].append(
            {"path": path, "kind": unit["kind"], "from": current, "to": target, "status": status, "detail": detail}
        )
    save_state(state)
    return result


def render(result: dict) -> str:
    lines = []
    for item in result["installs"]:
        label = {
            "synced": "已更新", "failed": "沒有更新成功", "notice": "有新版，沒有自動更新",
            "skipped": "有新版，略過", "outdated": "有新版",
        }[item["status"]]
        lines.append(f"[aigo-v2-skills] {label}：{item['from']} -> {item['to']}　{item['path']}（{item['detail']}）")
    if result["required_by_cli"]:
        lines.append(
            f"[aigo-v2-skills] 本機 aigo CLI 內嵌的技能版本是 {result['required_by_cli']}，"
            f"高於目前的 {result['local']}：先更新技能再繼續。"
            "做法：執行本腳本並加上 --force；還是沒有更新，就用當初安裝的方式重裝一次"
            "（例如 npx skills add urfit-tech/aigo-v2-skills）。"
        )
    if result.get("cli_not_v2"):
        lines.append(
            "[aigo-v2-skills] 這台電腦的 aigo 不是 AI GO v2 的 CLI（舊版 AI GO 有一支同名的工具）。"
            "本技能寫的 aigo 指令先不要用它執行；照 aigo-getting-started 第 3 節處理。"
        )
    if result.get("cli_too_old"):
        current, minimum = result["cli_too_old"]
        lines.append(
            f"[aigo-v2-skills] aigo CLI {current} 低於本技能需要的 {minimum}。"
            "請使用者同意後執行 aigo update（把 CLI 換成部署執行的版本，說明見 aigo-cli 的指令對照表）；"
            "更新之前，本技能寫的指令可能有一部分用不了。"
        )
    if result.get("unchecked") and not result["installs"] and not result["required_by_cli"]:
        lines.append(
            f"[aigo-v2-skills] 這次沒有檢查到更新（連不到 GitHub）。目前使用 {result['local'] or '未知版本'}，可以先繼續。"
        )
    if any(item["status"] == "synced" for item in result["installs"]):
        lines.append("[aigo-v2-skills] 技能檔已變更，請重新讀取 SKILL.md 再繼續。")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="aigo-v2-skills 更新檢查")
    parser.add_argument("--force", action="store_true", help="忽略 3 小時節流")
    parser.add_argument("--json", action="store_true", help="輸出 JSON")
    parser.add_argument("--check-only", action="store_true", help="只報告不同步")
    args = parser.parse_args()
    try:
        result = check(force=args.force, check_only=args.check_only)
    except Exception as exc:  # 永不阻斷
        if args.json:
            print(json.dumps({"error": str(exc)}, ensure_ascii=False))
        return 0
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        text = render(result)
        if text:
            print(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
