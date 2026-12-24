import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from duplicates import find_duplicates


class DuplicateTests(unittest.TestCase):
    def test_nested_files_and_equal_size_mismatch(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            (root / "sub").mkdir()
            (root / "a").write_bytes(b"abc")
            (root / "sub/b").write_bytes(b"abc")
            (root / "c").write_bytes(b"xyz")
            groups, errors = find_duplicates(root)
            self.assertEqual(errors, [])
            self.assertEqual(groups, [[root / "a", root / "sub/b"]])

    def test_empty_files_and_git_metadata(self):
        with TemporaryDirectory() as folder:
            root = Path(folder)
            (root / ".git").mkdir()
            for name in ("a", "b", ".git/c"):
                (root / name).touch()
            self.assertEqual(find_duplicates(root), ([[root / "a", root / "b"]], []))
