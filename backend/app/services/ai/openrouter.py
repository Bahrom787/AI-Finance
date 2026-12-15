"""Thin OpenRouter (OpenAI-compatible) chat-completions client."""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import Settings, get_settings

log = logging.getLogger(__name__)


class AIError(Exception):
    """Raised for any AI failure. ``code`` is safe to show to the client."""

    def __init__(self, code: str, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status_code = status_code


@dataclass
class Completion:
    content: str
    model: str


class OpenRouterClient:
    def __init__(self, settings: Settings | None = None, transport: httpx.BaseTransport | None = None) -> None:
        self.settings = settings or get_settings()
        self._transport = transport  # injectable for tests

    def _ensure_enabled(self) -> None:
        if not self.settings.ai_enabled:
            raise AIError(
                "ai_not_configured",
                "ИИ-функции отключены: на сервере не задан OPENROUTER_API_KEY.",
                status_code=503,
            )

    def complete(
        self,
        messages: list[dict[str, str]],
        *,
        json_mode: bool = False,
        temperature: float = 0.3,
        max_tokens: int = 1500,
    ) -> Completion:
        self._ensure_enabled()
        body: dict[str, Any] = {
            "model": self.settings.openrouter_model,
            "messages": messages,
            "temperature": temperature,
            "max_tokens": max_tokens,
        }
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        headers = {
            "Authorization": f"Bearer {self.settings.openrouter_api_key}",
            "HTTP-Referer": self.settings.app_public_url,
            "X-Title": "Smart Finance",
        }
        try:
            with httpx.Client(
                base_url=self.settings.openrouter_base_url,
                timeout=self.settings.openrouter_timeout_seconds,
                transport=self._transport,
            ) as client:
                response = client.post("/chat/completions", json=body, headers=headers)
        except httpx.TimeoutException:
            raise AIError("ai_timeout", "ИИ-сервис не ответил вовремя. Попробуйте ещё раз.", 504) from None
        except httpx.HTTPError as exc:
            log.warning("OpenRouter transport error: %s", exc)
            raise AIError("ai_unavailable", "ИИ-сервис недоступен.", 502) from None

        if response.status_code == 429:
            raise AIError("ai_rate_limited", "Лимит запросов к ИИ-провайдеру исчерпан. Попробуйте позже.", 429)
        if response.status_code in (401, 403):
            raise AIError("ai_auth_failed", "Ключ OpenRouter недействителен или не имеет доступа к модели.", 502)
        if response.status_code == 402:
            raise AIError("ai_no_credits", "На аккаунте OpenRouter закончились средства.", 502)
        if response.status_code >= 400:
            log.warning("OpenRouter error %s: %s", response.status_code, response.text[:500])
            raise AIError("ai_error", "ИИ-сервис вернул ошибку.", 502)

        try:
            data = response.json()
            content = data["choices"][0]["message"]["content"] or ""
        except (ValueError, KeyError, IndexError, TypeError):
            raise AIError("ai_bad_response", "ИИ-сервис вернул некорректный ответ.", 502) from None
        if not content.strip():
            raise AIError("ai_empty", "ИИ-сервис вернул пустой ответ.", 502)
        return Completion(content=content.strip(), model=str(data.get("model") or self.settings.openrouter_model))


def parse_json_object(text: str) -> dict[str, Any]:
    """Models sometimes wrap JSON in ```json fences or prose; extract the first object."""
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = cleaned.strip("`")
        cleaned = cleaned[cleaned.find("\n") + 1 :] if "\n" in cleaned else cleaned
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start == -1 or end <= start:
        raise AIError("ai_bad_response", "ИИ вернул ответ не в формате JSON.", 502)
    try:
        value = json.loads(cleaned[start : end + 1])
    except json.JSONDecodeError:
        raise AIError("ai_bad_response", "ИИ вернул некорректный JSON.", 502) from None
    if not isinstance(value, dict):
        raise AIError("ai_bad_response", "ИИ вернул некорректный JSON.", 502)
    return value
