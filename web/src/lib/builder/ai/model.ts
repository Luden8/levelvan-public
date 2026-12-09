// Только для сервера. Один запрос к модели: текст на входе, ответ менеджеру и правки на выходе.
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import Anthropic from "@anthropic-ai/sdk";
import type { Operation } from "../ops";

export type Answer = { reply: string; operations: Operation[] };

/** Ошибка, текст которой можно показать менеджеру. */
export class ModelError extends Error {}

const MODEL = process.env.AI_MODEL || "claude-opus-5-5";
const EFFORT = (process.env.AI_EFFORT || "medium") as "low" | "medium" | "high" | "xhigh" | "max";

const schema = {
  type: "object" as const,
  properties: {
    reply: { type: "string", description: "Ответ менеджеру по-русски, без технических слов." },
    operations: { type: "array", items: { type: "object" }, description: "Правки страницы по порядку; пустой список, если менять нечего." },
  },
  required: ["reply", "operations"],
};

/** cli — только для разработки: ходит через установленный Claude Code и его вход. */
export function provider(): "api" | "cli" | null {
  if (process.env.AI_PROVIDER === "cli") return process.env.NODE_ENV === "production" ? null : "cli";
  return process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN ? "api" : null;
}

function answer(value: unknown): Answer {
  const { reply, operations } = (value ?? {}) as Partial<Answer>;
  if (typeof reply !== "string" || !Array.isArray(operations)) throw new ModelError("AI ответил не по форме. Попробуйте ещё раз.");
  return { reply, operations };
}

async function viaApi(system: string, request: string): Promise<Answer> {
  const client = new Anthropic();
  try {
    const stream = client.beta.messages.stream({
      model: MODEL,
      max_tokens: 64000,
      // если модель откажется по правилам безопасности, API повторит запрос на запасной
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: EFFORT },
      system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
      tools: [{ name: "edit_page", description: "Ответить менеджеру и изменить страницу.", input_schema: schema, eager_input_streaming: true }],
      messages: [{ role: "user", content: request }],
    });
    const message = await stream.finalMessage();
    if (message.stop_reason === "refusal") throw new ModelError("AI отказался выполнять эту просьбу. Сформулируйте иначе.");
    if (message.stop_reason === "max_tokens") throw new ModelError("Слишком большая правка за один раз. Разбейте просьбу на части.");
    const call = message.content.find((block) => block.type === "tool_use");
    if (call) return answer(call.input);
    const text = message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n");
    return answer({ reply: text, operations: [] });
  } catch (error) {
    if (error instanceof ModelError) throw error;
    console.error("ai request failed", error);
    if (error instanceof Anthropic.AuthenticationError) throw new ModelError("Ключ AI не подходит. Проверьте настройку сервера.");
    if (error instanceof Anthropic.RateLimitError) throw new ModelError("Слишком много запросов к AI. Подождите минуту.");
    if (error instanceof Anthropic.APIError) throw new ModelError("Сервис AI сейчас не отвечает. Попробуйте позже.");
    throw new ModelError("Не получилось прочитать ответ AI. Попробуйте ещё раз.");
  }
}

function viaCli(system: string, request: string): Promise<Answer> {
  // --tools "" и --safe-mode: у процесса нет ни файлов, ни команд, ни настроек пользователя.
  const args = ["-p", "--safe-mode", "--tools", "", "--strict-mcp-config", "--no-session-persistence", "--model", MODEL, "--effort", EFFORT, "--system-prompt", system, "--output-format", "json", "--json-schema", JSON.stringify(schema)];
  return new Promise((resolve, reject) => {
    const child = spawn("claude", args, { cwd: tmpdir(), timeout: 10 * 60_000 });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (err += chunk));
    child.on("error", (error) => reject(new ModelError(`Не запустился Claude Code: ${error.message}`)));
    child.on("close", () => {
      try {
        const result = JSON.parse(out);
        if (result.is_error) throw new Error(String(result.result));
        resolve(answer(result.structured_output));
      } catch (error) {
        console.error("claude cli failed", error, err.slice(0, 2000), out.slice(0, 2000));
        reject(new ModelError("AI не ответил. Подробности в журнале сервера."));
      }
    });
    child.stdin.end(request);
  });
}

export function ask(system: string, request: string): Promise<Answer> {
  const via = provider();
  if (!via) throw new ModelError("AI не подключён: на сервере нет ключа.");
  return via === "cli" ? viaCli(system, request) : viaApi(system, request);
}
