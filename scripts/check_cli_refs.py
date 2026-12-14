"""
check_cli_refs.py — 對照 AI GO v2 原始碼，檢查技能裡寫的 aigo 指令是否存在

技能文件的指令會隨 CLI 演進失效。本腳本從 `crates/aigo-cli/src/cli.rs` 的 clap 定義
取出頂層指令與各子指令，再比對技能文件的程式碼區塊與行內程式碼裡出現的 `aigo <指令> [<子指令>]`。
另外比對 CLI 內嵌的技能副本（`crates/aigo-cli/assets/skills/`）與本 repo 是否一致。

需要本機有 AI GO v2 的原始碼，所以不放進 CI，改版前在本機跑：
    python scripts/check_cli_refs.py --aigo-src "../AI GO V2"
退出碼：0 全部對得上；1 有對不上的指令；2 找不到原始碼。
內嵌副本不一致只提示：改了這兩個技能之後，要到 AI GO v2 的 repo 跑 sync-cli-skills.sh。
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENUM = re.compile(r"pub\(crate\) enum (\w+) \{(.*?)\n\}", re.DOTALL)
VARIANT = re.compile(r"^    ([A-Z]\w*)\s*(\{|\(|,)(.*)$", re.MULTILINE)
CODE = re.compile(r"```.*?```|`[^`\n]+`", re.DOTALL)
USAGE = re.compile(r"(?<![\w./-])aigo ([a-z][a-z0-9-]*)(?: ([a-z][a-z0-9-]*))?")


def kebab(name: str) -> str:
    return re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "-", name).lower()


def parse_cli(source: str) -> dict:
    """回傳 {頂層指令: 子指令集合或 None}。"""
    enums = {name: body for name, body in ENUM.findall(source)}
    commands: dict = {}
    body = enums.get("Command", "")
    variants = list(VARIANT.finditer(body))
    for index, match in enumerate(variants):
        stop = variants[index + 1].start() if index + 1 < len(variants) else len(body)
        sub = re.search(r"(\w+Subcommand)", body[match.start():stop])
        subs = None
        if sub and sub.group(1) in enums:
            subs = {kebab(v.group(1)) for v in VARIANT.finditer(enums[sub.group(1)])}
        commands[kebab(match.group(1))] = subs
    return commands


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser(description="對照 AI GO v2 原始碼檢查技能裡的 aigo 指令")
    parser.add_argument("--aigo-src", required=True, help="AI GO v2 原始碼根目錄")
    args = parser.parse_args()
    src = Path(args.aigo_src)
    cli_rs = src / "crates" / "aigo-cli" / "src" / "cli.rs"
    if not cli_rs.is_file():
        print(f"找不到 {cli_rs}")
        return 2
    commands = parse_cli(cli_rs.read_text(encoding="utf-8"))
    if not commands:
        print("解析不到任何指令，cli.rs 的結構可能變了")
        return 2

    unknown: dict = {}
    docs = sorted((ROOT / "skills").glob("*/SKILL.md")) + sorted((ROOT / "skills").glob("*/references/*.md"))
    docs += sorted((ROOT / "skills").glob("*/examples/**/*.sh"))
    for doc in docs:
        text = doc.read_text(encoding="utf-8")
        code = text if doc.suffix == ".sh" else "\n".join(CODE.findall(text))
        for top, second in USAGE.findall(code):
            if top not in commands:
                unknown.setdefault(f"aigo {top}", set()).add(doc.relative_to(ROOT).as_posix())
            elif second and commands[top] is not None and second not in commands[top]:
                unknown.setdefault(f"aigo {top} {second}", set()).add(doc.relative_to(ROOT).as_posix())

    registry = json.loads((ROOT / "shared" / "skills.json").read_text(encoding="utf-8"))["skills"]
    drift = []
    for skill in registry:
        if not skill.get("embedded"):
            continue
        embedded = src / "crates" / "aigo-cli" / "assets" / "skills" / f"{skill['name']}.md"
        local = ROOT / "skills" / skill["name"] / "SKILL.md"
        if not embedded.is_file() or embedded.read_bytes() != local.read_bytes():
            drift.append(skill["name"])

    print(f"CLI 頂層指令 {len(commands)} 個；檢查了 {len(docs)} 份文件")
    if drift:
        print(f"CLI 內嵌副本與本 repo 不一致：{', '.join(drift)}（到 AI GO v2 的 repo 跑 scripts/sync-cli-skills.sh）")
    if unknown:
        print("原始碼裡找不到這些指令：")
        for usage, files in sorted(unknown.items()):
            print(f"  - {usage}　出現在 {', '.join(sorted(files))}")
        return 1
    print("技能文件裡的 aigo 指令都對得上原始碼")
    return 0


if __name__ == "__main__":
    sys.exit(main())
