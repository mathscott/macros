function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: {"Content-Type": "application/json; charset=utf-8", "Cache-Control": "public, max-age=300"}
  });
}

function priceNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  var text = String(value == null ? "" : value).trim();
  if (text.indexOf(",") >= 0) text = text.replace(/\./g, "").replace(",", ".");
  var number = Number(text);
  return Number.isFinite(number) ? number : 0;
}

function safeUrl(value) {
  return /^https?:\/\//i.test(value || "") ? value : "";
}

var BRANCH_ID = "51";

function branchStock(product) {
  var inventory = Array.isArray(product.inventory) ? product.inventory : [];
  for (var i = 0; i < inventory.length; i++) {
    var item = inventory[i];
    if (item && String(item.branchId) === BRANCH_ID) {
      var quantity = Number(item.totalAvailable);
      return Number.isFinite(quantity) ? Math.max(0, quantity) : 0;
    }
  }
  return 0;
}

export async function onRequest(context) {
  if (context.request.method !== "GET") return jsonResponse(405, {error: "Método não permitido."});
  var params = new URL(context.request.url).searchParams;
  var query = (params.get("q") || "").trim().slice(0, 120);
  var page = Math.max(1, Math.floor(Number(params.get("page")) || 1));
  if (!query) return jsonResponse(400, {error: "Informe o nome do produto."});
  try {
    var target = "https://api.tendaatacado.com.br/api/public/store/search?" + new URLSearchParams({query: query, page: String(page)}).toString();
    var response = await fetch(target, {
      headers: {Accept: "application/json", "User-Agent": "Mozilla/5.0 (compatible; MacrosApp/1.0)"}
    });
    var text = await response.text(), data;
    try { data = text ? JSON.parse(text) : {}; } catch (error) { throw new Error("Resposta inválida da Tenda Atacado."); }
    if (!response.ok) throw new Error(data.message || "Erro da Tenda Atacado (HTTP " + response.status + ").");
    var products = (Array.isArray(data.products) ? data.products : []).map(function(product) {
      var stock = branchStock(product);
      return {
        id: product.id,
        sku: product.sku || "",
        barcode: product.barcode || "",
        name: product.name || "",
        brand: product.brand || "",
        url: safeUrl(product.url),
        thumbnail: safeUrl(product.thumbnail),
        price: priceNumber(product.price),
        branch_id: BRANCH_ID,
        stock: stock,
        availability: stock > 0 ? "in_stock" : "out_of_stock",
        has_variations: !!product.has_variations
      };
    });
    return jsonResponse(200, {
      current_page: Math.max(1, Number(data.current_page) || page),
      total_pages: Math.max(0, Number(data.total_pages) || 0),
      total_products: Math.max(0, Number(data.total_products) || 0),
      products_per_page: Math.max(0, Number(data.products_per_page) || 0),
      products: products
    });
  } catch (error) {
    console.error("Erro ao buscar preços na Tenda Atacado:", error);
    return jsonResponse(502, {error: error.message || "Erro ao buscar preços na Tenda Atacado."});
  }
}
