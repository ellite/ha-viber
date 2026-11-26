"""The Assist integration installer must never overwrite files it does not own."""
import json
import shutil
import subprocess
import sys

sys.path.insert(0, "/repo/tests/lib")
from common import check, finish  # noqa: E402


def install(config):
    status = f"{config}.status.json"
    run = subprocess.run(["python3", "/opt/ha-assist/install.py", "--config", config, "--status-file", status],
                         capture_output=True, text=True)
    with open(status) as handle:
        return run.returncode, json.load(handle)


for path in ["/tmp/new", "/tmp/manual/custom_components/vibe_assist"]:
    shutil.os.makedirs(path, exist_ok=True)
check("installs into a clean config", install("/tmp/new")[1]["action"] == "installed")
check("second run changes nothing", install("/tmp/new")[1]["action"] == "unchanged")
with open("/tmp/new/custom_components/vibe_assist/const.py", "a") as handle:
    handle.write("# local edit\n")
code, status = install("/tmp/new")
check("refuses to overwrite a local edit", code != 0 and status["reason"] == "modified", status)
with open("/tmp/manual/custom_components/vibe_assist/manifest.json", "w") as handle:
    handle.write("{}")
code, status = install("/tmp/manual")
check("refuses to overwrite a manual copy", code != 0 and status["reason"] == "unmanaged", status)
finish()
