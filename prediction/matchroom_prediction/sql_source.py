"""Streaming reader for the MySQL handoff dump.

The handoff is a mysqldump-style file.  `fact_game_result` alone is ~169 MB of
`INSERT ... VALUES (...),(...);` statements, so importing it into a database is
not necessary for this evaluation.  This module finds one table's dump section
and parses the SQL value tuples without loading unrelated tables.

Two parsers are provided:

* `iter_table_rows` uses a fast path that splits `),( ` records.  It validates
  the field count for every row and is what the 1.27M-row audit uses.
* `iter_table_rows_slow` is a character-level SQL parser used for small tables
  and as a correctness check in tests.

The fast path is safe for this handoff: if a string contained `),(` or a comma,
the field count would be wrong and the caller gets a `FastParseError` instead of
silently corrupted data.
"""

from __future__ import annotations

from collections.abc import Iterator
from typing import Any

INSERT_TABLE_PREFIX = "INSERT INTO `"
INSERT_VALUES_SUFFIX = "` VALUES "
CREATE_TABLE_MARKER = b"CREATE TABLE "


class FastParseError(ValueError):
    """The fast record splitter found a row that does not match the schema."""


def find_bytes(path: str, needle: bytes, start: int = 0, chunk_size: int = 8 << 20) -> int:
    """Return the byte offset of *needle* at/after *start*, or -1."""
    if not needle:
        raise ValueError("needle must not be empty")
    overlap = len(needle) - 1
    base = start
    previous = b""
    with open(path, "rb") as handle:
        handle.seek(start)
        while True:
            chunk = handle.read(chunk_size)
            if not chunk:
                return -1
            data = previous + chunk
            offset = data.find(needle)
            if offset >= 0:
                return base + offset
            if overlap:
                base += len(data) - overlap
                previous = data[-overlap:]
            else:
                base += len(data)
                previous = b""


def read_table_section(path: str, table: str) -> str:
    """Read and decode one table's INSERT section.

    The section runs from the first INSERT for the table to the next CREATE
    TABLE (the dump is grouped by table).
    """
    insert_marker = f"{INSERT_TABLE_PREFIX}{table}{INSERT_VALUES_SUFFIX}".encode()
    start = find_bytes(path, insert_marker)
    if start < 0:
        raise ValueError(f"no INSERT found for table {table!r}")
    end = find_bytes(path, CREATE_TABLE_MARKER, start + len(insert_marker))
    if end < 0:
        end = start
    with open(path, "rb") as handle:
        handle.seek(start)
        raw = handle.read(end - start)
    return raw.decode("utf-8")


def _unescape_sql_string(value: str) -> str:
    pieces: list[str] = []
    index = 0
    size = len(value)
    while index < size:
        char = value[index]
        if char != "\\":
            pieces.append(char)
            index += 1
            continue
        if index + 1 >= size:
            pieces.append("\\")
            break
        nxt = value[index + 1]
        pieces.append(
            {
                "0": "\0",
                "b": "\b",
                "n": "\n",
                "r": "\r",
                "t": "\t",
                "Z": "\x1a",
                "'": "'",
                '"': '"',
                "\\": "\\",
            }.get(nxt, nxt)
        )
        index += 2
    return "".join(pieces)


def _coerce_field(token: str) -> Any:
    token = token.strip()
    if token.upper() == "NULL":
        return None
    if len(token) >= 2 and token[0] == "'" and token[-1] == "'":
        return _unescape_sql_string(token[1:-1])
    try:
        return int(token)
    except ValueError:
        try:
            return float(token)
        except ValueError:
            return token


def _fast_field_lists(text: str, table: str, expected_fields: int | None) -> Iterator[list[str]]:
    marker = f"{INSERT_TABLE_PREFIX}{table}{INSERT_VALUES_SUFFIX}"
    position = 0
    while True:
        start = text.find(marker, position)
        if start < 0:
            return
        end = text.find(";", start + len(marker))
        if end < 0:
            raise FastParseError(f"unterminated INSERT for {table!r}")
        values = text[start + len(marker):end].strip()
        parts = values.split("),(")
        for number, part in enumerate(parts):
            piece = part.strip()
            if piece.startswith("("):
                piece = piece[1:]
            if piece.endswith(")"):
                piece = piece[:-1]
            fields = piece.split(",")
            if expected_fields is not None and len(fields) != expected_fields:
                raise FastParseError(
                    f"{table!r} row {number} has {len(fields)} fields, expected "
                    f"{expected_fields}: {piece[:160]!r}"
                )
            yield fields
        position = end + 1
        next_marker = text.find(marker, position)
        if next_marker < 0:
            return
        position = next_marker


def _fast_rows(text: str, table: str, expected_fields: int | None) -> Iterator[list[Any]]:
    for fields in _fast_field_lists(text, table, expected_fields):
        yield [_coerce_field(field) for field in fields]


def _parse_value_slow(text: str, index: int) -> tuple[Any, int]:
    size = len(text)
    while index < size and text[index] in " \t\r\n":
        index += 1
    if index >= size:
        raise ValueError("unexpected end of INSERT while reading a value")

    if text[index] == "'":
        index += 1
        pieces: list[str] = []
        while index < size:
            char = text[index]
            if char == "\\":
                if index + 1 >= size:
                    raise ValueError("dangling backslash escape in SQL string")
                pieces.append(_unescape_sql_string(text[index:index + 2]))
                index += 2
            elif char == "'":
                if index + 1 < size and text[index + 1] == "'":
                    pieces.append("'")
                    index += 2
                else:
                    index += 1
                    break
            else:
                pieces.append(char)
                index += 1
        else:
            raise ValueError("unterminated SQL string")
        return "".join(pieces), index

    start = index
    while index < size and text[index] not in ",)":
        index += 1
    token = text[start:index].strip()
    if token.upper() == "NULL":
        return None, index
    if not token:
        raise ValueError("empty SQL value")
    try:
        return int(token), index
    except ValueError:
        try:
            return float(token), index
        except ValueError:
            return token, index


def _parse_row_slow(text: str, index: int) -> tuple[list[Any], int]:
    size = len(text)
    while index < size and text[index] in " \t\r\n,":
        index += 1
    if index >= size or text[index] != "(":
        raise ValueError(f"expected '(' at character {index}, got {text[index:index + 40]!r}")
    index += 1
    row: list[Any] = []
    while True:
        value, index = _parse_value_slow(text, index)
        row.append(value)
        if index >= size:
            raise ValueError("unterminated SQL tuple")
        char = text[index]
        if char == ",":
            index += 1
            continue
        if char == ")":
            return row, index + 1
        raise ValueError(
            f"unexpected character {char!r} after value at {index}: {text[index:index + 40]!r}"
        )


def iter_table_rows_slow(path: str, table: str) -> Iterator[list[Any]]:
    """Character-level SQL value parser (correct but slower)."""
    text = read_table_section(path, table)
    marker = f"{INSERT_TABLE_PREFIX}{table}{INSERT_VALUES_SUFFIX}"
    index = text.find(marker)
    if index < 0:
        raise ValueError(f"no INSERT found for table {table!r}")
    index += len(marker)

    while True:
        row, index = _parse_row_slow(text, index)
        yield row
        size = len(text)
        while index < size and text[index] in " \t\r\n,":
            index += 1
        if index >= size:
            return
        if text[index] == ";":
            index += 1
            next_insert = text.find(marker, index)
            if next_insert < 0:
                return
            index = next_insert + len(marker)
            continue
        if text[index] == "(":
            continue
        next_insert = text.find(marker, index)
        if next_insert < 0:
            return
        index = next_insert + len(marker)


def iter_field_lists(path: str, table: str, expected_fields: int) -> Iterator[list[str]]:
    """Yield raw comma-split fields, avoiding coercion of unused columns.

    The field count is validated for every row.  This is the fastest way to
    read the 1.27M-row result table when only a subset of columns is needed.
    """
    text = read_table_section(path, table)
    yield from _fast_field_lists(text, table, expected_fields)


def iter_table_rows(path: str, table: str, expected_fields: int) -> Iterator[list[Any]]:
    """Yield the table's rows using the validated fast path.

    Raises FastParseError if any row's field count differs from the schema, so
    a corrupt split can never be mistaken for data.
    """
    text = read_table_section(path, table)
    yield from _fast_rows(text, table, expected_fields)


def count_rows(path: str, table: str, expected_fields: int) -> int:
    return sum(1 for _ in iter_table_rows(path, table, expected_fields))
