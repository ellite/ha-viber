"""Options -> generated configuration, the token, tool profiles, and the translation files."""
import glob
import json
import os
import re
import subprocess
import sys

sys.path.insert(0, "/repo/tests/lib")
from common import PROJECT, check, finish, generate, toml  # noqa: E402

TOKEN = "test-access-token"
TOKEN_FILE = "/run/s6/container_environment/HA_ACCESS_TOKEN"


def server():
    """Start the Home Assistant MCP server exactly as the generated config says; return (tools, its environment)."""
    spec = next(s for s in toml(PROJECT)["mcp_servers"] if s["name"] == "homeassistant")
    process = subprocess.Popen([spec["command"], *spec["args"]], env={"PATH": "/command:/usr/local/bin:/usr/bin:/bin"},
                               stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    init = {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "t", "version": "1"}}
    for message in [{"id": 1, "method": "initialize", "params": init}, {"method": "notifications/initialized"},
                    {"id": 2, "method": "tools/list"}]:
        process.stdin.write(json.dumps({"jsonrpc": "2.0", **message}) + "\n")
    process.stdin.flush()
    tools = []
    for line in process.stdout:
        reply = json.loads(line)
        if reply.get("id") == 2:
            tools = [tool["name"] for tool in reply["result"]["tools"]]
            break
    with open(f"/proc/{process.pid}/environ") as handle:
        environment = dict(item.split("=", 1) for item in handle.read().split("\0") if "=" in item)
    process.kill()
    process.wait()
    return tools, environment


for profile, screenshot, token in [("full", "true", TOKEN), ("full", "false", TOKEN), ("full", "false", ""),
                                   ("full", "true", ""), ("compact", "true", TOKEN)]:
    print(f" profile={profile} screenshots={screenshot} token={'set' if token else 'empty'}")
    generate(mcp_tool_profile=profile, screenshot_enabled=screenshot, access_token=token, z2m_url="http://z2m.test:8080")
    tools, environment = server()
    check("profile reaches the server", environment.get("OPENCODE_MCP_TOOL_PROFILE") == profile, environment)
    check("Zigbee2MQTT address reaches the server", environment.get("Z2M_URL") == "http://z2m.test:8080")
    check("token reaches the server only when set", environment.get("HA_ACCESS_TOKEN", "") == token)
    expected = profile == "full" and screenshot == "true" and bool(token)
    check(f"screenshot tool listed: {expected}", ("screenshot_url" in tools) == expected, len(tools))
    check("token file is private or absent", (os.stat(TOKEN_FILE).st_mode & 0o777) == 0o600 if token else not os.path.exists(TOKEN_FILE))
    with open(PROJECT) as handle:
        check("token is not in the config file", TOKEN not in handle.read())

print(" options saved by an older version (new keys missing)")
generate(mcp_tool_profile="full")
config = toml(PROJECT)
check("all three MCP servers are on by default", [s["name"] for s in config["mcp_servers"]] == ["homeassistant", "homeassistant_native", "ha_yaml"])
check("secret protection is on by default", "**/secrets.yaml" in config["tools"]["read_file"]["denylist"])
check("the default agent asks", config["default_agent"] == "ask")

print(" translations")


def yq(expression, path):
    return subprocess.run(["yq", "-r", expression, path], capture_output=True, text=True, check=True).stdout.split()


def leaves(data, prefix=""):
    for key, value in data.items():
        yield from leaves(value, f"{prefix}{key}.") if isinstance(value, dict) else [(prefix + key, value)]


options = sorted(yq(".schema | keys | .[]", "/repo/vibe/config.yaml"))
for path in sorted(glob.glob("/repo/vibe/translations/*.yaml")):
    check(f"every option is described in {os.path.basename(path)}", sorted(yq(".configuration | keys | .[]", path)) == options)
base = "/repo/vibe/rootfs/opt/ha-assist/custom_components/vibe_assist"
load = lambda path: dict(leaves(json.load(open(path, encoding="utf-8"))))
english = load(f"{base}/translations/en.json")
check("strings.json matches en.json", load(f"{base}/strings.json") == english)
for path in sorted(glob.glob(f"{base}/translations/*.json")):
    other = load(path)
    links = lambda text: (re.findall(r"\]\(([^)]*)\)", text), text.count("**"))
    check(f"integration texts complete in {os.path.basename(path)}",
          other.keys() == english.keys() and all(links(other[k]) == links(english[k]) for k in english))
finish()
