"""Stateless sandbox worker for the native Rust core. Never opens the database."""

import json
import signal
import subprocess
import sys
from threading import Event

from .runner import DockerRunner
from .runtime import prepare


def main():
    try:
        raw = sys.stdin.buffer.read(4 * 1024 * 1024 + 1)
        if len(raw) > 4 * 1024 * 1024:
            raise ValueError("Worker request exceeds 4 MiB")
        request = json.loads(raw)
        cancel = Event()
        signal.signal(signal.SIGTERM, lambda *_: cancel.set())
        runner = DockerRunner()

        def preflight():
            return runner.run(
                {
                    "language": "c",
                    "test_config": {
                        "mode": "stdio",
                        "compiler": "gcc",
                        "sanitizers": True,
                        "timeout_seconds": 2,
                        "tests": [
                            {
                                "id": "preflight",
                                "name": "Compiler check",
                                "visibility": "public",
                                "stdin": "",
                                "expected_stdout": "forgepad-ready\n",
                            }
                        ],
                    },
                },
                {"main.c": '#include <stdio.h>\nint main(void) { puts("forgepad-ready"); return 0; }\n'},
                cancel_event=cancel,
            )

        if request["operation"] in ("prepare", "setup"):
            result = prepare(runner, preflight, setup=request["operation"] == "setup")
        elif request["operation"] == "availability":
            result = runner.availability()
        elif request["operation"] == "preflight":
            result = preflight()
        elif request["operation"] == "run":
            result = runner.run(
                request["question"],
                request["files"],
                request.get("include_hidden", False),
                cancel_event=cancel,
            )
        else:
            raise ValueError("Unknown worker operation")
        print(json.dumps(result, separators=(",", ":")))
    except (OSError, ValueError, KeyError, TypeError, subprocess.TimeoutExpired) as error:
        print(f"Signal Reps worker: {type(error).__name__}: {error}", file=sys.stderr)
        print(
            json.dumps(
                {
                    "status": "unavailable",
                    "tests": [],
                    "passed": 0,
                    "total": 0,
                    "compiler_output": str(error),
                }
            )
        )
        sys.exit(1)


if __name__ == "__main__":
    main()
