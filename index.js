export default {
  async fetch(req) {
    const url = new URL(req.url);

    if (req.headers.get("Upgrade") !== "websocket") {
      return new Response("WebSocket endpoint only", { status: 400 });
    }

    let target = url.searchParams.get("target");

    if (!target) {
      return new Response("Missing ?target=", { status: 400 });
    }

    // Normalize protocol
    if (!target.startsWith("ws://") && !target.startsWith("wss://")) {
      target = "wss://" + target;
    }

    // Optional subprotocol passthrough
    const protocol = req.headers.get("Sec-WebSocket-Protocol");

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    server.accept();

    let upstream;
    let isOpen = false;
    const queue = [];

    try {
      upstream = protocol
        ? new WebSocket(target, protocol)
        : new WebSocket(target);
    } catch (err) {
      server.close(1011, "Upstream init failed");
      return new Response(null, { status: 101, webSocket: client });
    }

    // ===== Upstream open =====
    upstream.addEventListener("open", () => {
      isOpen = true;

      // flush queued messages
      while (queue.length) {
        upstream.send(queue.shift());
      }
    });

    // ===== Client -> Upstream =====
    server.addEventListener("message", (event) => {
      try {
        if (isOpen) {
          upstream.send(event.data);
        } else {
          queue.push(event.data);
        }
      } catch (e) {
        server.close(1011, "Send failure");
      }
    });

    // ===== Upstream -> Client =====
    upstream.addEventListener("message", (event) => {
      try {
        server.send(event.data);
      } catch {}
    });

    // ===== Close handling =====
    const closeAll = (code = 1000, reason = "") => {
      try { server.close(code, reason); } catch {}
      try { upstream.close(code, reason); } catch {}
    };

    server.addEventListener("close", () => closeAll());
    upstream.addEventListener("close", (e) => closeAll(e.code, e.reason));

    // ===== Error handling =====
    upstream.addEventListener("error", () => {
      closeAll(1011, "Upstream error");
    });

    // ===== Return WS upgrade =====
    return new Response(null, {
      status: 101,
      webSocket: client
    });
  }
};
