"""One function that calls any model provider.

Every token, cost, and latency number in the project comes from call_llm().
v1 runs on subscription plans through the CLIs:
  claude_cli  -> `claude -p`    (Claude Code)
  codex_cli   -> `codex exec`   (Codex)
anthropic_api and openai_api are reserved for a later live demo.

Quick check:  python -m src.llm
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
import time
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
    if provider in API_PROVIDERS:
        raise NotImplementedError(f"{provider} is not wired up yet; add it when we have API keys.")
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


if __name__ == "__main__":
    for provider in ("claude_cli", "codex_cli"):
        result = call_llm(
            provider,
            model=None,
            system="You are a terse test assistant.",
            messages=[{"role": "user", "content": "Reply with exactly: hello from the sandbox"}],
        )
        print(json.dumps(result.to_dict(), indent=2))
