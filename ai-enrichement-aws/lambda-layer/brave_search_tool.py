import os
from typing import Any, Dict, List, Optional


class BraveSearchToolError(Exception):
    pass


def _get_base_url(base_url: Optional[str]) -> str:
    value = base_url or os.getenv("BRAVE_SEARCH_BASE_URL") or "https://api.search.brave.com"
    return value.rstrip("/")


def _extract_web_results(payload: Any) -> List[Dict[str, Any]]:
    if not isinstance(payload, dict):
        return []

    web = payload.get("web")
    if isinstance(web, dict):
        results = web.get("results")
        if isinstance(results, list):
            normalized: List[Dict[str, Any]] = []
            for item in results:
                if isinstance(item, dict):
                    normalized.append(item)
            return normalized

    return []


async def brave_web_search(
    query: str,
    *,
    api_key: Optional[str] = None,
    base_url: Optional[str] = None,
    timeout_seconds: float = 20.0,
    count: int = 10,
    offset: int = 0,
    country: Optional[str] = None,
    search_lang: Optional[str] = None,
    ui_lang: Optional[str] = None,
    safesearch: Optional[str] = None,
    freshness: Optional[str] = None,
    result_filter: Optional[str] = "web",
    spellcheck: Optional[bool] = None,
    extra_params: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    if not query or not query.strip():
        raise BraveSearchToolError("query is required")

    token = api_key or os.getenv("BRAVE_SEARCH_API_KEY")
    if not token:
        raise BraveSearchToolError("BRAVE_SEARCH_API_KEY is not set and api_key was not provided")

    if count < 1 or count > 20:
        raise BraveSearchToolError("count must be between 1 and 20")

    if offset < 0 or offset > 9:
        raise BraveSearchToolError("offset must be between 0 and 9")

    params: Dict[str, Any] = {
        "q": query.strip(),
        "count": count,
        "offset": offset,
    }

    if country is not None:
        params["country"] = country
    if search_lang is not None:
        params["search_lang"] = search_lang
    if ui_lang is not None:
        params["ui_lang"] = ui_lang
    if safesearch is not None:
        params["safesearch"] = safesearch
    if freshness is not None:
        params["freshness"] = freshness
    if result_filter is not None:
        params["result_filter"] = result_filter
    if spellcheck is not None:
        params["spellcheck"] = 1 if spellcheck else 0
    if extra_params:
        params.update({k: v for k, v in extra_params.items() if v is not None})

    headers = {
        "Accept": "application/json",
        "Accept-Encoding": "gzip",
        "X-Subscription-Token": token,
    }

    import aiohttp

    resolved_base_url = _get_base_url(base_url)
    url = f"{resolved_base_url}/res/v1/web/search"

    timeout = aiohttp.ClientTimeout(total=timeout_seconds)
    async with aiohttp.ClientSession(timeout=timeout) as session:
        async with session.get(url, headers=headers, params=params) as resp:
            content_type = resp.headers.get("Content-Type", "")
            data = await resp.json(content_type=None)

            if resp.status >= 400:
                raise BraveSearchToolError(
                    f"Brave Search API error {resp.status}: {data if isinstance(data, dict) else str(data)}"
                )

            return {
                "query": data.get("query") if isinstance(data, dict) else None,
                "raw": data,
                "web": _extract_web_results(data),
                "content_type": content_type,
            }
