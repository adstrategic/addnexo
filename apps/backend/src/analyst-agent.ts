import "dotenv/config";

import {
  type JobContext,
  ServerOptions,
  cli,
  defineAgent,
  inference,
  voice,
} from "@livekit/agents";
import { fileURLToPath } from "node:url";

import {
  ANALYST_AGENT_NAME,
  parseAnalystContext,
} from "./api/analyst/analyst.context.js";
import { buildAnalystSystemPrompt } from "./api/analyst/prompt.js";
import { createAnalystTools } from "./api/analyst/tools/create-analyst-tools.js";
import { spanishNumbers } from "./api/analyst/tts/spanish-number-transform.js";
import { getOrganizationToday } from "./lib/organization-clock.js";

/**
 * Self-hosted LiveKit agent worker for the ERP conversational analyst.
 *
 * Connects to LiveKit Cloud for transport + Inference (STT/LLM/TTS).
 * Reads org data via Prisma through trusted job metadata minted by
 * POST /api/v1/analyst/token.
 *
 * Run: pnpm --filter @repo/backend dev:analyst
 */
export default defineAgent({
  entry: async (ctx: JobContext) => {
    const trusted = parseAnalystContext(ctx.job.metadata);
    const todayIso = await getOrganizationToday(trusted.organizationId);
    const tools = createAnalystTools(trusted);

    const session = new voice.AgentSession({
      stt: new inference.STT({
        // Multilingual for Spanish + English operators
        model: "assemblyai/universal-streaming-multilingual",
      }),
      llm: new inference.LLM({
        model: "google/gemini-2.5-flash",
      }),
      tts: new inference.TTS({
        // Daniela — calm Mexican Spanish (es-MX); Latin American accent
        model: "cartesia/sonic-3",
        voice: "5c5ad5e7-1020-476b-8b91-fdcbe9cc313c",
        language: "es-MX",
      }),
      // Boundary-safe number → Spanish words before TTS (LiveKit text transforms).
      // See https://docs.livekit.io/agents/multimodality/text/#custom-callable-transforms
      ttsTextTransforms: ["filter_markdown", "filter_emoji", spanishNumbers],
      turnHandling: {
        turnDetection: new inference.TurnDetector(),
      },
    });

    const agent = voice.Agent.create({
      instructions: buildAnalystSystemPrompt(trusted, todayIso),
      tools,
    });

    await session.start({
      agent,
      room: ctx.room,
    });

    await ctx.connect();

    await session.generateReply({
      instructions:
        "Saluda al usuario brevemente EN ESPAÑOL como su analista de negocio. Menciona el período contable activo indicado en tus instrucciones. Ofrece dos preguntas de ejemplo cortas (una sobre cuentas por cobrar y otra sobre inventario). Máximo 4 oraciones. Responde siempre en español salvo que el usuario te hable en inglés.",
    });
  },
});

cli.runApp(
  new ServerOptions({
    agent: fileURLToPath(import.meta.url),
    agentName: ANALYST_AGENT_NAME,
  }),
);
