const ALLOWED_MODELS = new Set([
  "@cf/cloudflare/clef-flash",
  "@cf/cloudflare/clef",
  "@cf/cloudflare/clef-2",
]);

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...CORS_HEADERS,
    },
  });
}

async function verifyAuth(request, env) {
  const expectedToken =
    typeof env.CLEF_WORKER_AUTH_TOKEN === "string" ? env.CLEF_WORKER_AUTH_TOKEN.trim() : "";
  if (!expectedToken) {
    return true;
  }
  const authHeader = request.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return false;
  }
  const provided = authHeader.slice("Bearer ".length).trim();
  if (!provided) {
    return false;
  }
  const encoder = new TextEncoder();
  const [providedDigest, expectedDigest] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expectedToken)),
  ]);
  return crypto.subtle.timingSafeEqual(providedDigest, expectedDigest);
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    if (request.method === "GET" && (url.pathname === "/health" || url.pathname === "/")) {
      return jsonResponse({
        ok: true,
        service: "bitwarden-clef-proxy",
        defaultModel: env.DEFAULT_CLEF_MODEL || "@cf/cloudflare/clef-flash",
      });
    }

    if (request.method !== "POST") {
      return jsonResponse({ error: "Method Not Allowed" }, 405);
    }

    if (!(await verifyAuth(request, env))) {
      return jsonResponse({ error: "Unauthorized" }, 401);
    }

    if (!env.AI || typeof env.AI.run !== "function") {
      return jsonResponse({ error: "Workers AI binding `AI` is not configured." }, 500);
    }

    let payload;
    try {
      payload = await request.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON request body." }, 400);
    }

    if (!payload || typeof payload.state !== "string" || typeof payload.questions !== "object") {
      return jsonResponse(
        { error: "Request body must contain `state` (string) and `questions` (object)." },
        400,
      );
    }

    const requestedModel =
      typeof payload.model === "string" && ALLOWED_MODELS.has(payload.model.trim())
        ? payload.model.trim()
        : env.DEFAULT_CLEF_MODEL || "@cf/cloudflare/clef-flash";

    try {
      const decision = await env.AI.run(requestedModel, {
        state: payload.state,
        questions: payload.questions,
      });

      return jsonResponse({
        model: requestedModel,
        ...(decision && typeof decision === "object" ? decision : { result: decision }),
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return jsonResponse({ error: message }, 502);
    }
  },
};
