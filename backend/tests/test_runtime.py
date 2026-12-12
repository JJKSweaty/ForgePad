"""Runtime recovery must keep explicit connections and other VMs untouched."""

import os
from subprocess import CompletedProcess
from unittest.mock import Mock

import pytest
from forgepad import runtime


@pytest.fixture
def environment(monkeypatch, tmp_path):
    monkeypatch.setenv("DOCKER_CONTEXT", "")
    monkeypatch.setenv("FORGEPAD_RUNNER_TMPDIR", str(tmp_path / "jobs"))
    monkeypatch.setattr(runtime.shutil, "which", lambda _: "/tools/bin")
    monkeypatch.setattr(runtime.Path, "home", lambda: tmp_path)
    calls = []

    def command(*args, **kwargs):
        calls.append(args)
        output = "trixie-asan-v1" if args[:3] == ("docker", "image", "inspect") else "default"
        return CompletedProcess(args, 0, stdout=output + "\n", stderr="")

    monkeypatch.setattr(runtime, "command", command)
    return calls


def test_discovers_working_context_and_verifies_execution(environment):
    runner = Mock(image="forgepad-runner:local")
    runner.availability.side_effect = lambda: {"available": os.environ["DOCKER_CONTEXT"] == runtime.CONTEXT}
    preflight = Mock(return_value={"status": "passed"})
    result = runtime.prepare(runner, preflight)
    assert result["config"]["docker_context"] == runtime.CONTEXT
    preflight.assert_called_once()
    assert not any(c[0] == "colima" for c in environment)


def test_explicit_connection_does_not_switch_or_restart_other_vm(environment, monkeypatch):
    monkeypatch.setenv("DOCKER_CONTEXT", "colima-other-project")
    runner = Mock(image="custom", availability=Mock(return_value={"available": False}))
    with pytest.raises(ValueError, match="Runner needs setup"):
        runtime.prepare(runner, Mock(), setup=False)
    assert os.environ["DOCKER_CONTEXT"] == "colima-other-project"
    assert not any(c[0] == "colima" for c in environment)


def test_image_alone_is_not_a_ready_runner(environment):
    runner = Mock(image="local", availability=Mock(return_value={"available": True}))
    with pytest.raises(ValueError, match="Runner needs setup"):
        runtime.prepare(runner, Mock(return_value={"status": "runtime_error"}))


def test_missing_docker_has_actionable_setup_error(environment, monkeypatch):
    monkeypatch.setattr(runtime.shutil, "which", lambda _: None)
    with pytest.raises(ValueError, match="brew install docker colima"):
        runtime.prepare(Mock(), Mock())


def test_stopped_managed_vm_recovers_without_global_context_changes(environment, monkeypatch):
    monkeypatch.setenv("DOCKER_CONTEXT", runtime.CONTEXT)
    runner = Mock(image="local")
    runner.availability.side_effect = [{"available": False}, {"available": True}]
    real_command = runtime.command

    def command(*args, **kwargs):
        if args[:2] == ("colima", "status"):
            return CompletedProcess(args, 1, stdout="", stderr="stopped")
        return real_command(*args, **kwargs)

    monkeypatch.setattr(runtime, "command", command)
    result = runtime.prepare(runner, Mock(return_value={"status": "passed"}))
    assert result["available"]
    assert ("colima", "start", "--profile", "forgepad", "--activate=false") in environment
    assert not any(c[:3] == ("docker", "context", "use") for c in environment)


def test_setup_repairs_only_managed_mount(environment, monkeypatch):
    monkeypatch.setenv("DOCKER_CONTEXT", runtime.CONTEXT)
    runner = Mock(image="local", availability=Mock(return_value={"available": True}))
    preflight = Mock(side_effect=[{"status": "runtime_error"}, {"status": "passed"}])
    result = runtime.prepare(runner, preflight, setup=True)
    assert result["available"]
    start = next(c for c in environment if c[:2] == ("colima", "start"))
    assert "--mount" in start and start[-1].endswith("/jobs:w")
    assert ("colima", "stop", "--profile", "forgepad") in environment


def test_timed_out_runtime_command_cleans_up_descendants():
    import sys
    import time

    started = time.monotonic()
    with pytest.raises(ValueError, match="did not respond"):
        runtime.command(
            sys.executable,
            "-c",
            "import subprocess,sys,time; subprocess.Popen([sys.executable,'-c','import time; time.sleep(10)']); time.sleep(10)",
            timeout=1,
        )
    assert time.monotonic() - started < 4


def test_old_default_image_requires_explicit_repair(environment, monkeypatch, tmp_path):
    runner = Mock(image="forgepad-runner:local", availability=Mock(return_value={"available": True}))
    preflight = Mock(return_value={"status": "passed"})
    monkeypatch.setenv("FORGEPAD_RUNNER_RECIPE", str(tmp_path))
    (tmp_path / "Dockerfile").write_text("FROM scratch")
    original = runtime.command

    def old_image(*args, **kwargs):
        result = original(*args, **kwargs)
        if args[:3] == ("docker", "image", "inspect") and not any(
            c[:2] == ("docker", "build") for c in environment
        ):
            result.stdout = "<no value>"
        return result

    monkeypatch.setattr(runtime, "command", old_image)
    with pytest.raises(ValueError, match="Compiler update required"):
        runtime.prepare(runner, preflight)
    preflight.assert_not_called()
    assert not any(c[:2] == ("docker", "build") for c in environment)
    assert runtime.prepare(runner, preflight, setup=True)["available"]
    assert runtime.prepare(runner, preflight)["available"]
    assert [c for c in environment if c[:2] == ("docker", "build")] == [
        ("docker", "build", "-t", runner.image, str(tmp_path))
    ]


def test_repair_keeps_existing_custom_image(environment):
    runner = Mock(image="custom:local", availability=Mock(return_value={"available": True}))
    assert runtime.prepare(runner, Mock(return_value={"status": "passed"}), setup=True)["available"]
    assert not any(c[:2] in (("docker", "image"), ("docker", "build")) for c in environment)
