"""A scripted stand-in for the model API, so tests need no key and no network.

SCRIPT is a JSON list of steps: {"text": "..."} or {"tool": name, "args": {...}}. Requests are logged to MOCK_LOG.
"""
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer

LOG = os.environ.get("MOCK_LOG", "/tmp/mock.log")
SCRIPT = json.loads(os.environ.get("SCRIPT", "[]"))
count = 0


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        global count
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        with open(LOG, "a") as log:
            log.write(json.dumps(body) + "\n")
        step = SCRIPT[count] if count < len(SCRIPT) else {"text": "done"}
        count += 1
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.end_headers()

        def send(choices, **extra):
            chunk = {"id": "x", "object": "chat.completion.chunk", "model": "m", "choices": choices, **extra}
            self.wfile.write(f"data: {json.dumps(chunk)}\n\n".encode())

        if "tool" in step:
            call = {"index": 0, "id": "call00001", "type": "function",
                    "function": {"name": step["tool"], "arguments": json.dumps(step["args"])}}
            send([{"index": 0, "delta": {"role": "assistant", "content": None, "tool_calls": [call]},
                   "finish_reason": "tool_calls"}])
        else:
            send([{"index": 0, "delta": {"role": "assistant", "content": step["text"]}, "finish_reason": "stop"}])
        send([], usage={"prompt_tokens": 1, "completion_tokens": 1, "total_tokens": 2})
        self.wfile.write(b"data: [DONE]\n\n")
        self.wfile.flush()


HTTPServer(("127.0.0.1", 9099), Handler).serve_forever()
