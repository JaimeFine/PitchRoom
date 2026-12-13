from __future__ import annotations

import os
import tempfile
import unittest

from matchroom_prediction.sql_source import (
    FastParseError,
    iter_table_rows,
    iter_table_rows_slow,
)


class SqlSourceTests(unittest.TestCase):
    def _dump(self) -> str:
        content = (
            "-- fake dump\n"
            "CREATE TABLE `demo` (\n"
            "  `id` int,\n"
            "  `name` varchar(20),\n"
            "  `note` varchar(20),\n"
            "  `value` decimal(4,2)\n"
            ");\n"
            "INSERT INTO `demo` VALUES (1,'alpha',NULL,1.50),(2,'O\\'Brien','x y',2.25);\n"
            "INSERT INTO `demo` VALUES (3,'gamma','',NULL);\n"
            "CREATE TABLE `next` (`id` int);\n"
        )
        handle = tempfile.NamedTemporaryFile(
            "w", suffix=".sql", delete=False, encoding="utf-8"
        )
        try:
            handle.write(content)
            return handle.name
        finally:
            handle.close()

    def test_fast_and_slow_parsers_agree(self) -> None:
        path = self._dump()
        try:
            fast = list(iter_table_rows(path, "demo", 4))
            slow = list(iter_table_rows_slow(path, "demo"))
        finally:
            os.unlink(path)
        self.assertEqual(fast, slow)
        self.assertEqual(
            fast,
            [
                [1, "alpha", None, 1.5],
                [2, "O'Brien", "x y", 2.25],
                [3, "gamma", "", None],
            ],
        )

    def test_fast_parser_refuses_a_comma_inside_a_string(self) -> None:
        content = (
            "CREATE TABLE `demo` (`id` int, `name` varchar(20));\n"
            "INSERT INTO `demo` VALUES (1,'a,b'),(2,'c');\n"
            "CREATE TABLE `next` (`id` int);\n"
        )
        handle = tempfile.NamedTemporaryFile(
            "w", suffix=".sql", delete=False, encoding="utf-8"
        )
        try:
            handle.write(content)
            path = handle.name
        finally:
            handle.close()
        try:
            with self.assertRaises(FastParseError):
                list(iter_table_rows(path, "demo", 2))
            # The character-level parser is the correct fallback.
            self.assertEqual(
                list(iter_table_rows_slow(path, "demo")),
                [[1, "a,b"], [2, "c"]],
            )
        finally:
            os.unlink(path)


if __name__ == "__main__":
    unittest.main()
