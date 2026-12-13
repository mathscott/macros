function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

async function supabaseRequest(apiUrl, apiKey, path, options) {
  var headers = {
    "apikey": apiKey,
    "Accept": "application/json"
  };
  if (/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(apiKey)) {
    headers.Authorization = "Bearer " + apiKey;
  }
  Object.assign(headers, options && options.headers || {});
  var response = await fetch(
    apiUrl + "/rest/v1/" + path,
    Object.assign({}, options || {}, {headers: headers})
  );
  var text = await response.text(), result;
  try {
    result = text ? JSON.parse(text) : null;
  } catch (error) {
    throw new Error("Supabase retornou uma resposta inválida (HTTP " + response.status + ").");
  }
  if (!response.ok) {
    throw new Error(result && result.message || "Erro do Supabase (HTTP " + response.status + ").");
  }
  return result;
}

async function supabaseRequestAll(apiUrl, apiKey, path) {
  var rows = [], offset = 0, pageSize = 1000, page;
  do {
    page = await supabaseRequest(
      apiUrl,
      apiKey,
      path + (path.indexOf("?") >= 0 ? "&" : "?") +
        "limit=" + pageSize + "&offset=" + offset
    );
    if (!Array.isArray(page)) {
      throw new Error("Supabase retornou uma lista inválida.");
    }
    rows = rows.concat(page);
    offset += page.length;
  } while (page.length > 0);
  return rows;
}

export async function onRequest(context) {
  var request = context.request, env = context.env;
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    return jsonResponse(503, {
      error: "Configure SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY nas variáveis do Cloudflare Pages."
    });
  }

  var apiUrl;
  try {
    var supabaseUrl = new URL(env.SUPABASE_URL);
    if (supabaseUrl.protocol !== "https:") throw new Error();
    apiUrl = supabaseUrl.origin;
  } catch (error) {
    return jsonResponse(503, {error: "SUPABASE_URL precisa ser uma URL HTTPS válida."});
  }

  if (request.method === "GET") {
    try {
      var results = await Promise.all([
        supabaseRequestAll(apiUrl, env.SUPABASE_SERVICE_ROLE_KEY, "alimentos?select=*&order=nome.asc"),
        supabaseRequestAll(apiUrl, env.SUPABASE_SERVICE_ROLE_KEY, "dias?select=*&order=data.asc"),
        supabaseRequestAll(apiUrl, env.SUPABASE_SERVICE_ROLE_KEY, "refeicoes?select=*&order=ordem.asc"),
        supabaseRequestAll(apiUrl, env.SUPABASE_SERVICE_ROLE_KEY, "consumo?select=*"),
        supabaseRequestAll(apiUrl, env.SUPABASE_SERVICE_ROLE_KEY, "receitas?select=*&order=nome.asc"),
        supabaseRequestAll(apiUrl, env.SUPABASE_SERVICE_ROLE_KEY, "receita_ingredientes?select=*"),
        supabaseRequest(apiUrl, env.SUPABASE_SERVICE_ROLE_KEY, "app_config?select=refeicoes&id=eq.global")
      ]);
      return jsonResponse(200, {
        foods: results[0] || [],
        days: results[1] || [],
        meals: results[2] || [],
        consumption: results[3] || [],
        recipes: results[4] || [],
        recipeIngredients: results[5] || [],
        config: results[6] && results[6][0] || null
      });
    } catch (error) {
      console.error("Erro ao carregar dados do Supabase:", error);
      return jsonResponse(502, {error: error.message});
    }
  }

  if (request.method === "POST") {
    var payload;
    try {
      payload = await request.json();
    } catch (error) {
      return jsonResponse(400, {error: "Envie um corpo JSON válido."});
    }
    if (!payload || !Array.isArray(payload.alimentos) || !Array.isArray(payload.dias) ||
      !Array.isArray(payload.receitas)) {
      return jsonResponse(400, {error: "O JSON precisa conter as listas alimentos, dias e receitas."});
    }
    try {
      await supabaseRequest(apiUrl, env.SUPABASE_SERVICE_ROLE_KEY, "rpc/save_app_state", {
        method: "POST",
        headers: {"Content-Type": "application/json"},
        body: JSON.stringify({p_payload: payload})
      });
      return jsonResponse(200, {saved: true});
    } catch (error) {
      console.error("Erro ao salvar dados no Supabase:", error);
      return jsonResponse(502, {error: error.message});
    }
  }

  return jsonResponse(405, {error: "Método não permitido."});
}
