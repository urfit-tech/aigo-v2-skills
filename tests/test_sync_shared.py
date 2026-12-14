"""sync_shared.py 的契約：共用區塊可重複產生、涵蓋所有其他技能、語言跟著技能走。"""
import json
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import sync_shared as ss  # noqa: E402

SKILLS = ss.load_skills()


class BlockTests(unittest.TestCase):
    def test_block_routes_to_every_other_skill(self):
        for skill in SKILLS:
            block = ss.render_block(skill, SKILLS, "1.2.3")
            for other in SKILLS:
                with self.subTest(skill=skill["name"], other=other["name"]):
                    self.assertEqual(f"`{other['name']}` |" in block, other["name"] != skill["name"])
            self.assertIn("1.2.3", block)
            self.assertIn("scripts/check_update.py", block)

    def test_embedded_skills_are_english_and_can_skip_the_update_step(self):
        for skill in SKILLS:
            block = ss.render_block(skill, SKILLS, "1.2.3")
            if skill["embedded"]:
                self.assertEqual(skill["lang"], "en")
                self.assertIn("aigo skills show", block)
                self.assertTrue(block.isascii(), "CLI 內嵌的技能是英文，共用區塊不能混入中文")

    def test_every_skill_points_to_issue_report(self):
        for skill in SKILLS:
            if skill["name"] != ss.ISSUE_SKILL:
                self.assertIn(ss.ISSUE_SKILL, ss.render_block(skill, SKILLS, "1.2.3"))

    def test_embedded_list_matches_compat(self):
        compat = json.loads((ROOT / "compat.json").read_text(encoding="utf-8"))
        self.assertEqual(sorted(compat["embedded_skills"]),
                         sorted(skill["name"] for skill in SKILLS if skill["embedded"]))


class StampTests(unittest.TestCase):
    SOURCE = "---\nname: demo\ndescription: >-\n  two\n  lines\n---\n# Title\n\nBody.\n"

    def test_stamp_is_idempotent_and_replaces_old_version(self):
        once = ss.stamp_skill_md(self.SOURCE, f"{ss.BEGIN}\nold\n{ss.END}", "0.1.0")
        twice = ss.stamp_skill_md(once, f"{ss.BEGIN}\nnew\n{ss.END}", "0.2.0")
        self.assertEqual(twice, ss.stamp_skill_md(twice, f"{ss.BEGIN}\nnew\n{ss.END}", "0.2.0"))
        self.assertEqual(twice.count("metadata:"), 1)
        self.assertEqual(twice.count(ss.BEGIN), 1)
        self.assertNotIn("old", twice)
        self.assertIn('  version: "0.2.0"', twice)
        self.assertTrue(twice.endswith("\nBody.\n"))
        self.assertIn("description: >-\n  two\n  lines\n", twice)

    def test_block_sits_right_after_the_title(self):
        stamped = ss.stamp_skill_md(self.SOURCE, f"{ss.BEGIN}\nx\n{ss.END}", "0.2.0")
        self.assertIn(f"# Title\n\n{ss.BEGIN}", stamped)

    def test_repository_is_in_sync(self):
        stale = [path for path, content in ss.desired_files().items()
                 if not path.exists() or path.read_bytes().replace(b"\r\n", b"\n") != content]
        self.assertEqual(stale, [], "請執行 python scripts/sync_shared.py")


if __name__ == "__main__":
    unittest.main()
