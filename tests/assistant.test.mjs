import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const chatSource = await readFile(path.join(root, "functions", "api", "chat.js"), "utf8");
const { onRequestPost } = await import("data:text/javascript;base64," + Buffer.from(chatSource).toString("base64"));

const API_KEY = "secret-test-key";

function appContext() {
    return {
        data_atual: "2026-12-19",
        data_exibida: "2026-12-19",
        refeicoes: [
            { id: "cafe", nome: "Café da manhã" },
            { id: "almoco", nome: "Almoço" },
            { id: "jantar", nome: "Jantar" },
            { id: "lanche", nome: "Lanches" }
        ],
        metas: { calorias: 1900, carboidratos: 238, proteina: 95, gordura: 63 },
        diario_do_dia_exibido: {
            cafe: { id: "cafe", nome: "Café da manhã", itens: 2, totais: { calorias: 300, carboidratos: 30, proteina: 20, gordura: 9 } },
            almoco: { id: "almoco", nome: "Almoço", itens: 1, totais: { calorias: 500, carboidratos: 60, proteina: 35, gordura: 12 } }
        },
        totais_dia_exibido: { calorias: 800, carboidratos: 90, proteina: 55, gordura: 21, custo: 12.5 }
    };
}

function groqResponse(message, usage) {
    return new Response(JSON.stringify({
        choices: [{ message }],
        usage: usage || { prompt_tokens: 100, completion_tokens: 10, total_tokens: 110 }
    }), { status: 200, headers: { "content-type": "application/json" } });
}

async function callServer(body, upstream, options = {}) {
    const calls = [];
    const originalFetch = globalThis.fetch;
    const originalLog = console.log;
    const originalError = console.error;
    const logs = [];
    globalThis.fetch = async (url, init) => {
        const parsedBody = init && init.body ? JSON.parse(init.body) : null;
        calls.push({ url: String(url), headers: init ? init.headers : {}, body: parsedBody });
        return upstream(parsedBody, calls.length - 1);
    };
    console.log = (...args) => { logs.push(args.join(" ")); };
    console.error = (...args) => { logs.push(args.join(" ")); };
    try {
        const response = await onRequestPost({
            env: { [options.envName || "GROQ_API_KEY"]: API_KEY },
            request: { json: async () => body }
        });
        const data = await response.json();
        return { response, data, calls, logs };
    } finally {
        globalThis.fetch = originalFetch;
        console.log = originalLog;
        console.error = originalError;
    }
}

function toolNames(body) {
    return (body.tools || []).map((tool) => tool.function.name);
}

function directAnswerRequest(message, extra = {}) {
    return callServer(
        { message, context: appContext(), ...extra },
        () => groqResponse({ role: "assistant", content: "Resposta de teste." })
    );
}

test("1. consultar calorias de alimento existente usa busca e não envia diário", async () => {
    const { data, calls, response } = await directAnswerRequest("Quantas calorias tem o ovo?");
    assert.equal(response.status, 200);
    assert.equal(data.answer, "Resposta de teste.");
    const upstream = calls[0].body;
    const names = toolNames(upstream);
    assert.ok(names.includes("buscar_alimentos"));
    assert.ok(!names.includes("listar_diario"));
    assert.ok(!names.includes("criar_alimento"));
    assert.ok(!upstream.messages[0].content.includes("diario_do_dia_exibido"));
    assert.ok(upstream.messages[0].content.includes("data_atual"));
    assert.equal(upstream.max_completion_tokens, 500);
    assert.equal(upstream.model, "openai/gpt-oss-120b");
    assert.equal(calls[0].url, "https://api.groq.com/openai/v1/chat/completions");
});

test("2. pesquisar alimento na TBCA envia somente buscar_tbca", async () => {
    const { calls } = await directAnswerRequest("Pesquise arroz na TBCA");
    assert.deepEqual(toolNames(calls[0].body), ["buscar_tbca"]);
});

test("3. criar alimento com valores informados pelo usuário", async () => {
    const { calls } = await directAnswerRequest("Crie um alimento chamado Pão da casa com 250 kcal, 50 g de carboidratos, 8 g de proteína e 3 g de gordura por 100 g.");
    const names = toolNames(calls[0].body);
    assert.ok(names.includes("criar_alimento"));
    assert.ok(names.includes("buscar_tbca"));
    assert.ok(!names.includes("registrar_no_diario"));
    assert.ok(!names.includes("copiar_diario"));
    assert.ok(!names.includes("listar_diario"));
});

test("4. criar alimento utilizando dados da TBCA", async () => {
    const { calls } = await directAnswerRequest("Pesquise o feijão na TBCA e crie o alimento com esses dados.");
    const names = toolNames(calls[0].body);
    assert.ok(names.includes("buscar_tbca"));
    assert.ok(names.includes("criar_alimento"));
    assert.ok(!names.includes("registrar_no_diario"));
});

test("5. registrar alimento no diário mantém a sequência de function calling", async () => {
    const firstMessage = {
        role: "assistant",
        content: null,
        tool_calls: [{
            id: "call_1",
            type: "function",
            function: {
                name: "registrar_no_diario",
                arguments: JSON.stringify({ nome_alimento: "Ovo", refeicao: "almoco", quantidade_g: 100 })
            }
        }]
    };
    let round = 0;
    const { data, calls } = await callServer(
        { message: "Registre 100 g de ovo no almoço", context: appContext() },
        () => (round++ === 0
            ? groqResponse(firstMessage, { prompt_tokens: 300, completion_tokens: 40, total_tokens: 340 })
            : groqResponse({ role: "assistant", content: "Ovo registrado no almoço." }, { prompt_tokens: 350, completion_tokens: 15, total_tokens: 365 }))
    );
    assert.equal(data.tool_calls[0].name, "registrar_no_diario");
    assert.equal(data.tool_calls[0].arguments.refeicao, "almoco");
    assert.ok(data.assistant_message.tool_calls[0].id === "call_1");
    assert.ok(toolNames(calls[0].body).includes("registrar_no_diario"));
    assert.ok(!toolNames(calls[0].body).includes("criar_alimento"));

    const second = await callServer(
        {
            context: appContext(),
            messages: [
                { role: "user", content: "Registre 100 g de ovo no almoço" },
                data.assistant_message,
                { role: "tool", tool_call_id: "call_1", content: JSON.stringify({ ok: true, quantidade_g: 100 }) }
            ]
        },
        () => groqResponse({ role: "assistant", content: "Ovo registrado no almoço." })
    );
    assert.equal(second.data.answer, "Ovo registrado no almoço.");
    const upstreamMessages = second.calls[0].body.messages;
    assert.equal(upstreamMessages[1].role, "user");
    assert.equal(upstreamMessages[2].role, "assistant");
    assert.equal(upstreamMessages[3].role, "tool");
    assert.equal(upstreamMessages[3].tool_call_id, "call_1");
    assert.ok(toolNames(second.calls[0].body).includes("registrar_no_diario"));
});

test("6. registrar vários alimentos em uma solicitação", async () => {
    const { calls } = await directAnswerRequest("Registre 100 g de arroz e 100 g de feijão no almoço");
    const names = toolNames(calls[0].body);
    assert.ok(names.includes("registrar_no_diario"));
    assert.ok(names.includes("buscar_alimentos"));
    assert.ok(names.includes("buscar_tbca"));
    assert.ok(!names.includes("copiar_diario"));
    assert.ok(!names.includes("listar_diario"));
});

test("7. copiar diário de ontem para amanhã envia somente copiar_diario", async () => {
    const { calls } = await directAnswerRequest("Copie o diário de ontem para amanhã");
    assert.deepEqual(toolNames(calls[0].body), ["copiar_diario"]);
    assert.ok(!calls[0].body.messages[0].content.includes("diario_do_dia_exibido"));
    assert.ok(calls[0].body.messages[0].content.includes("copiar_diario"));
});

test("8. consultar total de calorias do dia envia listar_diario e diário compacto", async () => {
    const { calls } = await directAnswerRequest("Qual é o total de calorias do dia?");
    assert.deepEqual(toolNames(calls[0].body), ["listar_diario"]);
    const system = calls[0].body.messages[0].content;
    assert.ok(system.includes("diario_do_dia_exibido"));
    assert.ok(system.includes('"cafe":2'));
    assert.ok(system.includes("totais_dia_exibido"));
    assert.ok(!system.includes('"totais":{"calorias":300'));
});

test("9. operação sem refeição preserva regra de perguntar", async () => {
    const { data, calls } = await callServer(
        { message: "Registre 100 g de arroz no diário", context: appContext() },
        () => groqResponse({ role: "assistant", content: "Em qual refeição devo registrar?" })
    );
    assert.equal(data.answer, "Em qual refeição devo registrar?");
    const system = calls[0].body.messages[0].content;
    assert.ok(toolNames(calls[0].body).includes("registrar_no_diario"));
    assert.ok(system.includes("pergunte antes de registrar"));
});

test("10. pergunta simples não exige ferramenta e mantém fallback seguro", async () => {
    const { data, calls } = await directAnswerRequest("Qual é a capital do Brasil?");
    assert.equal(data.answer, "Resposta de teste.");
    assert.deepEqual(toolNames(calls[0].body).sort(), [
        "buscar_alimentos", "buscar_tbca", "copiar_diario", "criar_alimento", "listar_diario", "registrar_no_diario"
    ]);
    assert.equal(calls[0].body.messages.length, 2);
});

test("histórico mantém no máximo 8 turnos, preserva último usuário e pares de ferramenta", async () => {
    const history = [];
    for (let i = 0; i < 10; i++) {
        history.push({ role: "user", content: "Pergunta antiga " + i });
        history.push({ role: "assistant", content: "Resposta antiga " + i });
    }
    history.push({ role: "user", content: "Registre 100 g de ovo no almoço" });
    history.push({
        role: "assistant",
        content: null,
        tool_calls: [{ id: "tc_last", type: "function", function: { name: "registrar_no_diario", arguments: '{"refeicao":"almoco"}' } }]
    });
    history.push({ role: "tool", tool_call_id: "tc_last", content: JSON.stringify({ ok: true }) });

    const { calls } = await callServer(
        { context: appContext(), messages: history },
        () => groqResponse({ role: "assistant", content: "Feito." })
    );
    const sent = calls[0].body.messages;
    assert.equal(sent[0].role, "system");
    assert.ok(sent.length <= 1 + 8 * 2 + 2);
    const conversation = sent.slice(1);
    assert.equal(conversation[0].role, "user");
    assert.ok(!conversation.some((msg) => String(msg.content || "").includes("Pergunta antiga 0")));
    const lastUserIndex = conversation.findLastIndex((msg) => msg.role === "user");
    assert.equal(conversation[lastUserIndex].content, "Registre 100 g de ovo no almoço");
    const assistantIndex = conversation.findIndex((msg) => msg.role === "assistant" && msg.tool_calls);
    assert.ok(assistantIndex > -1);
    assert.equal(conversation[assistantIndex + 1].role, "tool");
    assert.equal(conversation[assistantIndex + 1].tool_call_id, "tc_last");
});

test("histórico remove mensagens de ferramenta órfãs e pares incompletos", async () => {
    const { calls } = await callServer(
        {
            context: appContext(),
            messages: [
                { role: "tool", tool_call_id: "orfao", content: "{}" },
                { role: "user", content: "Quantas calorias tem o ovo?" },
                { role: "assistant", content: null, tool_calls: [{ id: "sem_resposta", type: "function", function: { name: "buscar_alimentos", arguments: '{"consulta":"ovo"}' } }] }
            ]
        },
        () => groqResponse({ role: "assistant", content: "Ok." })
    );
    const conversation = calls[0].body.messages.slice(1);
    assert.ok(!conversation.some((msg) => msg.tool_call_id === "orfao"));
    assert.ok(!conversation.some((msg) => msg.tool_calls));
    assert.equal(conversation[conversation.length - 1].role, "user");
});

test("logs de consumo registram tokens, mensagens, ferramentas e tempo sem expor segredos", async () => {
    const { logs } = await callServer(
        { message: "Quantas calorias tem o ovo?", context: appContext() },
        () => groqResponse({ role: "assistant", content: "Ok." }, { prompt_tokens: 123, completion_tokens: 45, total_tokens: 168 })
    );
    const usageLine = logs.find((line) => line.startsWith("[groq] "));
    assert.ok(usageLine);
    const parsed = JSON.parse(usageLine.slice("[groq] ".length));
    assert.equal(parsed.input_tokens, 123);
    assert.equal(parsed.output_tokens, 45);
    assert.equal(parsed.total_tokens, 168);
    assert.equal(parsed.messages, 2);
    assert.equal(typeof parsed.tool_calls, "number");
    assert.equal(typeof parsed.duration_ms, "number");
    assert.ok(!usageLine.includes(API_KEY));
    assert.ok(!usageLine.includes("ovo"));
});

test("erro 429 da Groq retorna retry_after", async () => {
    const { response, data } = await callServer(
        { message: "Oi", context: appContext() },
        () => new Response(JSON.stringify({ error: { message: "Rate limit, try again in 30s" } }), {
            status: 429,
            headers: { "content-type": "application/json", "retry-after": "30" }
        })
    );
    assert.equal(response.status, 429);
    assert.equal(data.retry_after, 30);
});

test("requisição usa endpoint, modelo e parâmetros da Groq", async () => {
    const { calls } = await directAnswerRequest("Quantas calorias tem o ovo?");
    const upstream = calls[0].body;
    assert.equal(calls[0].url, "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(calls[0].headers.Authorization, `Bearer ${API_KEY}`);
    assert.equal(upstream.model, "openai/gpt-oss-120b");
    assert.equal(upstream.reasoning_effort, "low");
    assert.equal(upstream.max_completion_tokens, 500);
    assert.equal(upstream.tool_choice, "auto");
});

test("adiciona ... no café da manhã seleciona ferramentas de registro", async () => {
    const { calls } = await directAnswerRequest("adiciona 10g de doce de leite junco n ocafe da manha");
    const names = toolNames(calls[0].body);
    assert.deepEqual(names, ["buscar_alimentos", "buscar_tbca", "registrar_no_diario"]);
    assert.ok(calls[0].body.messages[0].content.includes("diario_do_dia_exibido"));
});

test("429 no gpt-oss-120b usa modelo reserva da Groq", async () => {
    let attempt = 0;
    const { response, data, calls } = await callServer(
        { message: "Quantas calorias tem o ovo?", context: appContext() },
        () => {
            attempt++;
            if (attempt === 1) {
                return new Response(JSON.stringify({
                    error: { message: "Rate limit reached, please try again in 3m." }
                }), { status: 429, headers: { "content-type": "application/json" } });
            }
            return groqResponse({ role: "assistant", content: "Resposta pelo reserva." });
        }
    );
    assert.equal(response.status, 200);
    assert.equal(data.answer, "Resposta pelo reserva.");
    assert.equal(calls.length, 2);
    assert.equal(calls[0].body.model, "openai/gpt-oss-120b");
    assert.equal(calls[1].body.model, "openai/gpt-oss-20b");
});

test("erro da API Groq é repassado ao cliente", async () => {
    const { response, data } = await callServer(
        { message: "Oi", context: appContext() },
        () => new Response(JSON.stringify({
            error: { message: "Invalid API Key", type: "invalid_request_error" }
        }), { status: 401, headers: { "content-type": "application/json" } })
    );
    assert.equal(response.status, 401);
    assert.match(data.error, /Invalid API Key/);
});

test("frontend executa lotes independentes em paralelo, deduplica chamadas e registra resumo", async () => {
    const html = await readFile(path.join(root, "index.html"), "utf8");
    assert.ok(html.includes("async function runToolCalls(calls)"));
    assert.ok(html.includes("READ_ONLY_TOOLS"));
    assert.ok(html.includes("Promise.all(pending)"));
    assert.ok(html.includes('Object.create(null)'));
    assert.ok(html.includes("[chat] concluído"));
});

test("scripts inline do frontend são sintaticamente válidos", async () => {
    const html = await readFile(path.join(root, "index.html"), "utf8");
    const scripts = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)];
    assert.ok(scripts.length > 0);
    scripts.forEach((match, index) => {
        assert.doesNotThrow(() => new vm.Script(match[1], { filename: `index-inline-${index + 1}.js` }));
    });
});

test("esquema e prompt do assistente suportam rótulos de quantidade", async () => {
    const { calls } = await directAnswerRequest("crie e registre um alimento no almoço");
    const tools = calls[0].body.tools;
    const criar = tools.find((tool) => tool.function.name === "criar_alimento");
    const registrar = tools.find((tool) => tool.function.name === "registrar_no_diario");
    assert.deepEqual(criar.function.parameters.properties.unidades.items.required, ["nome", "gramas"]);
    assert.ok(registrar.function.parameters.properties.unidade);
    assert.ok(registrar.function.parameters.properties.quantidade_unidades);
    const system = calls[0].body.messages[0].content;
    assert.match(system, /Rótulos de quantidade/);
    assert.match(system, /quantidade_unidades/);
});

test("receitas suportam rótulos de quantidade no cadastro, diário e nuvem", async () => {
    const html = await readFile(path.join(root, "index.html"), "utf8");
    const schema = await readFile(path.join(root, "supabase", "schema.sql"), "utf8");
    assert.match(html, /function recipeFood\(recipe\)[\s\S]*?unidades:foodUnits\(recipe\)/);
    assert.match(html, /id="recipeUnitRows"/);
    assert.match(html, /id="pcRUnitRows"/);
    assert.match(html, /unidades:foodUnits\(item\)/);
    assert.match(html, /unidades:foodUnits\(recipe\)/);
    assert.match(schema, /create table if not exists public\.receitas[\s\S]*?unidades jsonb not null default '\[\]'::jsonb/);
    assert.match(schema, /alter table public\.receitas[\s\S]*?add column if not exists unidades jsonb/);
    assert.match(schema, /insert into public\.receitas \(id, nome, peso_final, porcoes, descricao, unidades\)/);
});

test("rótulos de quantidade calculam plural, gramas e conversão de modo", async () => {
    const html = await readFile(path.join(root, "index.html"), "utf8");
    const start = html.indexOf("function f1(n)");
    const end = html.indexOf("function sum(list)", start);
    assert.ok(start > 0 && end > start);
    const sandbox = {
        normalizeSearchText: (value) => String(value == null ? "" : value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
        calculateNumericExpression: () => null,
        esc: (value) => String(value).replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[char]),
        food: () => null,
        price: () => 0
    };
    vm.createContext(sandbox);
    new vm.Script(html.slice(start, end) + "\nthis.unitsApi = {f1, foodUnits, pluralUnitLabel, unitCountLabel, entryUnitInfo, amountLabel, entryUnitCountLabel, defaultQuantityGrams, selectedUnitFrom, selectedUnitFor, normalizeQtyModeForUnits, quantityInputValueForUnits, quantityHintForUnits, entryUnitsFor, entryQtyMode, entryWithUnit, priceUnitLabel, findPriceUnit, initialPriceUnitName, priceUnitSelectHtml, selectedPriceUnitName};").runInContext(sandbox);
    const api = sandbox.unitsApi;

    const units = JSON.parse(JSON.stringify(api.foodUnits({ unidades: [{ nome: "Pacote", gramas: "80" }, { n: "biscoito", g: "10" }, { n: "pacote", g: 20 }, { n: "", g: 5 }] })));
    assert.deepEqual(units, [{ n: "Pacote", g: 80 }, { n: "biscoito", g: 10 }]);
    assert.equal(api.pluralUnitLabel("biscoito", 1), "biscoito");
    assert.equal(api.pluralUnitLabel("biscoito", 2), "biscoitos");
    assert.equal(api.pluralUnitLabel("porção", 3), "porções");
    assert.equal(api.unitCountLabel(80, "pacote", 80), "1 pacote");
    assert.equal(api.unitCountLabel(120, "porção", 40), "3 porções");
    assert.equal(api.amountLabel({ g: 80, un: "pacote", ug: 80 }), "1 pacote (80 g)");
    assert.equal(api.amountLabel({ g: 30, un: "biscoito", ug: 10 }), "3 biscoitos (30 g)");
    assert.equal(api.amountLabel({ g: 50 }), "50 g");
    assert.equal(api.amountLabel({ g: 1, quickEntry: true }), "porção");
    assert.equal(api.entryUnitCountLabel({ g: 160, un: "pacote", ug: 80 }), "2 pacotes");
    assert.equal(api.entryUnitCountLabel({ g: 160 }), "");

    assert.equal(api.normalizeQtyModeForUnits(units, "u:1"), "u:1");
    assert.equal(api.normalizeQtyModeForUnits(units, "u:9"), "u:0");
    assert.equal(api.normalizeQtyModeForUnits(units, "g"), "g");
    assert.equal(api.quantityInputValueForUnits(units, 120, "u:0"), "1.5");
    assert.equal(api.quantityInputValueForUnits(units, 120, "u:1"), "12");
    assert.equal(api.quantityInputValueForUnits(units, 120, "g"), "120");
    assert.equal(api.quantityHintForUnits(units, 120, "u:0"), "= 120 g");
    assert.equal(api.quantityHintForUnits(units, 120, "g"), "");
    assert.deepEqual(JSON.parse(JSON.stringify(api.entryWithUnit({ g: 80 }, units, "u:0"))), { g: 80, un: "Pacote", ug: 80 });
    assert.deepEqual(JSON.parse(JSON.stringify(api.entryWithUnit({ g: 80, un: "Pacote", ug: 80 }, units, "g"))), { g: 80 });

    const extended = api.entryUnitsFor({ unidades: units }, { un: "caixa", ug: 160 });
    assert.equal(extended.length, 3);
    assert.equal(api.entryQtyMode(extended, { un: "caixa", ug: 160 }), "u:2");
    assert.equal(api.entryQtyMode(extended, { g: 100 }), "g");

    const priceUnits = [{ n: "pacote", g: 80 }, { n: "porção", g: 40 }];
    assert.equal(api.priceUnitLabel(priceUnits[0]), "1 pacote (80 g)");
    assert.equal(api.initialPriceUnitName(priceUnits, 80), "pacote");
    assert.equal(api.initialPriceUnitName(priceUnits, 100), "");
    assert.equal(api.findPriceUnit(priceUnits, "PORÇÃO").g, 40);
    assert.equal(api.findPriceUnit(priceUnits, "caixa"), null);
    assert.equal(api.selectedPriceUnitName({ value: "u:pacote" }), "pacote");
    assert.equal(api.selectedPriceUnitName({ value: "g" }), "");
    const selectHtml = api.priceUnitSelectHtml(priceUnits, "pacote", 'id="price"');
    assert.ok(selectHtml.includes('<option value="u:pacote" selected>1 pacote (80 g)</option>'));
    assert.ok(selectHtml.includes('<option value="g">gramas (digitar)</option>'));
    assert.ok(!selectHtml.includes('value="g" selected'));
});

test("busca com | funciona como OU no frontend e na TBCA", async () => {
    const html = await readFile(path.join(root, "index.html"), "utf8");
    const start = html.indexOf("function normalizeSearchText(value)");
    const end = html.indexOf("function foodPortionGrams", start);
    assert.ok(start > 0 && end > start);
    const sandbox = {};
    vm.createContext(sandbox);
    new vm.Script(html.slice(start, end) + "\nthis.matches = matchesSearch;").runInContext(sandbox);
    const matches = sandbox.matches;

    assert.equal(matches("Frango grelhado", "frango|ovo"), true);
    assert.equal(matches("Ovo cozido", "frango|ovo"), true);
    assert.equal(matches("Arroz branco", "frango|ovo"), false);
    assert.equal(matches("Peito de frango", "peito frango|ovo"), true);
    assert.equal(matches("Peito de frango", "peito ovo|arroz"), false);
    assert.equal(matches("Arroz branco", "peito ovo|arroz"), true);
    assert.equal(matches("Ovo cozido", "'ovo cozido'|frango"), true);
    assert.equal(matches("Ovo frito", "'ovo cozido'|frango"), false);
    assert.equal(matches("Feijão preto", "feijao|arroz"), true);

    const tbcaSource = await readFile(path.join(root, "functions", "api", "tbca.js"), "utf8");
    const { onRequest } = await import("data:text/javascript;base64," + Buffer.from(tbcaSource).toString("base64"));
    const originalFetch = globalThis.fetch;
    let requested;
    globalThis.fetch = async (url) => {
        requested = new URL(url);
        return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    };
    try {
        const response = await onRequest({
            request: new Request("https://example.test/api/tbca?q=" + encodeURIComponent("frango|ovo cozido")),
            env: { SUPABASE_URL: "https://example.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "service-key" }
        });
        assert.equal(response.status, 200);
        assert.equal(requested.searchParams.get("or"), "(busca.ilike.*frango*,and(busca.ilike.*ovo*,busca.ilike.*cozido*))");
        assert.equal(requested.searchParams.get("and"), null);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test("ordenação de alimentos usa os valores exibidos conforme a porção calculada", async () => {
    const html = await readFile(path.join(root, "index.html"), "utf8");
    const start = html.indexOf("function pcPortionGrams");
    const end = html.indexOf("function pcFilterBarHtml", start);
    assert.ok(start > 0 && end > start);
    const sandbox = {
        normalizeSearchText: (value) => String(value == null ? "" : value).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
        price: (f) => f.kg || 0,
        recipeFood: (f) => f
    };
    vm.createContext(sandbox);
    new vm.Script(html.slice(start, end) + "\nthis.sortList = pcSortList;").runInContext(sandbox);
    const foods = [
        { id: "a", n: "A", k: 100, c: 10, p: 5, g: 10, kg: 20 },
        { id: "b", n: "B", k: 500, c: 30, p: 10, g: 20, kg: 40 },
        { id: "c", n: "C", k: 200, c: 20, p: 20, g: 5, kg: 10 }
    ];
    const ids = (rows) => rows.map((f) => f.id);
    assert.deepEqual(ids(sandbox.sortList(foods, "g", 1, "g", 100, false)), ["c", "a", "b"]);
    assert.deepEqual(ids(sandbox.sortList(foods, "g", 1, "kcal", 100, false)), ["c", "b", "a"]);
    assert.deepEqual(ids(sandbox.sortList(foods, "g", -1, "kcal", 100, false)), ["a", "b", "c"]);
    assert.deepEqual(ids(sandbox.sortList(foods, "p", 1, "kcal", 100, false)), ["b", "a", "c"]);
});
