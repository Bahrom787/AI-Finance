"""Regression: rates on the date of the transaction, and transfers between own wallets.

Before: one current rate per currency, and every total was recomputed with it, so editing a rate
silently changed past months; transfers did not exist and had to be entered as an expense plus an
income, which inflated both.
"""

from datetime import date, timedelta

from fastapi.testclient import TestClient
from sqlalchemy import delete, select

from app.models import RateHistory, User
from app.services.currency import load_rates
from tests.test_api import TODAY, add_tx, category, make_wallet

PAST = TODAY.replace(day=1) - timedelta(days=40)  # a day in an earlier month
PAST_MONTH = PAST.strftime("%Y-%m")


def summary(c: TestClient, month: str) -> dict:
    return c.get("/api/analytics/summary", params={"month": month}).json()


def test_editing_a_rate_does_not_change_past_months(client: TestClient) -> None:
    usd = make_wallet(client, "USD", name="Dollars")
    old = add_tx(client, usd, 100, "income", category(client, "Фриланс", "income"), day=PAST)
    assert old["amount_base"] == 1_280_000  # the default 12 800
    assert client.put("/api/rates", json={"currency": "USD", "rate_to_uzs": 13000}).status_code == 200

    assert summary(client, PAST_MONTH)["income"] == 1_280_000  # unchanged
    assert client.get(f"/api/transactions/{old['id']}").json()["amount_base"] == 1_280_000
    new = add_tx(client, usd, 100, "income", category(client, "Фриланс", "income"))
    assert new["amount_base"] == 1_300_000
    # Balances are "worth now": today's rate.
    wallet = next(w for w in client.get("/api/wallets").json() if w["id"] == usd["id"])
    assert wallet["balance_base"] == 2_600_000
    assert {r["currency"]: r["rate_to_uzs"] for r in client.get("/api/rates").json()}["USD"] == 13000


def test_a_rate_can_be_set_for_a_past_date(client: TestClient) -> None:
    usd = make_wallet(client, "USD", name="Dollars")
    add_tx(client, usd, 100, "income", category(client, "Фриланс", "income"), day=PAST)
    r = client.put("/api/rates", json={"currency": "USD", "rate_to_uzs": 12000, "valid_from": PAST.isoformat()})
    assert r.status_code == 200
    assert summary(client, PAST_MONTH)["income"] == 1_200_000
    # Valid until the next entry: today is also 12 000, since nothing later was set.
    assert {x["currency"]: x["rate_to_uzs"] for x in client.get("/api/rates").json()}["USD"] == 12000
    history = [h for h in client.get("/api/rates/history").json() if h["currency"] == "USD"]
    assert [h["valid_from"] for h in history] == [PAST.isoformat(), "1900-01-01"]


def test_base_currency_uses_both_rates_of_that_date(client: TestClient) -> None:
    uzs = make_wallet(client)
    add_tx(client, uzs, 1_280_000, cat=category(client, "Продукты"), day=PAST)
    client.put("/api/rates", json={"currency": "USD", "rate_to_uzs": 16000})
    client.patch("/api/auth/me", json={"base_currency": "USD"})
    assert summary(client, PAST_MONTH)["expense"] == 100  # 1 280 000 / 12 800, the rate of that day


def test_accounts_from_before_dated_rates_keep_their_totals(client: TestClient, db) -> None:  # type: ignore[no-untyped-def]
    usd = make_wallet(client, "USD", name="Dollars")
    assert client.put("/api/rates", json={"currency": "USD", "rate_to_uzs": 12500}).status_code == 200
    add_tx(client, usd, 10, "income", category(client, "Фриланс", "income"), day=PAST)
    db.execute(delete(RateHistory))  # as before migration 0003 for a currency with no history
    db.commit()
    assert summary(client, PAST_MONTH)["income"] == 125_000  # today's rate, as before
    client.put("/api/rates", json={"currency": "EUR", "rate_to_uzs": 15000})
    client.put("/api/rates", json={"currency": "USD", "rate_to_uzs": 14000})
    assert summary(client, PAST_MONTH)["income"] == 125_000  # the old rate stays valid for the past


def test_transfer_moves_money_and_is_not_income_or_expense(client: TestClient) -> None:
    card, cash = make_wallet(client, initial=1_000_000, name="Card"), make_wallet(client, name="Cash")
    add_tx(client, card, 200_000, cat=category(client, "Продукты"))
    r = client.post(
        "/api/transfers",
        json={"from_wallet_id": card["id"], "to_wallet_id": cash["id"], "amount": 300_000, "date": TODAY.isoformat()},
    )
    assert r.status_code == 201, r.text
    t = r.json()
    balances = {w["id"]: w["balance"] for w in client.get("/api/wallets").json()}
    assert balances[card["id"]] == 500_000 and balances[cash["id"]] == 300_000
    s = summary(client, TODAY.strftime("%Y-%m"))
    assert s["income"] == 0 and s["expense"] == 200_000  # the transfer is not counted
    assert client.get("/api/transactions", params={"uncategorized": True}).json()["total"] == 0
    # A leg cannot be changed alone; deleting one leg deletes the whole transfer.
    leg = t["outgoing"]["id"]
    assert client.patch(f"/api/transactions/{leg}", json={"amount": 1}).status_code == 409
    assert client.patch(f"/api/transactions/{leg}", json={"description": "в кошелёк"}).status_code == 200
    assert client.delete(f"/api/transactions/{leg}").status_code == 204
    assert client.get("/api/transactions").json()["total"] == 1


def test_transfer_between_currencies(client: TestClient) -> None:
    uzs, usd = make_wallet(client, initial=2_560_000), make_wallet(client, "USD", name="Dollars")
    by_rate = client.post(
        "/api/transfers",
        json={"from_wallet_id": uzs["id"], "to_wallet_id": usd["id"], "amount": 1_280_000, "date": TODAY.isoformat()},
    ).json()
    assert by_rate["incoming"]["amount"] == 100
    by_bank = client.post(
        "/api/transfers",
        json={
            "from_wallet_id": uzs["id"],
            "to_wallet_id": usd["id"],
            "amount": 1_280_000,
            "to_amount": 98.5,
            "date": TODAY.isoformat(),
        },
    )
    assert by_bank.json()["incoming"]["amount"] == 98.5
    assert client.delete(f"/api/transfers/{by_bank.json()['transfer_id']}").status_code == 204
    assert client.get("/api/transactions").json()["total"] == 2


def test_transfer_validation(client: TestClient, make_client) -> None:  # type: ignore[no-untyped-def]
    a, b = make_wallet(client, name="A"), make_wallet(client, name="B")
    same = {"from_wallet_id": a["id"], "to_wallet_id": a["id"], "amount": 10, "date": TODAY.isoformat()}
    assert client.post("/api/transfers", json=same).status_code == 422
    mismatch = {
        "from_wallet_id": a["id"],
        "to_wallet_id": b["id"],
        "amount": 10,
        "to_amount": 11,
        "date": TODAY.isoformat(),
    }
    assert client.post("/api/transfers", json=mismatch).status_code == 422
    other = make_client("other@example.com")
    theirs = make_wallet(other, name="Theirs")
    foreign = {"from_wallet_id": a["id"], "to_wallet_id": theirs["id"], "amount": 10, "date": TODAY.isoformat()}
    assert client.post("/api/transfers", json=foreign).status_code == 404  # not revealed


def test_money_stays_exact(client: TestClient) -> None:
    w = make_wallet(client)
    for _ in range(10):
        add_tx(client, w, 0.1, cat=category(client, "Продукты"))
    assert summary(client, TODAY.strftime("%Y-%m"))["expense"] == 1  # not 0.9999999
    usd = make_wallet(client, "USD", name="Dollars")
    client.put("/api/rates", json={"currency": "USD", "rate_to_uzs": "12345.678901"})
    t = add_tx(client, usd, 0.01, "income", category(client, "Фриланс", "income"))
    assert t["amount_base"] == 123.46  # 0.01 × 12 345.678901, rounded half up to the cent


def test_recurring_posts_use_the_rate_of_their_day(client: TestClient) -> None:
    usd = make_wallet(client, "USD", name="Dollars")
    start = PAST
    rule = client.post(
        "/api/recurring",
        json={
            "wallet_id": usd["id"],
            "name": "Hosting",
            "kind": "expense",
            "amount": 10,
            "frequency": "monthly",
            "start_date": start.isoformat(),
            "category_id": category(client, "Продукты")["id"],
        },
    )
    assert rule.status_code == 201, rule.text
    assert client.post("/api/recurring/process").status_code == 200
    client.put("/api/rates", json={"currency": "USD", "rate_to_uzs": 20000})
    first = client.get(
        "/api/transactions", params={"date_from": start.isoformat(), "date_to": start.isoformat()}
    ).json()
    assert first["total"] == 1 and first["items"][0]["amount_base"] == 128_000
    assert date.fromisoformat(first["items"][0]["date"]) == start


# ------------------------------------------------------------------ approximate rates
def test_only_a_rate_entered_for_the_date_counts_as_known(client: TestClient) -> None:
    """A starting value or a rate carried over from the old format is never shown as the real rate of a day."""
    usd = make_wallet(client, "USD", name="Dollars")
    old = add_tx(client, usd, 100, "income", category(client, "Фриланс", "income"), day=PAST)
    assert old["rate_approximate"] is True  # nobody entered a rate for that day
    assert summary(client, PAST_MONTH)["approximate_count"] == 1
    assert {r["currency"]: r["approximate"] for r in client.get("/api/rates").json()}["USD"] is True

    client.put("/api/rates", json={"currency": "USD", "rate_to_uzs": 12900})
    new = add_tx(client, usd, 100, "income", category(client, "Фриланс", "income"))
    assert new["rate_approximate"] is False
    assert client.get(f"/api/transactions/{old['id']}").json()["rate_approximate"] is True  # still unknown
    assert {r["currency"]: r["approximate"] for r in client.get("/api/rates").json()}["USD"] is False
    months = client.get("/api/analytics/monthly", params={"end": TODAY.strftime("%Y-%m"), "months": 3}).json()
    assert {m["month"]: m["approximate"] for m in months}[PAST_MONTH] is True

    # Entering the rate of that day makes it known.
    client.put("/api/rates", json={"currency": "USD", "rate_to_uzs": 12100, "valid_from": PAST.isoformat()})
    fixed = client.get(f"/api/transactions/{old['id']}").json()
    assert fixed["rate_approximate"] is False and fixed["amount_base"] == 1_210_000
    assert client.get(f"/api/transactions/{new['id']}").json()["amount_base"] == 1_290_000  # its own day's rate


def test_no_conversion_is_never_approximate(client: TestClient) -> None:
    uzs = make_wallet(client)
    assert add_tx(client, uzs, 1000, day=PAST)["rate_approximate"] is False
    client.patch("/api/auth/me", json={"base_currency": "USD"})
    assert add_tx(client, uzs, 1000, day=PAST)["rate_approximate"] is True  # now it needs the dollar rate


def test_csv_export_marks_approximate_rates(client: TestClient) -> None:
    usd = make_wallet(client, "USD", name="Dollars")
    add_tx(client, usd, 5, day=PAST, description="old")
    client.put("/api/rates", json={"currency": "USD", "rate_to_uzs": 12900})
    add_tx(client, usd, 5, description="new")
    text = client.get(
        "/api/reports/transactions.csv", params={"date_from": PAST.isoformat(), "date_to": TODAY.isoformat()}
    ).text
    old, new = (next(line for line in text.splitlines() if name in line) for name in (";old;", ";new;"))
    assert "приблизительный" in old and "приблизительный" not in new


def test_a_rate_entered_in_advance_starts_on_its_day(client: TestClient, db) -> None:  # type: ignore[no-untyped-def]
    client.put("/api/rates", json={"currency": "USD", "rate_to_uzs": 12900})
    tomorrow = TODAY + timedelta(days=1)
    client.put("/api/rates", json={"currency": "USD", "rate_to_uzs": 13500, "valid_from": tomorrow.isoformat()})
    user = db.scalar(select(User))
    assert load_rates(db, user, TODAY)["USD"] == 12900
    assert load_rates(db, user, tomorrow)["USD"] == 13500  # balances too, with nothing to press that day


# ------------------------------------------------------------------ deleting what is linked
def test_deleting_a_wallet_keeps_the_money_that_was_moved_out_of_it(client: TestClient) -> None:
    card, cash = make_wallet(client, initial=1_000_000, name="Card"), make_wallet(client, name="Cash")
    client.post(
        "/api/transfers",
        json={"from_wallet_id": card["id"], "to_wallet_id": cash["id"], "amount": 300_000, "date": TODAY.isoformat()},
    )
    assert client.delete(f"/api/wallets/{card['id']}").status_code == 409  # not by accident
    assert client.delete(f"/api/wallets/{card['id']}", params={"force": True}).status_code == 204
    assert [w["balance"] for w in client.get("/api/wallets").json()] == [300_000]
    s = summary(client, TODAY.strftime("%Y-%m"))
    assert s["income"] == 0 and s["expense"] == 0  # what is left of the transfer is still not income
    rest = client.get("/api/transactions").json()["items"]
    assert len(rest) == 1 and client.delete(f"/api/transactions/{rest[0]['id']}").status_code == 204


def test_bulk_delete_takes_both_legs_of_a_transfer(client: TestClient) -> None:
    a, b = make_wallet(client, initial=1000, name="A"), make_wallet(client, name="B")
    keep = add_tx(client, a, 10)
    t = client.post(
        "/api/transfers",
        json={"from_wallet_id": a["id"], "to_wallet_id": b["id"], "amount": 100, "date": TODAY.isoformat()},
    ).json()
    r = client.post("/api/transactions/bulk-delete", json={"ids": [t["incoming"]["id"]]})
    assert r.json() == {"deleted": 2}
    assert [x["id"] for x in client.get("/api/transactions").json()["items"]] == [keep["id"]]
    assert {w["name"]: w["balance"] for w in client.get("/api/wallets").json()} == {"A": 990, "B": 0}
