"""One function that calls any model provider.

Every token, cost, and latency number in the project comes from call_llm().
v1 runs on subscription plans through the CLIs:
  claude_cli  -> `claude -p`    (Claude Code)
  codex_cli   -> `codex exec`   (Codex)
  anthropic_api -> Anthropic Messages API   (live demo; needs ANTHROPIC_API_KEY and ANTHROPIC_MODEL)
  openai_api    -> OpenAI Responses API     (live demo; needs OPENAI_API_KEY and OPENAI_MODEL)
The API providers use only the standard library and send no tools, so they match the CLIs'
"answer only" setup. The CLI path is unchanged.

Quick check:  python -m src.llm
"""

from __future__ import annotations

import contextlib
import contextvars
import json
import os
import re
import shutil
import subprocess
import tempfile
import time
import urllib.error
import urllib.request
from dataclasses import asdict, dataclass

CLI_PROVIDERS = {"claude_cli", "codex_cli"}
API_PROVIDERS = {"anthropic_api", "openai_api"}


@dataclass
class LLMResult:
    text: str
    provider: str
    model: str | None            # model the tool reported using, if it said
    input_tokens: int | None
    output_tokens: int | None
    seconds: float
    temperature_applied: bool    # False for the CLIs, which don't expose it
    list_cost_usd: float | None  # tool's list-price estimate; not billed on a subscription

    def to_dict(self) -> dict:
        return asdict(self)


def call_llm(
    provider: str,
    model: str | None,
    system: str,
    messages: list[dict],
    temperature: float = 0.0,
    timeout: int = 300,
) -> LLMResult:
    """Call one model and return its reply with token counts and time taken.

    messages: [{"role": "user" | "assistant", "content": str}, ...], ending with a user turn.
    """
    if provider == "claude_cli":
        return _call_claude_cli(model, system, messages, timeout)
    if provider == "codex_cli":
        return _call_codex_cli(model, system, messages, timeout)
    if provider == "anthropic_api":
        return _call_anthropic_api(model, system, messages, timeout)
    if provider == "openai_api":
        return _call_openai_api(model, system, messages, timeout)
    raise ValueError(f"Unknown provider: {provider!r}")


def _transcript(messages: list[dict]) -> str:
    """Flatten a conversation into one prompt, since each CLI call is a single turn."""
    if len(messages) == 1:
        return messages[0]["content"]
    parts = ["Conversation so far:"]
    for m in messages:
        parts.append(f"[{m['role'].upper()}]\n{m['content']}")
    parts.append("Reply as the assistant to the last user message.")
    return "\n\n".join(parts)


def _find(binary: str) -> str:
    path = shutil.which(binary) or os.path.expanduser(f"~/.local/bin/{binary}")
    if not os.path.exists(path):
        raise FileNotFoundError(f"`{binary}` not found. Install it and sign in first.")
    return path


def _run(cmd: list[str], prompt: str, timeout: int) -> tuple[str, float]:
    # Run in an empty folder so the agent can't see the repo or the gold labels.
    with tempfile.TemporaryDirectory() as empty_dir:
        start = time.monotonic()
        proc = subprocess.run(
            cmd, input=prompt, capture_output=True, text=True, timeout=timeout, cwd=empty_dir
        )
        seconds = round(time.monotonic() - start, 2)
    if proc.returncode != 0:
        detail = (proc.stderr or proc.stdout).strip()[-1000:]
        raise RuntimeError(f"{cmd[0]} exited with {proc.returncode}: {detail}")
    return proc.stdout, seconds


def _call_claude_cli(model, system, messages, timeout) -> LLMResult:
    cmd = [
        _find("claude"), "-p",
        "--output-format", "json",
        "--system-prompt", system,
        "--tools", "",                 # answer only: no file, shell, or web tools
        "--no-session-persistence",
        "--setting-sources", "",
        "--strict-mcp-config",
    ]
    if model:
        cmd += ["--model", model]
    stdout, seconds = _run(cmd, _transcript(messages), timeout)

    out = json.loads(stdout)
    if out.get("is_error"):
        raise RuntimeError(f"claude returned an error: {out.get('result')}")
    usage = out.get("usage", {})
    input_tokens = sum(
        usage.get(k, 0)
        for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens")
    )
    return LLMResult(
        text=out.get("result", ""),
        provider="claude_cli",
        model=next(iter(out.get("modelUsage", {})), model),
        input_tokens=input_tokens,
        output_tokens=usage.get("output_tokens"),
        seconds=seconds,
        temperature_applied=False,
        list_cost_usd=out.get("total_cost_usd"),
    )


def _call_codex_cli(model, system, messages, timeout) -> LLMResult:
    cmd = [
        _find("codex"), "exec",
        "--json",
        "--sandbox", "read-only",
        "--skip-git-repo-check",
        "--ephemeral",
    ]
    if model:
        cmd += ["--model", model]
    cmd.append("-")  # read the prompt from stdin
    # codex exec has no system-prompt flag, so the instructions lead the prompt.
    prompt = f"<instructions>\n{system}\n</instructions>\n\n{_transcript(messages)}"
    stdout, seconds = _run(cmd, prompt, timeout)

    text, usage = "", {}
    for line in stdout.splitlines():
        try:
            event = json.loads(line)
        except json.JSONDecodeError:
            continue
        kind = event.get("type")
        item = event.get("item", {})
        if kind == "item.completed" and item.get("type") == "agent_message":
            text = item.get("text", "")
        elif kind == "turn.completed":
            usage = event.get("usage", {})
        elif kind in ("error", "turn.failed"):
            raise RuntimeError(f"codex returned an error: {event}")
    return LLMResult(
        text=text,
        provider="codex_cli",
        model=model,  # codex exec doesn't report its default model in this output
        input_tokens=usage.get("input_tokens"),
        output_tokens=usage.get("output_tokens"),
        seconds=seconds,
        temperature_applied=False,
        list_cost_usd=None,
    )


# ---------- API providers (live demo) ----------
# Keys and model names come from the request (pasted on the dashboard's AI Settings page and sent in
# headers) or from environment variables, never from the repo. No model name is guessed: set
# ANTHROPIC_MODEL and OPENAI_MODEL (or put "model:" in the settings file).
# Temperature is not sent, so temperature_applied stays False, as with the CLIs.

API_TIMEOUT = int(os.environ.get("LLM_API_TIMEOUT", "40"))  # seconds per call; keeps a live test inside the function limit


# Keys and model names a live-test request brought with it (headers). They live in a context variable,
# not in os.environ or the settings dicts, so two requests on one warm instance can't see each other's
# keys and a key can't end up in a saved run. Each request's worker threads set it themselves.
_REQUEST_KEYS: contextvars.ContextVar = contextvars.ContextVar("llm_request_keys", default=None)


@contextlib.contextmanager
def request_keys(keys: dict | None):
    """Use these keys (ANTHROPIC_API_KEY, OPENAI_API_KEY, ANTHROPIC_MODEL, OPENAI_MODEL) inside the block."""
    token = _REQUEST_KEYS.set({k: v for k, v in (keys or {}).items() if v})
    try:
        yield
    finally:
        _REQUEST_KEYS.reset(token)


def _model(name: str, default: str | None) -> str:
    """The model name: one pasted for this request, then the environment, then the settings default."""
    pasted = ((_REQUEST_KEYS.get() or {}).get(name) or "").strip()
    value = pasted or os.environ.get(name, "").strip() or (default or "").strip()
    if not value:
        raise RuntimeError(f"{name} is not set.")
    return value


def _env(name: str) -> str:
    value = ((_REQUEST_KEYS.get() or {}).get(name) or os.environ.get(name, "")).strip()
    if not value:
        raise RuntimeError(f"{name} is not set.")
    return value


# Anything shaped like an API key (sk-..., sk-ant-..., sk-proj-..., including the masked form OpenAI echoes in
# a wrong-key error) is cut out of error text before it is raised, logged or shown.
_KEY_LIKE = re.compile(r"sk-[A-Za-z0-9_\-\*\.]{4,}")


def _error_text(raw: bytes) -> str:
    """The provider's error message, from its JSON error body if it has one, with key-like text removed.

    Both providers send {"error": {"type" or "code": ..., "message": ...}} (Anthropic wraps it in
    {"type": "error", ...}). Anything else is cut to 300 characters.
    """
    text = raw.decode("utf-8", "replace")
    try:
        err = json.loads(text).get("error") or {}
        kind = err.get("code") or err.get("type")
        text = f"{kind}: {err.get('message', '')}" if kind else err.get("message", text)
    except (ValueError, AttributeError):
        pass
    return _KEY_LIKE.sub("[key]", text)[:300]


def _post_json(url: str, headers: dict, body: dict, timeout: int) -> tuple[dict, float]:
    request = urllib.request.Request(
        url, data=json.dumps(body).encode("utf-8"), method="POST",
        headers={"content-type": "application/json", **headers},
    )
    start = time.monotonic()
    try:
        with urllib.request.urlopen(request, timeout=min(timeout, API_TIMEOUT)) as response:
            data = json.loads(response.read())
    except urllib.error.HTTPError as exc:
        # The body is the provider's error message; request headers (the key) are never included.
        raise RuntimeError(f"{url.split('/')[2]} returned HTTP {exc.code}: {_error_text(exc.read())}") from None
    except (urllib.error.URLError, TimeoutError) as exc:
        raise RuntimeError(f"{url.split('/')[2]} could not be reached: {exc}") from None
    return data, round(time.monotonic() - start, 2)


def _call_anthropic_api(model, system, messages, timeout) -> LLMResult:
    key = _env("ANTHROPIC_API_KEY")  # read the key first, so a missing key is reported before a missing model
    model = _model("ANTHROPIC_MODEL", model)
    data, seconds = _post_json(
        "https://api.anthropic.com/v1/messages",
        {"x-api-key": key, "anthropic-version": "2023-06-01"},
        {"model": model, "max_tokens": 1500, "system": system, "messages": messages},
        timeout,
    )
    # Messages API: {"type": "message", "content": [{"type": "text", "text": ...}], "model", "stop_reason",
    # "usage": {"input_tokens", "output_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"}}.
    stop = data.get("stop_reason")
    if stop in ("max_tokens", "refusal"):
        raise RuntimeError(f"anthropic reply stopped early: stop_reason={stop}")
    text = "".join(block.get("text", "") for block in data.get("content", []) if block.get("type") == "text")
    if not text:
        raise RuntimeError(f"anthropic returned no text (stop_reason={stop})")
    usage = data.get("usage", {})
    input_tokens = sum(usage.get(k) or 0 for k in ("input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"))
    return LLMResult(
        text=text, provider="anthropic_api", model=data.get("model", model),
        input_tokens=input_tokens, output_tokens=usage.get("output_tokens"),
        seconds=seconds, temperature_applied=False, list_cost_usd=None,
    )


def _call_openai_api(model, system, messages, timeout) -> LLMResult:
    key = _env("OPENAI_API_KEY")
    model = _model("OPENAI_MODEL", model)
    data, seconds = _post_json(
        "https://api.openai.com/v1/responses",
        {"authorization": f"Bearer {key}"},
        {"model": model, "instructions": system, "input": messages, "store": False},
        timeout,
    )
    # Responses API: {"status": "completed" | "incomplete" | "failed" | ..., "error", "incomplete_details",
    # "model", "output": [{"type": "reasoning", ...}, {"type": "message", "content": [{"type": "output_text",
    # "text"} | {"type": "refusal", "refusal"}]}], "usage": {"input_tokens", "output_tokens", ...}}.
    # "output_text" is a convenience the SDKs add; the raw JSON doesn't have it, so the text is read from the
    # message items. Reasoning items carry no text and are skipped.
    status = data.get("status")
    if status == "incomplete":
        raise RuntimeError(f"openai response was incomplete: {(data.get('incomplete_details') or {}).get('reason')}")
    if status not in (None, "completed"):
        raise RuntimeError(f"openai response was {status}: {_KEY_LIKE.sub('[key]', str((data.get('error') or {}).get('message')))}")
    parts = [part for item in data.get("output", []) if item.get("type") == "message" for part in item.get("content", [])]
    text = "".join(part.get("text", "") for part in parts if part.get("type") == "output_text")
    if not text:
        refused = next((part.get("refusal") for part in parts if part.get("type") == "refusal"), None)
        raise RuntimeError("openai refused the request" if refused else "openai returned no text")
    usage = data.get("usage", {})
    return LLMResult(
        text=text, provider="openai_api", model=data.get("model", model),
        input_tokens=usage.get("input_tokens"), output_tokens=usage.get("output_tokens"),
        seconds=seconds, temperature_applied=False, list_cost_usd=None,
    )


if __name__ == "__main__":
    import sys
    for provider in (sys.argv[1:] or ["claude_cli", "codex_cli"]):  # e.g. python -m src.llm anthropic_api openai_api
        result = call_llm(
            provider,
            model=None,
            system="You are a terse test assistant.",
            messages=[{"role": "user", "content": "Reply with exactly: hello from the sandbox"}],
        )
        print(json.dumps(result.to_dict(), indent=2))
