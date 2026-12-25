function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: {"Content-Type": "application/json", "Cache-Control": "public, max-age=3600"}
  });
}

export async function onRequest(context) {
  var env = context.env;
  if (context.request.method !== "GET") return jsonResponse(405, {error: "Método não permitido."});
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse(503, {error: "Configure as variáveis do Supabase no Cloudflare Pages."});
  }
  var apiUrl;
  try {
    var projectUrl = new URL(env.SUPABASE_URL);
    if (projectUrl.protocol !== "https:") throw new Error();
    apiUrl = projectUrl.origin;
  } catch (error) {
    return jsonResponse(503, {error: "SUPABASE_URL precisa ser uma URL HTTPS válida."});
  }
  try {
    var headers = {apikey: env.SUPABASE_SERVICE_ROLE_KEY, Accept: "application/json"};
    if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(env.SUPABASE_SERVICE_ROLE_KEY)) {
      headers.Authorization = "Bearer " + env.SUPABASE_SERVICE_ROLE_KEY;
    }
    var params = new URLSearchParams(context.request.url ? new URL(context.request.url).search : "");
    var rawQuery = (params.get("q") || "").trim();
    var limit = Math.min(100, Math.max(1, Number(params.get("limit")) || 40));
    var offset = Math.max(0, Math.floor(Number(params.get("offset")) || 0));
    var queryParams = new URLSearchParams({select: "*", order: "alimento.asc", limit: String(limit + 1), offset: String(offset)});
    if (rawQuery.length >= 2 && rawQuery.charAt(0) === "'" && rawQuery.charAt(rawQuery.length - 1) === "'") {
      var phrase = rawQuery.slice(1, -1).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
        .replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();
      if (phrase) queryParams.set("busca", 'ilike."*' + phrase.replace(/\\/g, "\\\\").replace(/"/g, '\\"') + '*"');
    } else {
      var query = rawQuery.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      var words = query.split(/\s+/).map(function(word) { return word.replace(/[^a-z0-9]/g, ""); }).filter(Boolean).slice(0, 8);
      if (words.length) queryParams.set("and", "(" + words.map(function(word) { return "busca.ilike.*" + word + "*"; }).join(",") + ")");
    }
    var response = await fetch(apiUrl + "/rest/v1/alimentos_tbca_macros?" + queryParams.toString(), {headers: headers});
    var text = await response.text(), rows;
    try { rows = text ? JSON.parse(text) : []; } catch (error) { throw new Error("Resposta inv?lida do Supabase."); }
    if (!response.ok) throw new Error(rows && rows.message || "Erro do Supabase (HTTP " + response.status + ").");
    var hasMore = rows.length > limit;
    if (hasMore) rows = rows.slice(0, limit);
    return jsonResponse(200, {foods: rows, hasMore: hasMore});
  } catch (error) {
    console.error("Erro ao carregar TBCA:", error);
    return jsonResponse(502, {error: error.message});
  }
}
