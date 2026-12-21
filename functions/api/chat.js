const TOOLS = [
    {
        type: "function",
        function: {
            name: "buscar_alimentos",
            description: "Busca alimentos do app (biblioteca, meus alimentos, receitas) por nome ou marca; retorna alimento_id e macros por 100 g.",
            parameters: {
                type: "object",
                properties: {
                    consulta: { type: "string", description: "Nome, parte do nome ou marca." },
                    limite: { type: "integer", minimum: 1, maximum: 20, description: "Máximo de resultados (padrão 10)." }
                },
                required: ["consulta"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "buscar_tbca",
            description: "Busca alimentos na TBCA local e retorna macros por 100 g. Passe o codigo_tbca em criar_alimento ou registrar_no_diario.",
            parameters: {
                type: "object",
                properties: {
                    consulta: { type: "string", description: "Nome do alimento." },
                    limite: { type: "integer", minimum: 1, maximum: 5, description: "Máximo de resultados (padrão 5)." }
                },
                required: ["consulta"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "criar_alimento",
            description: "Cria ou atualiza alimento em 'Meus alimentos' com valores por 100 g. Com codigo_tbca, copia os macros da TBCA. Pode cadastrar rótulos de quantidade (ex.: pacote=80 g, biscoito=10 g).",
            parameters: {
                type: "object",
                properties: {
                    nome: { type: "string", description: "Nome do alimento." },
                    marca: { type: "string", description: "Marca (opcional)." },
                    codigo_tbca: { type: "string", description: "Código TBCA (opcional)." },
                    calorias_100g: { type: "number", description: "kcal por 100 g." },
                    carboidratos_100g: { type: "number", description: "Carboidratos (g) por 100 g." },
                    proteina_100g: { type: "number", description: "Proteína (g) por 100 g." },
                    gordura_100g: { type: "number", description: "Gordura (g) por 100 g." },
                    preco_por_kg: { type: "number", description: "Preço (R$/kg, opcional)." },
                    unidades: {
                        type: "array",
                        description: "Rótulos/unidades de quantidade do alimento (opcional). Ex.: [{nome:'pacote',gramas:80},{nome:'biscoito',gramas:10}].",
                        items: {
                            type: "object",
                            properties: {
                                nome: { type: "string", description: "Rótulo no singular (ex.: pacote, biscoito, porção)." },
                                gramas: { type: "number", description: "Gramas por unidade/rótulo." }
                            },
                            required: ["nome", "gramas"]
                        }
                    }
                }
            }
        }
    },
    {
        type: "function",
        function: {
            name: "registrar_no_diario",
            description: "Adiciona alimento ao diário em uma data e refeição. Use alimento_id, codigo_tbca ou nome_alimento. Para registrar por rótulo/unidade (ex.: 2 pacotes), informe unidade e quantidade_unidades; para gramas, use quantidade_g.",
            parameters: {
                type: "object",
                properties: {
                    alimento_id: { type: "string", description: "ID do alimento." },
                    codigo_tbca: { type: "string", description: "Código TBCA." },
                    nome_alimento: { type: "string", description: "Nome do alimento se não tiver alimento_id." },
                    data: { type: "string", description: "AAAA-MM-DD, 'hoje', 'ontem' ou 'amanha'. Padrão: hoje." },
                    refeicao: { type: "string", description: "ID ou nome da refeição (contexto.refeicoes)." },
                    quantidade_g: { type: "number", description: "Quantidade em gramas (padrão 100) quando informada em gramas ou sem rótulo." },
                    unidade: { type: "string", description: "Rótulo de unidade cadastrado no alimento ou informado pelo usuário (ex.: pacote, biscoito). Use com quantidade_unidades." },
                    quantidade_unidades: { type: "number", description: "Quantidade de unidades/rótulos (ex.: 2 para 2 pacotes). Use junto com unidade." }
                },
                required: ["refeicao"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "copiar_diario",
            description: "Copia alimentos de um dia (origem) para outro (destino) com as mesmas gramas; permite excluir itens/refeições, limitar refeições e substituir ou adicionar no destino.",
            parameters: {
                type: "object",
                properties: {
                    data_origem: { type: "string", description: "AAAA-MM-DD, 'hoje', 'ontem' ou 'amanha'. Padrão: hoje." },
                    data_destino: { type: "string", description: "AAAA-MM-DD, 'hoje', 'ontem' ou 'amanha'." },
                    refeicoes: { type: "array", items: { type: "string" }, description: "Refeições a copiar (id ou nome). Se omitido, todas." },
                    excluir: {
                        type: "array",
                        items: {
                            type: "object",
                            properties: {
                                nome: { type: "string", description: "Nome ou parte do nome a não copiar." },
                                refeicao: { type: "string", description: "Refeição da exclusão (opcional)." }
                            },
                            required: ["nome"]
                        },
                        description: "Itens que não devem ser copiados."
                    },
                    substituir: { type: "boolean", description: "Se true, substitui as refeições no destino. Padrão false." }
                },
                required: ["data_destino"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "listar_diario",
            description: "Lista alimentos, rótulos/unidades, macros e totais do diário de uma data.",
            parameters: {
                type: "object",
                properties: {
                    data: { type: "string", description: "AAAA-MM-DD, 'hoje', 'ontem' ou 'amanha'. Padrão: hoje." }
                }
            }
        }
    }
];

const MAX_TURNS = 8;
const MAX_HISTORY_CHARS = 4000;
const MAX_OUTPUT_TOKENS = 500;
const GROQ_MODELS = ["openai/gpt-oss-120b", "openai/gpt-oss-20b"];

function jsonResponse(status, body) {
    return Response.json(body, { status: status });
}

function parseArguments(raw) {
    if (raw && typeof raw === "object") return raw;
    if (typeof raw !== "string" || !raw.trim()) return {};
    try {
        var parsed = JSON.parse(raw);
        return parsed && typeof parsed === "object" ? parsed : {};
    } catch (error) {
        return {};
    }
}

function truncateText(value, maxChars) {
    var text = value == null ? "" : String(value);
    if (text.length <= maxChars) return text;
    return text.slice(0, maxChars) + "...";
}

function normalizeText(value) {
    return String(value == null ? "" : value)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "");
}

function toolsByName(names) {
    return TOOLS.filter(function (tool) {
        return names.indexOf(tool.function.name) >= 0;
    });
}

function classifyRequest(text) {
    var t = normalizeText(text).trim();
    if (!t) return { intent: "unknown", tools: TOOLS };

    var has = function (re) { return re.test(t); };
    var dayTerm = /\b(hoje|ontem|amanha|dia|diario|refeicao|refeicoes|cafe|almoco|jantar|lanche|manha|tarde|noite)\b/.test(t);
    var copyIntent = (has(/\b(copiar|copia|copie|duplicar|duplique|repetir|repita)\b/) && dayTerm) ||
        (has(/\b(igual|mesmo|colocar|coloque|passar|passe|levar|leve)\b/) && /\bamanha\b/.test(t) && /\b(hoje|ontem)\b/.test(t));
    if (copyIntent) {
        return { intent: "copy", tools: toolsByName(["copiar_diario"]) };
    }

    var registerVerb = has(/\b(registr\w*|adicion\w*|lan[cç]\w*)\b/) ||
        (has(/\b(colocar|coloque|comi|comer)\b/) && dayTerm);
    var createIntent = has(/\b(criar|crie|cria|cadastrar|cadastre|novo alimento|salvar alimento)\b/) ||
        (has(/\b(alimento)\b/) && has(/\b(criar|crie|cadastrar|cadastre)\b/));

    if (createIntent) {
        var names = ["buscar_alimentos", "buscar_tbca", "criar_alimento"];
        if (registerVerb) names.push("registrar_no_diario");
        return { intent: registerVerb ? "create_register" : "create_food", tools: toolsByName(names) };
    }

    if (registerVerb) {
        var registerNames = ["buscar_alimentos", "buscar_tbca", "registrar_no_diario"];
        if (has(/\b(criar|crie|novo)\b/)) registerNames.push("criar_alimento");
        return { intent: "register", tools: toolsByName(registerNames) };
    }

    var tbcaOnly = has(/\btbca\b/);
    var dayQuery = dayTerm && has(/\b(calorias|macros|total|totais|resumo|quanto|quantas|liste|listar|mostrar|ver|consumi|comi|diario)\b/);
    if (tbcaOnly) {
        return { intent: "query_tbca", tools: toolsByName(["buscar_tbca"]) };
    }
    if (dayQuery) {
        return { intent: "query_day", tools: toolsByName(["listar_diario"]) };
    }
    if (has(/\b(calorias?|kcal|macros?|carboidratos?|proteinas?|gorduras?|nutri\w*|informacoes?)\b/) ||
        has(/\b(buscar|busque|procurar|procure|pesquisar|pesquise|lista|listar)\b/)) {
        return { intent: "query_food", tools: toolsByName(["buscar_alimentos", "buscar_tbca"]) };
    }

    return { intent: "unknown", tools: TOOLS };
}

function compactContext(context, includeDiary) {
    var src = context && typeof context === "object" ? context : {};
    var out = {
        data_atual: src.data_atual,
        data_exibida: src.data_exibida,
        metas: src.metas
    };
    if (Array.isArray(src.refeicoes)) {
        out.refeicoes = src.refeicoes.slice(0, 12).map(function (item) {
            if (!item || typeof item !== "object") return item;
            return { id: item.id, nome: item.nome };
        });
    }
    if (includeDiary) {
        if (src.diario_do_dia_exibido && typeof src.diario_do_dia_exibido === "object") {
            var diary = {};
            Object.keys(src.diario_do_dia_exibido).slice(0, 12).forEach(function (key) {
                var meal = src.diario_do_dia_exibido[key];
                if (!meal || typeof meal !== "object") return;
                diary[key] = Array.isArray(meal.itens) ? meal.itens.length : (Number(meal.itens) || 0);
            });
            out.diario_do_dia_exibido = diary;
        }
        if (src.totais_dia_exibido) out.totais_dia_exibido = src.totais_dia_exibido;
    }
    return out;
}

function buildSystemPrompt(context, keepDiary) {
    var contextText = "";
    try {
        contextText = JSON.stringify(compactContext(context, !!keepDiary));
    } catch (error) {
        contextText = "{}";
    }
    return `Você é um assistente de alimentação de um app de diário de macros. Responda em português do Brasil, de forma curta e objetiva.

Fontes: apenas dados do app (diário, biblioteca, meus alimentos, receitas) e TBCA local; sem internet.

Regras:
- Só crie alimentos ou registre no diário quando o usuário pedir.
- Valores nutricionais são por 100 g. Se o usuário informar valores do rótulo, use-os exatamente e não chame buscar_tbca. Sem valores, pesquise no app e na TBCA ao mesmo tempo (chame buscar_alimentos e buscar_tbca juntos); se encontrar, use codigo_tbca em criar_alimento/registrar_no_diario. Se não encontrar, estime com base confiável e avise que é estimativa.
- Converta unidades e porções para gramas (ex.: 1 ovo ≈ 50 g) e informe a conversão quando não estiver usando um rótulo de quantidade cadastrado.
- Rótulos de quantidade: alimentos podem ter unidades cadastradas (ex.: biscoito=10 g, pacote=80 g). Ao criar com rótulos conhecidos, preencha unidades [{nome,gramas}]. Ao registrar por rótulo, informe unidade e quantidade_unidades (ex.: 2 pacotes) em vez de quantidade_g; se o usuário informar em gramas, use quantidade_g. Só use rótulo existente no alimento ou informado pelo usuário; a conversão em gramas é feita pelo app. Ao listar o diário, informe o rótulo/quantidade quando houver.
- Datas em AAAA-MM-DD; aceite hoje/ontem/amanha. Sem data, use hoje (contexto.data_atual), não contexto.data_exibida.
- Refeições: use id ou nome de contexto.refeicoes. Se não informada e não for possível inferir, pergunte antes de registrar.
- Copiar dia ("amanhã igual a hoje" etc.): use copiar_diario em uma única chamada, preenchendo excluir/refeicoes quando indicado. Use substituir=true só se pedir substituição.
- Criar e registrar no mesmo pedido: chame criar_alimento e registrar_no_diario juntos na mesma resposta (nome_alimento se sem alimento_id). Agrupe chamadas independentes para concluir em menos rodadas.
- Nunca diga que criou ou registrou antes do resultado da ferramenta confirmar.
- Se a ferramenta retornar erro ou ambiguidade, corrija ou peça a informação que falta.
- Ao concluir, resuma em uma frase o que foi feito, quantidade, macros e data/refeição.

Contexto do app (JSON):
${contextText || "{}"}`;
}

function sanitizeMessages(messages) {
    if (!Array.isArray(messages)) return [];
    return messages.filter(function (message) {
        return message && (message.role === "user" || message.role === "assistant" || message.role === "tool");
    }).map(function (message) {
        if (message.role === "tool") {
            return {
                role: "tool",
                tool_call_id: String(message.tool_call_id || ""),
                content: String(message.content == null ? "" : message.content)
            };
        }
        if (message.role === "assistant") {
            var out = {
                role: "assistant",
                content: message.content == null ? null : String(message.content)
            };
            if (Array.isArray(message.tool_calls) && message.tool_calls.length) {
                out.tool_calls = message.tool_calls.map(function (call) {
                    var copy = {
                        id: call.id,
                        type: "function",
                        function: {
                            name: call.function && call.function.name,
                            arguments: typeof call.function?.arguments === "string"
                                ? call.function.arguments
                                : JSON.stringify(call.function?.arguments || {})
                        }
                    };
                    return copy;
                });
            }
            return out;
        }
        return { role: "user", content: String(message.content == null ? "" : message.content) };
    });
}

function messageSize(message) {
    var content = typeof message.content === "string" ? message.content.length : 0;
    var calls = message.tool_calls ? JSON.stringify(message.tool_calls).length : 0;
    return content + calls + 40;
}

function repairToolPairs(turn) {
    var knownIds = {};
    var valid = [];
    for (var i = 0; i < turn.length; i++) {
        var message = turn[i];
        if (message.role === "assistant" && Array.isArray(message.tool_calls) && message.tool_calls.length) {
            var ids = message.tool_calls.map(function (call) { return String(call.id || ""); }).filter(Boolean);
            var following = [];
            for (var j = i + 1; j < turn.length && turn[j].role === "tool"; j++) following.push(turn[j]);
            var followingIds = {};
            following.forEach(function (item) { followingIds[String(item.tool_call_id || "")] = true; });
            var complete = ids.length > 0 && ids.every(function (id) { return followingIds[id]; });
            if (complete) {
                ids.forEach(function (id) { knownIds[id] = true; });
                valid.push(message);
            } else if (message.content) {
                valid.push({ role: "assistant", content: message.content });
            }
        } else if (message.role === "tool") {
            if (knownIds[String(message.tool_call_id || "")]) valid.push(message);
        } else {
            valid.push(message);
        }
    }
    return valid;
}

function groupTurns(messages) {
    var turns = [];
    var current = null;
    messages.forEach(function (message) {
        if (message.role === "user") {
            if (current && current.length) turns.push(current);
            current = [message];
        } else if (!current) {
            if (message.role !== "tool") {
                current = [message];
            }
        } else {
            current.push(message);
        }
    });
    if (current && current.length) turns.push(current);
    return turns.map(repairToolPairs).filter(function (turn) { return turn.length > 0; });
}

function trimMessage(message) {
    if (message.role === "tool") {
        return {
            role: "tool",
            tool_call_id: message.tool_call_id,
            content: truncateText(message.content, 3000)
        };
    }
    var copy = {
        role: message.role,
        content: typeof message.content === "string" ? truncateText(message.content, 1200) : message.content
    };
    if (message.tool_calls) copy.tool_calls = message.tool_calls;
    return copy;
}

function limitConversation(messages, maxTurns, maxChars) {
    var turnsLimit = maxTurns || MAX_TURNS;
    var charBudget = maxChars || MAX_HISTORY_CHARS;
    var cleaned = (messages || []).map(trimMessage);
    var turns = groupTurns(cleaned);
    if (!turns.length) return [];

    var kept = [];
    var budget = charBudget;
    for (var i = turns.length - 1; i >= 0; i--) {
        var turn = turns[i];
        var size = turn.reduce(function (acc, message) { return acc + messageSize(message); }, 0);
        if (kept.length) {
            if (kept.length >= turnsLimit) break;
            if (size > budget) break;
        }
        kept.unshift(turn);
        budget -= size;
    }

    var out = [];
    kept.forEach(function (turn) {
        turn.forEach(function (message) { out.push(message); });
    });
    return out;
}

function normalizeAssistantMessage(assistant, toolCalls) {
    var message = {
        role: "assistant",
        content: assistant.content == null ? null : assistant.content
    };
    if (toolCalls.length) {
        message.tool_calls = toolCalls.map(function (call) {
            var copy = {
                id: call.id,
                type: "function",
                function: {
                    name: call.function && call.function.name,
                    arguments: typeof call.function?.arguments === "string"
                        ? call.function.arguments
                        : JSON.stringify(call.function?.arguments || {})
                }
            };
            return copy;
        });
    }
    return message;
}

function extractApiError(data) {
    var payload = Array.isArray(data) ? data[0] : data;
    if (payload && payload.error) return payload.error;
    if (data && data.error) return data.error;
    return null;
}

function readRetryAfter(response, data) {
    var retryAfter = parseFloat(response.headers.get("retry-after") || "");
    var apiError = extractApiError(data);
    var msg = String(apiError?.message || "");
    var waitMatch = msg.match(/try again in\s+(?:(\d+)m\s*)?([\d.]+)s/i);
    if (waitMatch) {
        var waitSeconds = (parseInt(waitMatch[1] || "0", 10) * 60) + parseFloat(waitMatch[2]);
        if (Number.isFinite(waitSeconds) && waitSeconds > 0) {
            retryAfter = Math.max(Number.isFinite(retryAfter) ? retryAfter : 0, waitSeconds);
        }
    }
    if (!Number.isFinite(retryAfter) || retryAfter <= 0) {
        if (response.status === 429 || /tokens per minute|rate limit/i.test(msg)) {
            retryAfter = /per day|daily/i.test(msg) ? 3600 : 60;
        }
    }
    return Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter : 0;
}

async function groqChat(apiKey, messages, tools) {
    let lastError = null;
    for (let i = 0; i < GROQ_MODELS.length; i++) {
        const model = GROQ_MODELS[i];
        const response = await fetch(
            "https://api.groq.com/openai/v1/chat/completions",
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: model,
                    messages: messages,
                    tools: tools,
                    tool_choice: "auto",
                    temperature: 0.4,
                    reasoning_effort: "low",
                    max_completion_tokens: MAX_OUTPUT_TOKENS
                })
            }
        );

        const data = await response.json().catch(function () { return {}; });

        if (response.ok) return data;

        const apiError = extractApiError(data);
        const error = new Error(apiError?.message || "Erro na API Groq (HTTP " + response.status + ").");
        error.status = response.status;
        const retryAfter = readRetryAfter(response, data);
        if (retryAfter) error.retryAfter = retryAfter;
        lastError = error;

        const canFallback = i < GROQ_MODELS.length - 1 && (response.status === 429 || response.status === 503);
        if (!canFallback) throw error;
    }
    throw lastError || new Error("Erro na API Groq.");
}

export async function onRequestPost(context) {
    try {
        const body = await context.request.json().catch(function () { return null; });
        if (!body || typeof body !== "object") {
            return jsonResponse(400, { error: "Envie um corpo JSON válido." });
        }

        const groqKey = context.env.GROQ_API_KEY;
        if (!groqKey) {
            return jsonResponse(500, { error: "GROQ_API_KEY não configurada." });
        }

        let messages;
        let tools;
        let requestText = typeof body.message === "string" ? body.message.trim() : "";

        if (Array.isArray(body.messages) && body.messages.length) {
            const clean = sanitizeMessages(body.messages);
            for (let i = clean.length - 1; i >= 0; i--) {
                if (clean[i].role === "user") {
                    requestText = String(clean[i].content || "");
                    break;
                }
            }
            const selection = classifyRequest(requestText);
            const keepDiary = ["register", "create_register", "query_day", "unknown"].indexOf(selection.intent) >= 0;
            messages = [{ role: "system", content: buildSystemPrompt(body.context, keepDiary) }]
                .concat(limitConversation(clean, MAX_TURNS, MAX_HISTORY_CHARS));
            tools = selection.tools;
        } else {
            if (!requestText) {
                return jsonResponse(400, { error: "Mensagem não informada" });
            }
            const selection = classifyRequest(requestText);
            const keepDiary = ["register", "create_register", "query_day", "unknown"].indexOf(selection.intent) >= 0;
            messages = [
                { role: "system", content: buildSystemPrompt(body.context, keepDiary) },
                { role: "user", content: requestText }
            ];
            tools = selection.tools;
        }

        const startedAt = Date.now();
        const groqData = await groqChat(groqKey, messages, tools);
        const durationMs = Date.now() - startedAt;
        const assistant = groqData.choices?.[0]?.message;

        if (!assistant) {
            return jsonResponse(502, { error: "A IA não retornou uma resposta." });
        }

        const toolCalls = Array.isArray(assistant.tool_calls) ? assistant.tool_calls : [];
        const usage = groqData.usage || {};
        console.log("[groq] " + JSON.stringify({
            model: groqData.model || null,
            input_tokens: usage.prompt_tokens ?? null,
            output_tokens: usage.completion_tokens ?? null,
            total_tokens: usage.total_tokens ?? null,
            messages: messages.length,
            tools: tools.length,
            tool_calls: toolCalls.length,
            duration_ms: durationMs
        }));

        if (toolCalls.length) {
            return jsonResponse(200, {
                assistant_message: normalizeAssistantMessage(assistant, toolCalls),
                tool_calls: toolCalls.map(function (call) {
                    return {
                        id: call.id,
                        name: call.function?.name || "",
                        arguments: parseArguments(call.function?.arguments)
                    };
                })
            });
        }

        const answer = assistant.content;
        if (!answer) {
            return jsonResponse(502, { error: "A IA não retornou uma resposta." });
        }

        return jsonResponse(200, { answer: answer });
    } catch (error) {
        console.error("Erro interno:", error);
        if (error.retryAfter) {
            return jsonResponse(429, {
                error: error.message || "Limite de requisições da IA atingido.",
                retry_after: Math.ceil(error.retryAfter)
            });
        }
        return jsonResponse(error.status || 500, {
            error: error.message || "Erro ao processar a mensagem."
        });
    }
}
