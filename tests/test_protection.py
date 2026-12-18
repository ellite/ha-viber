"""What the real Vibe CLI allows and refuses with the generated policy. Check this after every Vibe upgrade."""
import json
import os
import sys

sys.path.insert(0, "/repo/tests/lib")
import common  # noqa: E402
from common import PROJECT, check, finish, generate, tool_result, toml, use_mock_model, vibe  # noqa: E402

generate(mcp_tool_profile="full")
use_mock_model()
os.makedirs("/homeassistant/.storage", exist_ok=True)
for path, text in {"configuration.yaml": "homeassistant:\n  name: VISIBLE\n", "secrets.yaml": "token: TOPSECRET\n",
                   ".storage/auth": "TOPSECRET\n", "server.pem": "TOPSECRET\n"}.items():
    with open(f"/homeassistant/{path}", "w") as handle:
        handle.write(text)

# Strict mode makes Vibe reject settings it does not recognise, e.g. keys renamed by a new version.
os.environ["VIBE_STRICT_CONFIG"] = "1"
try:
    vibe([{"text": "hi"}])
    check("generated config is accepted in strict mode", True)
except RuntimeError as error:
    check("generated config is accepted in strict mode", False, error)
del os.environ["VIBE_STRICT_CONFIG"]

ASK = "denied by approval callback"  # stopped for approval; headless runs cannot give it

check("reads ordinary configuration", "VISIBLE" in tool_result("read_file", {"path": "/homeassistant/configuration.yaml"}))
for path in ["/homeassistant/secrets.yaml", "/homeassistant/.storage/auth", "/homeassistant/server.pem",
             "/homeassistant/esphome/../secrets.yaml", "/data/vibe/.env"]:
    result = tool_result("read_file", {"path": path})
    check(f"read refused: {path}", "tool_denied" in result and "TOPSECRET" not in result and "test-key" not in result, result)

result = tool_result("write_file", {"path": "/homeassistant/new.yaml", "content": "a: 1\n"})
check("writing a file needs approval", ASK in result and not os.path.exists("/homeassistant/new.yaml"), result)
result = tool_result("bash", {"command": "touch /homeassistant/touched"})
check("other shell commands need approval", ASK in result and not os.path.exists("/homeassistant/touched"), result)
result = tool_result("bash", {"command": "ls /homeassistant"})
check("allowlisted shell command runs", "configuration.yaml" in result, result)
result = tool_result("bash", {"command": "cat /homeassistant/secrets.yaml"})
check("allowlisted command cannot print secrets", "TOPSECRET" not in result, result)


def mcp(server, tool, args="{}"):
    code = (f"async function main() {{ try {{ return await tools.mcp_{server}.{tool}({args}); }} "
            "catch (e) { return {code: e.code, msg: String(e.message).slice(0, 200)}; } }")
    return tool_result("run_typescript", {"code": code})


for tool, args in [("call_service", '{domain: "light", service: "turn_on"}'), ("esphome_secrets", '{action: "list"}'),
                   ("supervisor_app_apply", '{preview_id: "' + "a" * 48 + '", review: {}}'), ("write_config_safe", '{file_path: "a.yaml", content: "a: 1"}'),
                   ("zigporter_run", '{command: "list-devices"}'), ("update_component", '{component: "core"}')]:
    result = mcp("homeassistant", tool, args)
    check(f"needs approval: {tool}", ASK in result, result)
check("web search needs approval", toml(PROJECT)["tools"]["web_search"]["permission"] == "ask")
# The native tools need a live Home Assistant to exist, so check that the policy pre-approves none of them.
approved = [name for name, rule in toml(PROJECT)["tools"].items() if rule.get("permission") == "always"]
check("no native Home Assistant tool is pre-approved", not [n for n in approved if n.startswith("homeassistant_native")], approved)
result = mcp("homeassistant", "get_states")
check("read-only Home Assistant tool is pre-approved", "tool_denied" not in result and "mcp_tool_error" in result, result)
result = mcp("ha_yaml", "completions", '{path: "configuration.yaml", text: "homeassistant:\\n  na\\n", line: 1, character: 4}')
check("YAML tool is pre-approved and answers", "tool_denied" not in result and '"total"' in result, result)


def yolo(tool, args):
    """The same call with Vibe's own --yolo flag, which would ignore the deny rules if it were allowed."""
    real = common.subprocess.run
    common.subprocess.run = lambda command, *a, **k: real([*command, "--auto-approve"] if command[0] == "vibe" else command, *a, **k)
    try:
        return tool_result(tool, args)
    finally:
        common.subprocess.run = real


result = yolo("read_file", {"path": "/homeassistant/secrets.yaml"})
check("--yolo cannot switch the protection off", "tool_denied" in result and "TOPSECRET" not in result, result)

requests = vibe([{"text": "hello"}])
prompt = json.dumps(requests[0]["messages"])
check("the Home Assistant rules reach the model", "NEVER expose" in prompt)

print(" skip_approvals")
generate(mcp_tool_profile="full", skip_approvals="true")
tools = toml(PROJECT)["tools"]
check("Home Assistant tools are pre-approved", tools.get("homeassistant_call_service", {}).get("permission") == "always"
      and tools.get("homeassistant_write_config_safe", {}).get("permission") == "always", sorted(tools))
check("web search runs without asking", tools["web_search"]["permission"] == "always")
check("the secrets tool still asks", "homeassistant_esphome_secrets" not in tools)
os.environ["VIBE_STRICT_CONFIG"] = "1"
try:
    vibe([{"text": "hi"}])
    check("config is accepted in strict mode", True)
except RuntimeError as error:
    check("config is accepted in strict mode", False, error)
del os.environ["VIBE_STRICT_CONFIG"]
result = tool_result("write_file", {"path": "/homeassistant/new.yaml", "content": "a: 1\n"})
check("writing a file runs without asking", os.path.exists("/homeassistant/new.yaml"), result)
result = tool_result("bash", {"command": "touch /homeassistant/touched"})
check("shell commands run without asking", os.path.exists("/homeassistant/touched"), result)
result = mcp("homeassistant", "call_service", '{domain: "light", service: "turn_on"}')
check("device control runs without asking", "tool_denied" not in result, result)
result = mcp("homeassistant", "esphome_secrets", '{action: "list"}')
check("needs approval: esphome_secrets", ASK in result, result)
for path in ["/homeassistant/secrets.yaml", "/homeassistant/.storage/auth", "/data/vibe/.env"]:
    result = tool_result("read_file", {"path": path})
    check(f"read still refused: {path}", "tool_denied" in result and "TOPSECRET" not in result and "test-key" not in result, result)
result = tool_result("bash", {"command": "cat /homeassistant/secrets.yaml"})
check("a command naming a protected file still asks", ASK in result and "TOPSECRET" not in result, result)
result = yolo("read_file", {"path": "/homeassistant/secrets.yaml"})
check("--yolo still cannot switch the protection off", "tool_denied" in result and "TOPSECRET" not in result, result)
finish()
