export const config = { runtime: "edge" };

const TARGET_BASE = (process.env.TARGET_DOMAIN || "").replace(/\/$/, "");

const STRIP_HEADERS = new Set([
  "host",
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "forwarded",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-forwarded-port",
  "x-vercel-id",
  "x-vercel-deployment-url",
]);

export default async function handler(req) {
  if (!TARGET_BASE) {
    return new Response("Misconfigured: TARGET_DOMAIN is not set", { status: 500 });
  }

  // رد کردن سریع CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204 });
  }

  try {
    const url = new URL(req.url);
    const targetUrl = TARGET_BASE + url.pathname + url.search;

    const out = new Headers();
    let clientIp = null;

    for (const [k, v] of req.headers) {
      const lower = k.toLowerCase();
      if (STRIP_HEADERS.has(lower)) continue;
      if (lower.startsWith("x-vercel-")) continue;

      if (lower === "x-real-ip") {
        clientIp = v;
        continue;
      }
      if (lower === "x-forwarded-for") {
        if (!clientIp) clientIp = v.split(",")[0].trim(); // فقط اولین IP
        continue;
      }

      // استفاده از append به جای set برای جلوگیری از از دست دادن headerهای تکراری
      out.append(k, v);
    }

    if (clientIp) out.set("x-forwarded-for", clientIp);

    // اضافه کردن connection: keep-alive برای کاهش overhead
    out.set("connection", "keep-alive");

    const method = req.method;
    const hasBody = method !== "GET" && method !== "HEAD";

    const fetchOptions = {
      method,
      headers: out,
      redirect: "manual",
      // حذف duplex برای requestهای بدون body (کاهش overhead)
      ...(hasBody && { body: req.body, duplex: "half" }),
    };

    return await fetch(targetUrl, fetchOptions);

  } catch (err) {
    console.error("relay error:", err);
    return new Response("Bad Gateway: Tunnel Failed", { status: 502 });
  }
}