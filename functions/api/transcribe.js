function jsonResponse(status, body) {
    return Response.json(body, { status: status });
}

export async function onRequestPost(context) {
    try {
        const groqKey = context.env.GROQ_API_KEY;
        if (!groqKey) {
            return jsonResponse(500, { error: "GROQ_API_KEY não configurada." });
        }

        const contentType = context.request.headers.get("content-type") || "";
        if (contentType.indexOf("multipart/form-data") < 0) {
            return jsonResponse(400, { error: "Envie o áudio como multipart/form-data no campo 'audio'." });
        }

        const form = await context.request.formData().catch(function () { return null; });
        const file = form ? form.get("audio") : null;
        if (!file || typeof file === "string" || !file.size) {
            return jsonResponse(400, { error: "Nenhum áudio foi enviado." });
        }
        if (file.size > 25 * 1024 * 1024) {
            return jsonResponse(413, { error: "Áudio muito grande. Grave até 25 MB." });
        }

        const out = new FormData();
        out.append("file", file, file.name || "audio.webm");
        out.append("model", "whisper-large-v3-turbo");
        out.append("language", "pt");
        out.append("response_format", "json");
        out.append("temperature", "0");

        const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
            method: "POST",
            headers: { "Authorization": `Bearer ${groqKey}` },
            body: out
        });
        const data = await response.json().catch(function () { return {}; });
        if (!response.ok) {
            console.error("Erro Groq transcrição:", data);
            return jsonResponse(response.status || 502, {
                error: data.error?.message || "Erro ao transcrever o áudio."
            });
        }

        const text = typeof data.text === "string" ? data.text.trim() : "";
        if (!text) {
            return jsonResponse(422, { error: "Não entendi o áudio. Tente novamente." });
        }
        return jsonResponse(200, { text: text });
    } catch (error) {
        console.error("Erro interno na transcrição:", error);
        return jsonResponse(500, { error: "Erro ao processar o áudio." });
    }
}
