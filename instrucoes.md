# Plano de otimização do assistente de IA

## Objetivo

Otimizar o backend do assistente de alimentação para reduzir o consumo de tokens da API Gemini, diminuir custos e manter a qualidade das respostas e a execução correta das ferramentas.

**Importante:** não reescrever o sistema do zero. Fazer alterações incrementais, preservando a arquitetura atual.

## 1. Otimizar o histórico da conversa

Analisar as funções `sanitizeMessages`, `limitConversation` e `messageSize`.

- Manter somente os últimos 6 a 8 turnos relevantes.
- Preservar mensagens relacionadas a chamadas de ferramentas (`tool_calls` e `tool`).
- Nunca separar uma chamada de ferramenta da respectiva resposta.
- Não remover a mensagem mais recente do usuário.
- Evitar enviar mensagens antigas que não contribuem para a solicitação atual.
- Manter a estrutura de mensagens compatível com a API Gemini.

## 2. Reduzir o System Prompt

Revisar a função `buildSystemPrompt`.

- Eliminar instruções repetidas.
- Simplificar frases sem perder significado.
- Preservar todas as regras de negócio.
- Manter as instruções sobre TBCA, macros, conversão para gramas, datas e refeições.
- Preservar a regra de não executar ações sem solicitação.
- Manter a obrigação de confirmar o sucesso antes de informar que uma operação foi concluída.
- Evitar enviar contexto que não seja relevante para a solicitação.

## 3. Otimizar as descrições das ferramentas

Revisar o array `TOOLS`.

- Simplificar as descrições das seis ferramentas.
- Eliminar explicações redundantes.
- Manter parâmetros, tipos, obrigatoriedade e validações.
- Garantir que a IA continue identificando corretamente quando utilizar cada ferramenta.
- Não remover informações necessárias para evitar erros de execução.

Ferramentas existentes que devem ser preservadas:

- `buscar_alimentos`
- `buscar_tbca`
- `criar_alimento`
- `registrar_no_diario`
- `copiar_diario`
- `listar_diario`

## 4. Enviar somente ferramentas necessárias

Avaliar a possibilidade de disponibilizar ferramentas diferentes conforme o tipo de solicitação.

Por exemplo:

- Consultas: disponibilizar ferramentas de busca e listagem.
- Criação de alimentos: disponibilizar busca, TBCA e criação.
- Registro no diário: disponibilizar busca e registro.
- Cópia do diário: disponibilizar somente a ferramenta de cópia, quando suficiente.

A seleção deve ser segura e não pode impedir que a IA execute uma ferramenta necessária.

Se a classificação da solicitação não for confiável, disponibilizar todas as ferramentas.

## 5. Otimizar o contexto do aplicativo

Revisar `compactContext`.

- Enviar somente informações relevantes.
- Não enviar dados completos de refeições quando bastarem seus IDs e nomes.
- Evitar duplicação de totais e informações.
- Não enviar o diário completo em perguntas que não dependam dele.
- Preservar metas, data atual e informações necessárias para interpretar os comandos.

## 6. Otimizar as respostas

- Reduzir o limite de geração de 900 para 500 tokens inicialmente.
- Manter respostas curtas e objetivas.
- Não repetir informações que o usuário já forneceu.
- Preservar os detalhes necessários para explicar operações realizadas.

## 7. Instrumentar o consumo de tokens

Adicionar logs para acompanhar:

- Tokens de entrada.
- Tokens de saída.
- Total de tokens.
- Quantidade de mensagens enviadas.
- Quantidade de chamadas de ferramentas.
- Tempo de resposta.

Utilizar os dados de uso retornados pela API Gemini, quando disponíveis.

Não registrar chaves de API nem informações pessoais desnecessárias.

## 8. Revisar o fluxo de Function Calling

Verificar também o frontend responsável por executar as ferramentas.

- Evitar chamadas duplicadas.
- Evitar reenviar resultados desnecessários ao modelo.
- Preservar a sequência correta de execução.
- Agrupar operações independentes quando possível.
- Retornar à IA somente os resultados necessários.
- Garantir que operações dependentes sejam executadas na ordem correta.

## 9. Testes obrigatórios

Executar testes para os seguintes cenários:

1. Consultar calorias de um alimento existente.
2. Pesquisar um alimento na TBCA.
3. Criar um alimento com valores informados pelo usuário.
4. Criar um alimento utilizando dados da TBCA.
5. Registrar alimento no diário.
6. Registrar vários alimentos em uma solicitação.
7. Copiar o diário de ontem para amanhã.
8. Consultar o total de calorias do dia.
9. Solicitar uma operação sem informar a refeição.
10. Fazer uma pergunta simples que não exige nenhuma ferramenta.

Verificar se todas as operações continuam funcionando corretamente.

## 10. Comparação antes e depois

Comparar o consumo de tokens usando as mesmas solicitações antes e depois das alterações.

Apresentar:

- Tokens médios de entrada.
- Tokens médios de saída.
- Redução percentual.
- Quantidade média de chamadas à IA.
- Tempo médio de resposta.
- Eventuais alterações no comportamento.

## Restrições

- Não alterar o banco Supabase.
- Não modificar a estrutura das tabelas.
- Não remover funcionalidades.
- Não alterar o comportamento do frontend sem necessidade.
- Não trocar o modelo Gemini.
- Não expor a chave da API.
- Não sacrificar a precisão das operações para economizar tokens.

**Entrega:** apresentar os arquivos modificados, explicar resumidamente as alterações e apresentar uma comparação do consumo de tokens antes e depois.