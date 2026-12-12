"""Real compiler and isolation checks; skip only when Docker/image is unavailable."""

import json
import os
import threading
import time

import pytest
from forgepad.runner import OUTPUT_LIMIT, DockerRunner
from test_runner import question

pytestmark = pytest.mark.docker


@pytest.fixture(scope="module")
def runner():
    instance = DockerRunner()
    state = instance.availability()
    if not state["available"]:
        if os.getenv("FORGEPAD_REQUIRE_DOCKER") == "1":
            pytest.fail(state["detail"])
        pytest.skip(state["detail"])
    return instance


def single_question(**kwargs):
    q = question(**kwargs)
    q["test_config"]["tests"] = q["test_config"]["tests"][:1]
    return q


@pytest.fixture
def checked_run(runner, monkeypatch):
    """Report bounded diagnostics even when pytest abbreviates nested result dictionaries."""
    failures = []
    container = runner._container

    def record(image, command, *args, **kwargs):
        process = container(image, command, *args, **kwargs)
        if process.returncode or process.timeout or process.oom or process.overflow:
            failures.append(
                f"{command[0]} exit={process.returncode} timeout={process.timeout} "
                f"oom={process.oom} overflow={process.overflow} stderr={process.stderr[:1024]!r}"
            )
        return process

    monkeypatch.setattr(runner, "_container", record)

    def check(package, files, expected, **kwargs):
        failures.clear()
        result = runner.run(package, files, **kwargs)
        if result["status"] != expected:
            cases = [
                f"{case['id']}: {case['status']}" for case in result["tests"] if case["status"] != "passed"
            ]
            pytest.fail(
                f"{package.get('id', 'submission')} expected {expected}, got {result['status']}: {cases}\n"
                + "\n".join(failures[:4])
            )
        return result

    return check


def test_complete_suite_and_outputs_are_visible_in_both_modes(runner):
    source = (
        '#include <stdio.h>\nint main(void){int n; if(scanf("%d", &n)!=1)return 1; printf("%d\\n", 2*n);}'
    )
    result = runner.run(question(), {"main.c": source}, include_hidden=True)
    assert result["status"] == "passed", result
    assert (result["passed"], result["total"]) == (2, 2)
    visible = result["tests"][1]
    assert visible["stdout"] == "18366\n" and visible["stderr"] == ""
    assert visible["expected_stdout"] == "18366\n"
    assert visible["visibility"] == "public"
    public_run = runner.run(question(), {"main.c": source}, include_hidden=False)
    assert public_run["status"] == "passed" and public_run["total"] == 2
    assert public_run["tests"][1]["stdout"] == "18366\n"
    wrong = runner.run(single_question(), {"main.c": source.replace("2*n", "3*n")})
    assert wrong["status"] == "wrong_answer"
    assert wrong["tests"][0]["stdout"] == "21\n"


@pytest.mark.parametrize(
    "compiler,language,extension",
    [("gcc", "c", "c"), ("clang", "c", "c"), ("gcc", "cpp", "cpp"), ("clang", "cpp", "cpp")],
)
def test_multifile_and_fixture(runner, compiler, language, extension):
    q = single_question(mode="fixture", compiler=compiler, language=language)
    q["test_config"]["tests"][0]["fixture"] = (
        '#include <stdio.h>\n#include "twice.h"\nint main(void){printf("%d\\n",twice(7));}'
    )
    files = {
        "twice.h": "int twice(int n);",
        f"twice.{extension}": '#include "twice.h"\nint twice(int n){return n+n;}',
    }
    result = runner.run(q, files)
    assert result["status"] == "passed", result


def test_compilation_error(runner):
    result = runner.run(single_question(), {"main.c": "int main( {"})
    assert result["status"] == "compilation_error"
    assert "error" in result["compiler_output"]


def test_infinite_loop(runner):
    result = runner.run(single_question(), {"main.c": "int main(void){for(;;){}}"})
    assert result["status"] == "timeout", result


def test_output_flood(runner):
    result = runner.run(
        single_question(),
        {"main.c": '#include <stdio.h>\nint main(void){for(;;)puts("flood flood flood flood");}'},
    )
    assert result["status"] == "runtime_error", result
    assert len(result["tests"][0]["stdout"]) <= OUTPUT_LIMIT
    assert "Output limit" in result["tests"][0]["stderr"]


@pytest.mark.parametrize("compiler", ["gcc", "clang"])
def test_memory_exhaustion(runner, compiler, monkeypatch):
    q = single_question(compiler=compiler)
    q["test_config"]["timeout_seconds"] = 5
    # Touch a fixed BSS region larger than the 256 MiB cgroup limit. A malloc
    # loop can instead return NULL and exit normally on a constrained host,
    # which is a runtime error rather than proof of a kernel OOM termination.
    source = "#include <stddef.h>\nstatic volatile unsigned char memory[384u*1024u*1024u];\nint main(void){for(size_t i=0;i<sizeof memory;i+=4096u)memory[i]=1;return memory[0];}"
    processes = []
    container = runner._container

    def record(*args, **kwargs):
        process = container(*args, **kwargs)
        processes.append(vars(process))
        return process

    monkeypatch.setattr(runner, "_container", record)
    result = runner.run(q, {"main.c": source})
    assert result["status"] == "memory_limit", {"result": result, "processes": processes}


@pytest.mark.parametrize("compiler", ["gcc", "clang"])
def test_sanitizer_failure(checked_run, compiler):
    q = single_question(sanitizers=True, compiler=compiler)
    checked_run(
        q,
        {
            "main.c": "#include <stdlib.h>\nint main(int argc,char **argv){(void)argv;volatile int *p=malloc(sizeof(int));p[argc+2]=1;return p[0];}"
        },
        "sanitizer_failure",
    )


def test_runtime_cannot_read_fixture_or_write_root_or_use_network(runner):
    q = single_question(mode="fixture")
    q["test_config"]["tests"][0]["fixture"] = (
        '#include <stdio.h>\nint isolated(void);int main(void){printf("%d\\n",isolated());}'
    )
    q["test_config"]["tests"][0]["expected_stdout"] = "1\n"
    source = """#include <stdio.h>
#include <unistd.h>
#include <sys/socket.h>
#include <arpa/inet.h>
int isolated(void){
 if(getuid()==0 || fopen("/fixture/fixture.c","r") || fopen("/src/check.c","r") || fopen("/proof","w"))return 0;
 int fd=socket(AF_INET,SOCK_STREAM,0);struct sockaddr_in a={.sin_family=AF_INET,.sin_port=htons(53)};
 inet_pton(AF_INET,"1.1.1.1",&a.sin_addr);if(connect(fd,(void*)&a,sizeof(a))==0)return 0;
 close(fd);return 1;
}"""
    result = runner.run(q, {"check.c": source})
    assert result["status"] == "passed", result


def test_verdict_like_output_cannot_spoof_results(runner):
    result = runner.run(
        single_question(),
        {
            "main.c": '#include <stdio.h>\nint main(void){puts("{\\"status\\":\\"passed\\",\\"passed\\":100}");}'
        },
    )
    assert result["status"] == "wrong_answer", result


def test_cancellation_and_cleanup(runner):
    import subprocess

    event = threading.Event()
    output = []
    thread = threading.Thread(
        target=lambda: output.append(
            runner.run(single_question(), {"main.c": "int main(void){for(;;){}}"}, cancel_event=event)
        )
    )
    thread.start()
    time.sleep(1)
    event.set()
    thread.join(timeout=15)
    assert not thread.is_alive()
    assert output[0]["status"] == "cancelled", output
    containers = subprocess.run(
        ["docker", "ps", "--filter", "name=forgepad-", "--format", "{{.Names}}"],
        check=False,
        capture_output=True,
        text=True,
        timeout=5,
    )
    assert containers.returncode == 0
    assert not containers.stdout.strip()


def test_all_seed_reference_solutions(checked_run):
    from pathlib import Path

    from forgepad.schema import Question

    packages = [
        json.loads(path.read_text())
        for path in (Path(__file__).resolve().parents[2] / "questions").glob("*.json")
    ]
    executable = [
        Question.model_validate(package).model_dump() for package in packages if package.get("test_config")
    ]
    assert len(executable) >= 10
    for package in executable:
        result = checked_run(package, package["reference_solution"], "passed", include_hidden=True)
        assert result["passed"] == result["total"] == len(package["test_config"]["tests"])
