"""
check_docs.py — 技能文件結構檢查（零相依、離線可跑）

驗的是結構，不是內容對錯：

1. 每個技能：目錄名等於 frontmatter 的 name、有 description、
   metadata.version 等於根目錄 VERSION、SKILL.md 不超過 500 行
2. SKILL.md 與 references 裡的相對連結都指向存在的檔案
3. 超過 100 行的 reference 有「目錄」段
4. 每份 reference 與每個 example 目錄都能從該技能的 SKILL.md 直接找到
5. 載入契約：REFERENCE-INDEX.md 列出的路徑都存在，
   且每份 SKILL.md、reference、example 目錄都列在裡面
6. shared/skills.json 的技能清單等於 skills/ 底下的目錄，
   README 的技能表與 .agents/skills 的連結也都涵蓋每個技能；
   內嵌在 CLI 的技能不含破折號（AI GO v2 的測試會擋）
7. scripts/sync_shared.py --check 通過（版本、共用區塊、複製的腳本都一致）

用法：
    python scripts/check_docs.py
退出碼：0 全過；1 有任何一項不過。
"""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MAX_SKILL_LINES = 500
TOC_THRESHOLD = 100
TOC_HEADING = re.compile(r"^#{2,3} (目錄|Contents|Table of contents)\s*$", re.IGNORECASE | re.MULTILINE)
LINK = re.compile(r"\]\(([^)#\s]+)(?:#[^)]*)?\)")
STAMPED = {"VERSION", "compat.json"}


def frontmatter(text: str) -> str:
    if not text.startswith("---\n"):
        return ""
    end = text.find("\n---\n", 4)
    return text[4:end] if end > 0 else ""


def skill_dirs() -> list:
    return sorted(path for path in (ROOT / "skills").iterdir() if path.is_dir())


def check_skill(skill: Path, version: str, errors: list) -> None:
    rel = skill.relative_to(ROOT).as_posix()
    md_path = skill / "SKILL.md"
    if not md_path.is_file():
        errors.append(f"{rel}：缺 SKILL.md")
        return
    text = md_path.read_text(encoding="utf-8")
    front = frontmatter(text)
    name = re.search(r"^name:\s*(\S+)\s*$", front, re.MULTILINE)
    if not name or name.group(1) != skill.name:
        errors.append(f"{rel}/SKILL.md：frontmatter 的 name 必須等於目錄名 {skill.name}")
    if not re.search(r"^description:", front, re.MULTILINE):
        errors.append(f"{rel}/SKILL.md：frontmatter 缺 description")
    stamped = re.search(r'^  version:\s*"([^"]+)"', front, re.MULTILINE)
    if not stamped or stamped.group(1) != version:
        errors.append(f"{rel}/SKILL.md：metadata.version 應為 {version}")
    lines = text.count("\n") + 1
    if lines > MAX_SKILL_LINES:
        errors.append(f"{rel}/SKILL.md：{lines} 行，超過 {MAX_SKILL_LINES} 行")

    docs = [md_path, *sorted((skill / "references").glob("*.md"))]
    for doc in docs:
        body = doc.read_text(encoding="utf-8")
        for target in LINK.findall(body):
            if re.match(r"^[a-z]+:", target):
                continue
            if not (doc.parent / target).exists():
                errors.append(f"{doc.relative_to(ROOT).as_posix()}：連結 {target} 不存在")
        if doc is not md_path and body.count("\n") + 1 > TOC_THRESHOLD and not TOC_HEADING.search(body):
            errors.append(f"{doc.relative_to(ROOT).as_posix()}：超過 {TOC_THRESHOLD} 行但沒有「目錄」段")

    for doc in docs[1:]:
        if f"references/{doc.name}" not in text:
            errors.append(f"{rel}/SKILL.md：沒有提到 references/{doc.name}")
    examples = skill / "examples"
    if examples.is_dir():
        for item in sorted(examples.iterdir()):
            if f"examples/{item.name}" not in text:
                errors.append(f"{rel}/SKILL.md：沒有提到 examples/{item.name}")


def indexed_paths(skill: Path) -> list:
    """載入契約應該列出的路徑：SKILL.md、每份 reference、每個 example 項目。"""
    rel = skill.relative_to(ROOT).as_posix()
    paths = [f"{rel}/SKILL.md"]
    paths += [f"{rel}/references/{doc.name}" for doc in sorted((skill / "references").glob("*.md"))]
    if (skill / "examples").is_dir():
        paths += [f"{rel}/examples/{item.name}" for item in sorted((skill / "examples").iterdir())]
    return paths


def check_index(skills: list, errors: list) -> None:
    index_path = ROOT / "REFERENCE-INDEX.md"
    if not index_path.is_file():
        errors.append("缺 REFERENCE-INDEX.md")
        return
    listed = set(re.findall(r"^\| `([^`]+)` \|", index_path.read_text(encoding="utf-8"), re.MULTILINE))
    expected = {path for skill in skills for path in indexed_paths(skill)}
    for path in sorted(expected - listed):
        errors.append(f"REFERENCE-INDEX.md：沒有列出 {path}")
    for path in sorted(listed - expected):
        errors.append(f"REFERENCE-INDEX.md：列了不存在或不該列的 {path}")


def check_registry(skills: list, errors: list) -> None:
    names = [skill.name for skill in skills]
    declared = [item["name"] for item in json.loads(
        (ROOT / "shared" / "skills.json").read_text(encoding="utf-8"))["skills"]]
    for item in json.loads((ROOT / "shared" / "skills.json").read_text(encoding="utf-8"))["skills"]:
        md = ROOT / "skills" / item["name"] / "SKILL.md"
        if item.get("embedded") and md.is_file() and "\u2014" in md.read_text(encoding="utf-8"):
            errors.append(f"skills/{item['name']}/SKILL.md：內嵌在 CLI 的技能不能有破折號（AI GO v2 的測試會擋）")
    if sorted(declared) != names:
        errors.append(f"shared/skills.json 的技能清單與 skills/ 不一致：{sorted(set(declared) ^ set(names))}")
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    for name in names:
        if f"skills/{name}/SKILL.md" not in readme:
            errors.append(f"README.md：技能表沒有 {name}")
    proc = subprocess.run(["git", "ls-files", "-s", ".agents/skills"], cwd=ROOT, capture_output=True, text=True)
    if proc.returncode == 0:
        links = {line.split("\t")[1].split("/")[-1]: line.split()[0] for line in proc.stdout.splitlines()}
        for name in names:
            if links.get(name) != "120000":
                errors.append(f".agents/skills/{name}：git 裡不是符號連結（或尚未加入）")


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    errors: list = []
    version = (ROOT / "VERSION").read_text(encoding="utf-8").strip()
    skills = skill_dirs()
    for skill in skills:
        check_skill(skill, version, errors)
    check_index(skills, errors)
    check_registry(skills, errors)
    if f"## {version}" not in (ROOT / "CHANGELOG.md").read_text(encoding="utf-8"):
        errors.append(f"CHANGELOG.md：沒有 {version} 的段落")
    sync = subprocess.run([sys.executable, str(ROOT / "scripts" / "sync_shared.py"), "--check"],
                          capture_output=True, text=True, encoding="utf-8", errors="replace")
    if sync.returncode != 0:
        errors.append("sync_shared.py --check 不通過：\n" + sync.stdout.strip())
    if errors:
        print(f"文件結構檢查：{len(errors)} 項不通過")
        print("\n".join(f"  - {item}" for item in errors))
        return 1
    print(f"文件結構檢查通過（{len(skills)} 個技能，版本 {version}）")
    return 0


if __name__ == "__main__":
    sys.exit(main())
