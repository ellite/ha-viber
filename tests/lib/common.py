"""Shared helpers. Tests run inside the built image, with the repository mounted read-only at /repo."""
import json
import os
import socket
import subprocess
import sys
import time
import tomllib

PROJECT = "/data/workspace/.vibe/config.toml"
USER_CONFIG = "/data/vibe/config.toml"
failures = []


def check(label, condition, detail=""):
    print(f"  {'ok  ' if condition else 'FAIL'} {label}")
    if not condition:
        failures.append(label)
        if detail:
            print("       " + str(detail)[:600].replace("\n", "\n       "))


def finish():
    sys.exit(1 if failures else 0)


def generate(**options):
    """Run the add-on's startup script with these options; returns its output."""
    options.setdefault("mistral_api_key", "test-key")
    env = {"PATH": os.environ["PATH"], **{f"OPT_{k}": str(v) for k, v in options.items()}}
    run = subprocess.run(["bash", "/repo/tests/lib/generate.sh"], env=env, capture_output=True, text=True)
    if run.returncode:
        raise RuntimeError(run.stderr or run.stdout)
    return run.stdout + run.stderr


def toml(path):
    with open(path, "rb") as handle:
        return tomllib.load(handle)


def use_mock_model():
    with open(USER_CONFIG, "a") as handle:
        handle.write('\nactive_model = "mock"\n[[providers]]\nname = "mockp"\napi_base = "http://127.0.0.1:9099/v1"\n'
                     'api_key_env_var = "MOCK_KEY"\nbackend = "generic"\n'
                     '[[models]]\nname = "mock-model"\nprovider = "mockp"\nalias = "mock"\n')


def vibe(steps):
    """Run the real Vibe CLI headless against the scripted model; returns the logged model requests."""
    if os.path.exists("/tmp/mock.log"):
        os.remove("/tmp/mock.log")
    mock = subprocess.Popen(["python3", "/repo/tests/lib/mock_model.py"], env={**os.environ, "SCRIPT": json.dumps(steps)})
    try:
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", 9099), 0.2).close()
                break
            except OSError:
                time.sleep(0.1)
        env = {**os.environ, "HOME": "/data", "VIBE_HOME": "/data/vibe", "MOCK_KEY": "x"}
        run = subprocess.run(["vibe", "--agent", "ask", "--trust", "--add-dir", "/homeassistant", "-p", "go",
                              "--max-turns", "3"], cwd="/data/workspace", env=env, capture_output=True, text=True,
                             timeout=90)
        if not os.path.exists("/tmp/mock.log"):
            raise RuntimeError("Vibe never called the model:\n" + run.stderr[-1500:])
        with open("/tmp/mock.log") as log:
            return [json.loads(line) for line in log]
    finally:
        mock.terminate()
        mock.wait()


def tool_result(tool, args):
    requests = vibe([{"tool": tool, "args": args}, {"text": "done"}])
    results = [m for m in requests[-1]["messages"] if m["role"] == "tool"]
    return str(results[-1]["content"]) if results else ""
