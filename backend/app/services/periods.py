"""Calendar helpers for month-based periods (``YYYY-MM``)."""

from __future__ import annotations

import calendar
from datetime import date


def parse_month(value: str) -> date:
    year, month = value.split("-")
    return date(int(year), int(month), 1)


def format_month(value: date) -> str:
    return f"{value.year:04d}-{value.month:02d}"


def add_months(value: date, months: int, anchor_day: int | None = None) -> date:
    """Shift by ``months`` keeping ``anchor_day`` (clamped to month length): Jan 31 + 1 = Feb 28/29."""
    total = value.year * 12 + (value.month - 1) + months
    year, month = divmod(total, 12)
    month += 1
    day = min(anchor_day or value.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def month_bounds(month_start: date) -> tuple[date, date]:
    """Inclusive first and last day of the month containing ``month_start``."""
    first = month_start.replace(day=1)
    last = first.replace(day=calendar.monthrange(first.year, first.month)[1])
    return first, last


def days_in_month(month_start: date) -> int:
    return calendar.monthrange(month_start.year, month_start.month)[1]


_MONTHS_RU = (
    "январь",
    "февраль",
    "март",
    "апрель",
    "май",
    "июнь",
    "июль",
    "август",
    "сентябрь",
    "октябрь",
    "ноябрь",
    "декабрь",
)


def month_title(value: date) -> str:
    """Human-readable month for UI titles: "декабрь 2026"."""
    return f"{_MONTHS_RU[value.month - 1]} {value.year}"


def current_month(today: date | None = None) -> date:
    return (today or date.today()).replace(day=1)
