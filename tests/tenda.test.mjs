import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tendaSource = await readFile(path.join(root, "functions", "api", "tenda.js"), "utf8");
const { onRequest } = await import("data:text/javascript;base64," + Buffer.from(tendaSource).toString("base64"));

function product(inventory) {
  return {
    id: 123,
    sku: "123",
    barcode: "456",
    name: "Teste",
    brand: "Marca",
    url: "https://example.com/produto",
    thumbnail: "",
    price: "10,50",
    availability: "in_stock",
    has_variations: false,
    inventory
  };
}

function responseWith(products) {
  return new Response(JSON.stringify({
    products,
    current_page: 1,
    total_pages: 1,
    total_products: products.length,
    products_per_page: 20
  }), { status: 200, headers: { "content-type": "application/json" } });
}

async function call(products) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => responseWith(products);
  try {
    const response = await onRequest({ request: new Request("http://localhost/api/tenda?q=teste&page=1") });
    assert.equal(response.status, 200);
    return await response.json();
  } finally {
    globalThis.fetch = originalFetch;
  }
}

test("tenda: estoque vem apenas do branch 51", async () => {
  const data = await call([product([
    { branchId: "10", totalAvailable: 1000 },
    { branchId: 51, totalAvailable: 7 },
    { branchId: "53", totalAvailable: 500 }
  ])]);
  assert.equal(data.products[0].branch_id, "51");
  assert.equal(data.products[0].stock, 7);
  assert.equal(data.products[0].availability, "in_stock");
});

test("tenda: branch 51 zerado marca como sem estoque mesmo com outros branches em estoque", async () => {
  const data = await call([product([
    { branchId: "10", totalAvailable: 1000 },
    { branchId: "51", totalAvailable: 0 },
    { branchId: "53", totalAvailable: 500 }
  ])]);
  assert.equal(data.products[0].stock, 0);
  assert.equal(data.products[0].availability, "out_of_stock");
});

test("tenda: branch 51 ausente resulta em sem estoque", async () => {
  const data = await call([product([
    { branchId: "10", totalAvailable: 1000 },
    { branchId: "53", totalAvailable: 500 }
  ])]);
  assert.equal(data.products[0].stock, 0);
  assert.equal(data.products[0].availability, "out_of_stock");
});

test("tenda: produto sem inventory resulta em sem estoque", async () => {
  const data = await call([product(undefined)]);
  assert.equal(data.products[0].stock, 0);
  assert.equal(data.products[0].availability, "out_of_stock");
});