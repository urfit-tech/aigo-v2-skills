"""
setup_eval.py — 架設新舊版對照的 eval 工作區

把兩個 git ref 的全部技能各裝成一個乾淨工作區，除了技能版本以外條件相同。
使用者層（~/.claude/skills）同名的技能會暫時移到 ~/.claude/skills-disabled/aigo-v2-eval/，
因為同名的技能同時存在兩份時，哪一份生效並不可靠。`--restore` 放回去。

用法：
    python scripts/setup_eval.py                          # before=main, after=HEAD
    python scripts/setup_eval.py --before v0.2.0 --after HEAD
    python scripts/setup_eval.py --dir ~/work
    python scripts/setup_eval.py --restore

本腳本不處理任何憑證；需要登入的情境由使用者自己在工作區登入。
"""

from __future__ import annotations

import argparse
import io
import shutil
import subprocess
import sys
import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
USER_SKILLS = Path.home() / ".claude" / "skills"
DISABLED = Path.home() / ".claude" / "skills-disabled" / "aigo-v2-eval"


def install_ref(ref: str, workspace: Path) -> list:
    """把某個 git ref 的 skills/ 鋪到 <workspace>/.claude/skills/，回傳技能名稱。"""
    data = subprocess.run(["git", "archive", ref, "skills"], cwd=ROOT, capture_output=True, check=True).stdout
    target = workspace / ".claude" / "skills"
    if target.exists():
        shutil.rmtree(target)
    target.mkdir(parents=True)
    with tarfile.open(fileobj=io.BytesIO(data)) as archive:
        for member in archive.getmembers():
            parts = Path(member.name).parts
            if len(parts) < 2 or ".." in parts or not (member.isfile() or member.isdir()):
                continue
            dest = target.joinpath(*parts[1:])
            if member.isdir():
                dest.mkdir(parents=True, exist_ok=True)
            else:
                dest.parent.mkdir(parents=True, exist_ok=True)
                dest.write_bytes(archive.extractfile(member).read())
    return sorted(path.name for path in target.iterdir() if path.is_dir())


def disable_user_skills(names: set) -> list:
    moved = []
    for name in sorted(names):
        source = USER_SKILLS / name
        if source.exists() and not (DISABLED / name).exists():
            DISABLED.mkdir(parents=True, exist_ok=True)
            shutil.move(str(source), str(DISABLED / name))
            moved.append(name)
    return moved


def restore_user_skills() -> list:
    restored = []
    if DISABLED.is_dir():
        for source in sorted(DISABLED.iterdir()):
            if not (USER_SKILLS / source.name).exists():
                USER_SKILLS.mkdir(parents=True, exist_ok=True)
                shutil.move(str(source), str(USER_SKILLS / source.name))
                restored.append(source.name)
    return restored


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="架設新舊版對照的 eval 工作區")
    parser.add_argument("--before", default="main")
    parser.add_argument("--after", default="HEAD")
    parser.add_argument("--dir", default=str(Path.home() / "work"), help="工作區放哪")
    parser.add_argument("--restore", action="store_true", help="放回使用者層的技能")
    args = parser.parse_args()
    if args.restore:
        print("已放回：" + (", ".join(restore_user_skills()) or "（沒有需要放回的）"))
        return 0
    names: set = set()
    for label, ref in (("before", args.before), ("after", args.after)):
        workspace = Path(args.dir).expanduser() / f"aigo-v2-eval-{label}"
        installed = install_ref(ref, workspace)
        names.update(installed)
        print(f"{label}（{ref}）：{workspace}　{len(installed)} 個技能")
    moved = disable_user_skills(names)
    if moved:
        print("已暫時移開使用者層的同名技能：" + ", ".join(moved) + "（收工後跑 --restore）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
