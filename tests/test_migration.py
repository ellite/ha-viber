"""Startup must leave the user's own config valid and keep their settings."""
import glob
import sys

sys.path.insert(0, "/repo/tests/lib")
from common import USER_CONFIG, check, finish, generate, toml  # noqa: E402

OURS = 'name = "ha"\ntransport = "stdio"\ncommand = "/command/with-contenv"\nargs = ["node", "/opt/ha-mcp-server/index.js"]\n'
THEIRS = 'name = "mine"\ntransport = "stdio"\ncommand = "uvx"\nargs = ["mcp-server-fetch"]\n'
KEPT = 'active_model = "x"\n'
CASES = {
    "old built-in servers with sub-tables": KEPT + f'\n[[mcp_servers]]\n{OURS}\n[mcp_servers.env]\nA = "1"\n\n[[mcp_servers]]\n{THEIRS}\n[mcp_servers.env]\nDEBUG = "1"\n\n[tools.bash]\npermission = "ask"\n',
    "orphaned sub-table": KEPT + f'\n[mcp_servers.env]\nA = "1"\n\n[[mcp_servers]]\n{THEIRS}\n[tools.bash]\npermission = "ask"\n',
}

generate()
for label, text in CASES.items():
    print(f" {label}")
    with open(USER_CONFIG, "w") as handle:
        handle.write(text)
    generate()
    try:
        config = toml(USER_CONFIG)
    except Exception as error:
        check("result is valid TOML", False, error)
        continue
    servers = config.get("mcp_servers", [])
    check("servers are a list holding only the user's own", isinstance(servers, list) and [s["name"] for s in servers] == ["mine"], servers)
    check("other settings survive", config.get("active_model") == "x" and config["tools"]["bash"]["permission"] == "ask", config)
check("a backup was kept", bool(glob.glob(USER_CONFIG + ".*")))
finish()
