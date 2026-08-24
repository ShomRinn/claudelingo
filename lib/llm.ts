import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export type LlmMessage = { role: "user" | "assistant"; content: string };

export type CompleteParams = {
  model: string;
  system?: string;
  messages: LlmMessage[];
  /** PDF-вложения к последнему user-сообщению */
  documents?: { data: Uint8Array; name?: string }[];
  maxTokens: number;
};

export type Transport = "sdk" | "api";

/**
 * Выбор транспорта задан кодом, а не эвристиками SDK: при наличии
 * OAuth-токена подписки работаем через Agent SDK, даже если в окружении
 * случайно остался ANTHROPIC_API_KEY (иначе SDK молча уходит на него).
 */
export function chooseTransport(env: {
  oauthToken?: string;
  apiKey?: string;
}): Transport {
  if (env.oauthToken) return "sdk";
  if (env.apiKey) return "api";
  throw new Error(
    "Не задан ни CLAUDE_CODE_OAUTH_TOKEN, ни ANTHROPIC_API_KEY — модель недоступна",
  );
}

export function activeTransport(): Transport {
  return chooseTransport({
    oauthToken: process.env.CLAUDE_CODE_OAUTH_TOKEN,
    apiKey: process.env.ANTHROPIC_API_KEY,
  });
}

let loggedTransport: Transport | null = null;
function logTransportOnce(t: Transport) {
  if (loggedTransport !== t) {
    loggedTransport = t;
    console.log(`[llm] активный транспорт: ${t === "sdk" ? "Claude Agent SDK (подписка)" : "Anthropic API (ключ)"}`);
  }
}

export async function complete(params: CompleteParams): Promise<string> {
  const transport = activeTransport();
  logTransportOnce(transport);
  return transport === "sdk" ? completeViaSdk(params) : completeViaApi(params);
}

async function completeViaApi(params: CompleteParams): Promise<string> {
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

  const messages = params.messages.map((m, i) => {
    const isLastUser =
      m.role === "user" && i === params.messages.length - 1;
    if (!isLastUser || !params.documents?.length) {
      return { role: m.role, content: m.content };
    }
    return {
      role: m.role,
      content: [
        ...params.documents.map((d) => ({
          type: "document" as const,
          source: {
            type: "base64" as const,
            media_type: "application/pdf" as const,
            data: Buffer.from(d.data).toString("base64"),
          },
        })),
        { type: "text" as const, text: m.content },
      ],
    };
  });

  const res = await client.messages.create({
    model: params.model,
    max_tokens: params.maxTokens,
    system: params.system,
    messages,
  });
  return res.content
    .filter((b): b is { type: "text"; text: string; citations: never } => b.type === "text")
    .map((b) => b.text)
    .join("");
}

async function completeViaSdk(params: CompleteParams): Promise<string> {
  const { query } = await import("@anthropic-ai/claude-agent-sdk");

  // История склеивается в один промпт: наши вызовы одноходовые,
  // а стриминговый вход SDK не поддерживает PDF-блоки.
  const dialogue = params.messages
    .map((m) => (m.role === "user" ? m.content : `[Твой предыдущий ответ]\n${m.content}`))
    .join("\n\n");

  let tempDir: string | null = null;
  let prompt = dialogue;
  const withDocs = Boolean(params.documents?.length);
  if (withDocs) {
    tempDir = await mkdtemp(join(tmpdir(), "claudelingo-"));
    const paths: string[] = [];
    for (let i = 0; i < params.documents!.length; i++) {
      const p = join(tempDir, params.documents![i].name ?? `doc-${i + 1}.pdf`);
      await writeFile(p, params.documents![i].data);
      paths.push(p);
    }
    prompt = `Сначала полностью прочитай PDF-файл(ы) инструментом Read:\n${paths.join("\n")}\n\n${dialogue}`;
  }

  try {
    const q = query({
      prompt,
      options: {
        model: params.model,
        systemPrompt: params.system,
        allowedTools: withDocs ? ["Read"] : [],
        // даже без инструментов ответ может не влезть в один ход (авто-продолжение CLI)
        maxTurns: withDocs ? 100 : 10,
        settingSources: [],
        // env замещает окружение сабпроцесса целиком — API-ключ не пробрасываем,
        // чтобы SDK не ушёл на pay-as-you-go молча
        env: { ...process.env, ANTHROPIC_API_KEY: undefined },
      },
    });
    for await (const message of q) {
      if (message.type === "result") {
        if (message.subtype === "success") return message.result;
        throw new Error(`SDK завершился с ошибкой: ${message.subtype}`);
      }
    }
    throw new Error("SDK не вернул результат");
  } finally {
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
  }
}
