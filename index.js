export default {
  async fetch(req, env, ctx) {
    if (req.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket only", { status: 400 });
    }

    const url = new URL(req.url);
    let target = url.searchParams.get("target");

    if (!target) {
      return new Response("Missing ?target=wss://...", { status: 400 });
    }

    // Basic validation (only allow ws/wss)
    if (!target.startsWith("wss://") && !target.startsWith("ws://")) {
      return new Response("Invalid target protocol", { status: 400 });
    }

    // Optional: force wss (recommended)
    target = target.replace("ws://", "wss://");

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    server.accept();

    let upstream;
    try {
      upstream = new WebSocket(target);
    } catch (e) {
      server.close(1011, "Failed to connect upstream");
      return new Response(null, { status: 101, webSocket: client });
    }

    let upstreamOpen = false;

    upstream.addEventListener("open", () => {
      upstreamOpen = true;
    });

    // client -> upstream
    server.addEventListener("message", (event) => {
      if (upstreamOpen) {
        upstream.send(event.data);
      }
    });

    // upstream -> client
    upstream.addEventListener("message", (event) => {
      try {
        server.send(event.data);
      } catch {}
    });

    // close handling
    server.addEventListener("close", () => {
      try { upstream.close(); } catch {}
    });

    upstream.addEventListener("close", () => {
      try { server.close(); } catch {}
    });

    upstream.addEventListener("error", () => {
      try { server.close(1011, "Upstream error"); } catch {}
    });

    return new Response(null, {
      status: 101,
      webSocket: client,
    });
  },
};
