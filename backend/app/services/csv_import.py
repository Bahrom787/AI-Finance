"""Parsing of bank statements exported as CSV.

Handles the usual mess: UTF-8/Windows-1251 encodings, ``;``/``,``/tab delimiters,
``1 234,56`` vs ``1,234.56`` number formats, (123.45) negatives, separate debit/credit columns.
"""

from __future__ import annotations

import csv
import hashlib
import io
import re
import uuid
from dataclasses import dataclass
from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from app.schemas import CsvMapping

DATE_FORMATS = (
    "%Y-%m-%d",
    "%d.%m.%Y",
    "%d.%m.%y",
    "%d/%m/%Y",
    "%m/%d/%Y",
    "%Y/%m/%d",
    "%d-%m-%Y",
    "%Y-%m-%d %H:%M:%S",
    "%Y-%m-%dT%H:%M:%S",
    "%d.%m.%Y %H:%M:%S",
    "%d.%m.%Y %H:%M",
)

_HEADER_HINTS: dict[str, tuple[str, ...]] = {
    "date": ("дата", "date", "sana", "время", "день", "posted"),
    "debit": ("расход", "списан", "debit", "withdraw", "chiqim", "outflow"),
    "credit": ("приход", "поступ", "зачисл", "credit", "deposit", "kirim", "inflow"),
    "amount": ("сумма", "amount", "sum", "summa", "value", "итого"),
    "description": (
        "описание",
        "назначение",
        "description",
        "details",
        "merchant",
        "получатель",
        "izoh",
        "коммент",
        "memo",
        "payee",
        "наименование",
    ),
}


class CsvError(ValueError):
    pass


@dataclass
class ParsedRow:
    line: int
    date: date | None
    description: str
    amount: Decimal | None  # always positive
    kind: str | None
    error: str | None = None


def decode(raw: bytes) -> str:
    for encoding in ("utf-8-sig", "cp1251"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    raise CsvError("Не удалось определить кодировку файла (ожидается UTF-8 или Windows-1251)")


def sniff_delimiter(text: str) -> str:
    sample = "\n".join(text.splitlines()[:20])
    try:
        return csv.Sniffer().sniff(sample, delimiters=",;\t|").delimiter
    except csv.Error:
        counts = {d: sample.count(d) for d in (";", ",", "\t", "|")}
        return max(counts, key=lambda d: counts[d])


def read_table(text: str, max_rows: int) -> tuple[str, list[str], list[list[str]]]:
    delimiter = sniff_delimiter(text)
    rows = [r for r in csv.reader(io.StringIO(text), delimiter=delimiter) if any(cell.strip() for cell in r)]
    if len(rows) < 2:
        raise CsvError("Файл должен содержать строку заголовков и хотя бы одну операцию")
    headers = [h.strip() for h in rows[0]]
    if len(set(headers)) != len(headers) or not all(headers):
        raise CsvError("Заголовки колонок должны быть непустыми и уникальными")
    body = rows[1:]
    if len(body) > max_rows:
        raise CsvError(f"Слишком много строк: {len(body)} (максимум {max_rows})")
    return delimiter, headers, body


def guess_mapping(headers: list[str]) -> CsvMapping | None:
    found: dict[str, str] = {}
    for field, hints in _HEADER_HINTS.items():
        for header in headers:
            low = header.lower()
            if header not in found.values() and any(h in low for h in hints):
                found[field] = header
                break
    if "date" not in found or not ({"amount", "debit", "credit"} & found.keys()):
        return None
    if "amount" in found:
        found.pop("debit", None)
        found.pop("credit", None)
    return CsvMapping(**found)


_NUMBER_CLEAN = re.compile(r"[^\d,.\-()+]")


def parse_amount(raw: str) -> Decimal | None:
    """Parse a signed amount; returns None for empty cells. Raises CsvError on garbage."""
    value = (raw or "").strip().replace(" ", "").replace(" ", "")
    if not value:
        return None
    negative = value.startswith("(") and value.endswith(")")
    value = _NUMBER_CLEAN.sub("", value).strip("()")
    if value.startswith("-"):
        negative, value = True, value[1:]
    value = value.lstrip("+")
    if "," in value and "." in value:
        # The right-most separator is the decimal one.
        if value.rfind(",") > value.rfind("."):
            value = value.replace(".", "").replace(",", ".")
        else:
            value = value.replace(",", "")
    elif "," in value:
        head, _, tail = value.rpartition(",")
        # 1-2 digits after the last comma = decimal comma ("12,5", "1234,56"); otherwise thousands.
        value = f"{head.replace(',', '')}.{tail}" if len(tail) in (1, 2) else value.replace(",", "")
    try:
        number = Decimal(value)
    except InvalidOperation:
        raise CsvError(f"Некорректная сумма: {raw!r}") from None
    return -number if negative else number


def parse_date(raw: str) -> date:
    value = (raw or "").strip()
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            continue
    raise CsvError(f"Некорректная дата: {raw!r}")


def parse_rows(headers: list[str], body: list[list[str]], mapping: CsvMapping) -> list[ParsedRow]:
    index = {h: i for i, h in enumerate(headers)}
    for column in (mapping.date, mapping.amount, mapping.debit, mapping.credit, mapping.description):
        if column and column not in index:
            raise CsvError(f"Колонка «{column}» не найдена в файле")

    def cell(row: list[str], column: str | None) -> str:
        if not column:
            return ""
        i = index[column]
        return row[i].strip() if i < len(row) else ""

    parsed: list[ParsedRow] = []
    for n, row in enumerate(body, start=2):
        description = " ".join(cell(row, mapping.description).split())[:200]
        try:
            day = parse_date(cell(row, mapping.date))
            if mapping.amount:
                signed = parse_amount(cell(row, mapping.amount))
            else:
                debit = parse_amount(cell(row, mapping.debit)) or Decimal(0)
                credit = parse_amount(cell(row, mapping.credit)) or Decimal(0)
                signed = credit - abs(debit)
            if signed is None or signed == 0:
                raise CsvError("Пустая или нулевая сумма")
            if mapping.invert_sign:
                signed = -signed
            amount = abs(signed).quantize(Decimal("0.01"))
            if amount >= Decimal("1e14"):
                raise CsvError("Слишком большая сумма")
            parsed.append(ParsedRow(n, day, description, amount, "income" if signed > 0 else "expense"))
        except CsvError as exc:
            parsed.append(ParsedRow(n, None, description, None, None, str(exc)))
    return parsed


def row_hashes(user_id: uuid.UUID, wallet_id: uuid.UUID, rows: list[ParsedRow]) -> list[str]:
    """Stable per-row fingerprints. Identical rows in one file get an occurrence suffix,
    so two equal coffees on the same day are both imported, but re-importing the file is not."""
    seen: dict[str, int] = {}
    result = []
    for r in rows:
        key = f"{user_id}|{wallet_id}|{r.date}|{r.kind}|{r.amount}|{r.description.lower()}"
        seen[key] = seen.get(key, 0) + 1
        result.append(hashlib.sha256(f"{key}#{seen[key]}".encode()).hexdigest())
    return result


def normalize_description(value: str) -> str:
    """Used for "learn from history" categorisation: strip digits/punctuation noise."""
    return " ".join(re.sub(r"[\d#*№/\\.,:;-]+", " ", value.lower()).split())
