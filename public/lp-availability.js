// Temporary owner-requested pause. Set to false and deploy to restore the
// existing campaign documents, forms and sitemap entries without recreating them.
export const admissionsCampaignsPaused = true;

export function isAdmissionsCampaignPath(pathname) {
  return pathname === "/lp" || pathname === "/lp.html" || pathname.startsWith("/lp/");
}

export const admissionsPauseHtml = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Temporarily unavailable | DekhoCampus</title>
<style>body{margin:0;background:#f8fafc;color:#172033;font-family:system-ui,sans-serif}main{max-width:40rem;margin:15vh auto;padding:2rem;line-height:1.6}h1{font-size:clamp(1.6rem,5vw,2.2rem);line-height:1.2}a{color:#244cc0}</style></head>
<body><main><h1>This page is temporarily unavailable</h1><p>Please visit the DekhoCampus website to explore colleges, courses and exams.</p><a href="/">Go to DekhoCampus</a></main></body></html>`;

export function admissionsPausedResponse(request) {
  const headers = {
    "cache-control": "no-store, max-age=0",
    "retry-after": "3600",
  };
  if (new URL(request.url).pathname === "/v1/functions/lp-enquiry") {
    const response = Response.json({ error: "This enquiry form is temporarily unavailable." }, { status: 503, headers });
    return request.method === "HEAD" ? new Response(null, { status: response.status, headers: response.headers }) : response;
  }
  return new Response(request.method === "HEAD" ? null : admissionsPauseHtml, {
    status: 503,
    headers: { ...headers, "content-type": "text/html; charset=utf-8" },
  });
}
