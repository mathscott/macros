const TOOLS = [
    {
        type: "function",
        function: {
            name: "buscar_alimentos",
            description: "Pesquisa alimentos do app (biblioteca, meus alimentos, receitas) por nome ou marca. Retorna alimento_id e macros por 100 g.",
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
            description: "Pesquisa alimentos na TBCA do banco local e retorna macros por 100 g. Use antes de criar alimento sem valores. Passe o codigo_tbca em criar_alimento ou registrar_no_diario.",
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
            description: "Cria ou atualiza alimento em 'Meus alimentos'. Valores por 100 g. Com codigo_tbca, copia os macros da TBCA.",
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
                    preco_por_kg: { type: "number", description: "Preço (R$/kg, opcional)." }
                }
            }
        }
    },
    {
        type: "function",
        function: {
            name: "registrar_no_diario",
            description: "Adiciona alimento ao diário em data e refeição. Use alimento_id, codigo_tbca ou nome_alimento.",
            parameters: {
                type: "object",
                properties: {
                    alimento_id: { type: "string", description: "ID do alimento." },
                    codigo_tbca: { type: "string", description: "Código TBCA." },
                    nome_alimento: { type: "string", description: "Nome do alimento se não tiver alimento_id." },
                    data: { type: "string", description: "AAAA-MM-DD, 'hoje', 'ontem' ou 'amanha'. Padrão: hoje." },
                    refeicao: { type: "string", description: "ID ou nome da refeição (veja contexto.refeicoes)." },
                    quantidade_g: { type: "number", description: "Quantidade em gramas (padrão 100)." }
                },
                required: ["refeicao"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "copiar_diario",
            description: "Copia os alimentos de um dia (origem) para outro (destino), com as mesmas gramas. Pode excluir itens por nome/refeição, limitar refeições e substituir ou adicionar ao destino.",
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
            description: "Lista alimentos, macros e totais do diário de uma data.",
            parameters: {
                type: "object",
                properties: {
                    data: { type: "string", description: "AAAA-MM-DD, 'hoje', 'ontem' ou 'amanha'. Padrão: hoje." }
                }
            }
        }
    }
];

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

function compactContext(context) {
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
    if (src.diario_do_dia_exibido && typeof src.diario_do_dia_exibido === "object") {
        var diary = {};
        Object.keys(src.diario_do_dia_exibido).slice(0, 12).forEach(function (key) {
            var meal = src.diario_do_dia_exibido[key];
            if (!meal || typeof meal !== "object") return;
            diary[key] = {
                nome: meal.nome,
                itens: Array.isArray(meal.itens) ? meal.itens.length : (Number(meal.itens) || 0),
                totais: meal.totais
            };
        });
        out.diario_do_dia_exibido = diary;
    }
    if (src.totais_dia_exibido) out.totais_dia_exibido = src.totais_dia_exibido;
    return out;
}

function buildSystemPrompt(context) {
    var contextText = "";
    try {
        contextText = JSON.stringify(compactContext(context));
    } catch (error) {
        contextText = "{}";
    }
    return `Você é um assistente de alimentação integrado a um app de diário de macronutrientes. Responda sempre em português do Brasil.

Você só pode usar os dados do próprio app (diário, biblioteca, meus alimentos, receitas) e da tabela TBCA do banco local. Não há acesso à internet.

Ferramentas:
- criar_alimento: cria ou atualiza alimento em "Meus alimentos" (valores por 100 g; com codigo_tbca copia os macros da TBCA).
- registrar_no_diario: adiciona alimento ao diário em uma data e refeição.
- copiar_diario: copia alimentos de um dia para outro, podendo excluir itens e/ou limitar refeições.
- buscar_alimentos: pesquisa alimentos já existentes no app.
- buscar_tbca: pesquisa alimentos na TBCA do banco local (valores por 100 g).
- listar_diario: lista alimentos, macros e totais do diário de uma data.

Regras:
- Só crie alimentos ou registre no diário quando o usuário pedir isso.
- Se o usuário informar os valores nutricionais do rótulo, use exatamente esses valores e não chame buscar_tbca. Caso contrário, use buscar_tbca quando fizer sentido e, se encontrar, crie usando codigo_tbca. Se não encontrar no app nem na TBCA, estime com base em conhecimento confiável e avise claramente que são estimativas.
- Todos os valores de criar_alimento são por 100 g. Se o usuário informar valores por porção, converta para 100 g antes de chamar a ferramenta (ex.: 50 g com 200 kcal equivale a 400 kcal/100 g).
- Converta unidades e porções para gramas ao registrar (ex.: 1 ovo ≈ 50 g, 1 fatia de pão ≈ 25 g) e informe a conversão na resposta.
- Datas: use AAAA-MM-DD. "hoje", "ontem" e "amanha" são aceitos. Sem data informada, use hoje (contexto.data_atual). Não use contexto.data_exibida como hoje se forem diferentes.
- Refeições: use o id ou nome conforme contexto.refeicoes. Se o usuário não informar a refeição e não for possível inferir com segurança, pergunte antes de registrar.
- Para copiar o dia (ex.: "amanhã igual a hoje", "colocar em amanhã o que comi hoje menos X"), use copiar_diario em uma única chamada, preenchendo excluir (e refeicao quando indicado). Só use substituir=true se o usuário pedir para substituir o que já está no destino; caso contrário, adicione.
- Para criar e registrar no mesmo pedido, chame criar_alimento e registrar_no_diario juntos na mesma resposta (em registrar_no_diario use nome_alimento se ainda não tiver alimento_id). As ferramentas executam em sequência. Prefira agrupar chamadas para concluir em menos rodadas.
- Nunca diga que criou ou registrou algo antes de receber o resultado da ferramenta confirmando.
- Depois de concluir, responda de forma curta e clara em português, resumindo o que foi criado/registrado, a quantidade, os macros e a data/refeição.
- Se a ferramenta retornar erro ou ambiguidade, corrija a chamada ou peça a informação que falta ao usuário.

Contexto atual do app (JSON):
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
                    return {
                        id: call.id,
                        type: "function",
                        function: {
                            name: call.function && call.function.name,
                            arguments: typeof call.function?.arguments === "string"
                                ? call.function.arguments
                                : JSON.stringify(call.function?.arguments || {})
                        }
                    };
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

function limitConversation(messages, maxChars) {
    var cleaned = messages.map(function (message) {
        if (message.role === "tool") {
            return {
                role: "tool",
                tool_call_id: message.tool_call_id,
                content: truncateText(message.content, 3500)
            };
        }
        var copy = {
            role: message.role,
            content: typeof message.content === "string" ? truncateText(message.content, 1500) : message.content
        };
        if (message.tool_calls) copy.tool_calls = message.tool_calls;
        return copy;
    });
    var total = cleaned.reduce(function (acc, message) { return acc + messageSize(message); }, 0);
    if (total <= maxChars || !cleaned.length) return cleaned;

    var first = cleaned[0];
    var rest = cleaned.slice(1);
    var groups = [];
    for (var i = 0; i < rest.length; i++) {
        var message = rest[i];
        if (message.role === "assistant" && Array.isArray(message.tool_calls) && message.tool_calls.length) {
            groups.push([message]);
        } else if (message.role === "tool" && groups.length) {
            groups[groups.length - 1].push(message);
        } else {
            groups.push([message]);
        }
    }
    var kept = [];
    var budget = maxChars - messageSize(first);
    for (var g = groups.length - 1; g >= 0; g--) {
        var groupSize = groups[g].reduce(function (acc, item) { return acc + messageSize(item); }, 0);
        if (groupSize > budget && kept.length) break;
        kept.unshift(groups[g]);
        budget -= groupSize;
    }
    var out = [first];
    kept.forEach(function (group) {
        group.forEach(function (item) { out.push(item); });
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
            return {
                id: call.id,
                type: "function",
                function: {
                    name: call.function && call.function.name,
                    arguments: typeof call.function?.arguments === "string"
                        ? call.function.arguments
                        : JSON.stringify(call.function?.arguments || {})
                }
            };
        });
    }
    return message;
}

async function groqChat(apiKey, messages) {
    const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${apiKey}`
        },
        body: JSON.stringify({
            model: "openai/gpt-oss-120b",
            messages: messages,
            tools: TOOLS,
            tool_choice: "auto",
            temperature: 0.4,
            reasoning_effort: "low",
            max_completion_tokens: 900
        })
    });
    const data = await response.json().catch(function () { return {}; });
    if (!response.ok) {
        console.error("Erro Groq:", data);
        const error = new Error(data.error?.message || "Erro no Groq.");
        error.status = response.status;
        const retryHeader = parseFloat(response.headers.get("retry-after") || "");
        if (Number.isFinite(retryHeader) && retryHeader > 0) {
            error.retryAfter = retryHeader;
        }
        const msg = String(error.message || "");
        const waitMatch = msg.match(/try again in\s+(?:(\d+)m\s*)?([\d.]+)s/i);
        if (waitMatch) {
            const waitSeconds = (parseInt(waitMatch[1] || "0", 10) * 60) + parseFloat(waitMatch[2]);
            if (Number.isFinite(waitSeconds) && waitSeconds > 0) {
                error.retryAfter = Math.max(error.retryAfter || 0, waitSeconds);
            }
        }
        if (!error.retryAfter && (response.status === 429 || /tokens per minute|rate limit/i.test(msg))) {
            error.retryAfter = /per day|daily/i.test(msg) ? 3600 : 60;
        }
        throw error;
    }
    if (data.usage) console.log("Groq usage:", JSON.stringify(data.usage));
    return data;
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

        if (Array.isArray(body.messages) && body.messages.length) {
            messages = [{ role: "system", content: buildSystemPrompt(body.context) }]
                .concat(limitConversation(sanitizeMessages(body.messages), 4500));
        } else {
            const message = typeof body.message === "string" ? body.message.trim() : "";
            if (!message) {
                return jsonResponse(400, { error: "Mensagem não informada" });
            }
            messages = [
                { role: "system", content: buildSystemPrompt(body.context) },
                { role: "user", content: message }
            ];
        }

        const groqData = await groqChat(groqKey, messages);
        const assistant = groqData.choices?.[0]?.message;

        if (!assistant) {
            return jsonResponse(502, { error: "O Groq não retornou uma resposta." });
        }

        const toolCalls = Array.isArray(assistant.tool_calls) ? assistant.tool_calls : [];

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
            return jsonResponse(502, { error: "O Groq não retornou uma resposta." });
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
