import { SanitizedFieldDescriptor, buildQuestionsForCandidates } from "./clef-dom-serializer";
import {
  ClefChoiceAnswer,
  ClefChoiceQuestion,
  ClefConnectionModes,
  ClefConnectionTestResult,
  ClefDecisionRequest,
  ClefDecisionResultPayload,
  ClefFieldClassification,
  ClefFieldSlot,
  ClefFieldSlots,
  ClefSettings,
  ClefWorkersAiEnvelope,
} from "./clef-types";

const REQUEST_TIMEOUT_MS = 15000;
const MAX_QUESTIONS_PER_BATCH = 24;

export type FetchLike = typeof fetch;

function buildDirectWorkersAiUrl(accountId: string, model: string): string {
  const cleanAccount = encodeURIComponent(accountId.trim());
  const cleanModel = model
    .trim()
    .split("/")
    .map((segment) => (segment.startsWith("@") ? segment : encodeURIComponent(segment)))
    .join("/");
  return `https://api.cloudflare.com/client/v4/accounts/${cleanAccount}/ai/run/${cleanModel}`;
}

function unwrapDecisionPayload(raw: ClefWorkersAiEnvelope): ClefDecisionResultPayload {
  if (raw?.success === false && Array.isArray(raw.errors) && raw.errors.length > 0) {
    const errMsg = raw.errors.map((e) => e.message || String(e.code ?? "")).join("; ");
    throw new Error(`Cloudflare Workers AI error: ${errMsg}`);
  }
  if (raw?.result && typeof raw.result === "object" && raw.result.answers) {
    return raw.result;
  }
  if (raw?.answers && typeof raw.answers === "object") {
    return {
      answers: raw.answers,
    };
  }
  throw new Error("Invalid Clef decision response: missing `answers` object.");
}

export class ClefApiClient {
  constructor(private readonly fetchFn: FetchLike = (...args) => globalThis.fetch(...args)) {}

  async queryDecisions(
    settings: ClefSettings,
    state: string,
    questions: Record<string, ClefChoiceQuestion>,
  ): Promise<ClefDecisionResultPayload> {
    const isWorker = settings.connectionMode === ClefConnectionModes.Worker;
    const url = isWorker
      ? settings.workerEndpointUrl.trim()
      : buildDirectWorkersAiUrl(settings.cloudflareAccountId, settings.model);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };

    if (isWorker) {
      if (settings.workerAuthToken.trim().length > 0) {
        headers.Authorization = `Bearer ${settings.workerAuthToken.trim()}`;
      }
    } else {
      headers.Authorization = `Bearer ${settings.cloudflareApiToken.trim()}`;
    }

    const bodyPayload: ClefDecisionRequest = isWorker
      ? {
          model: settings.model,
          state,
          questions,
        }
      : {
          state,
          questions,
        };

    const controller = new AbortController();
    const timerId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await this.fetchFn(url, {
        method: "POST",
        headers,
        body: JSON.stringify(bodyPayload),
        signal: controller.signal,
      });

      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        const compactText = errorText.slice(0, 240);
        throw new Error(`Clef HTTP ${response.status}: ${compactText || response.statusText}`);
      }

      const json = (await response.json()) as ClefWorkersAiEnvelope;
      return unwrapDecisionPayload(json);
    } finally {
      clearTimeout(timerId);
    }
  }

  async classifyFields(
    settings: ClefSettings,
    stateJson: string,
    candidates: SanitizedFieldDescriptor[],
    criteria: Record<string, string>,
  ): Promise<Record<string, ClefFieldClassification>> {
    if (candidates.length === 0) {
      return {};
    }

    const classificationsByFieldKey: Record<string, ClefFieldClassification> = {};

    for (let offset = 0; offset < candidates.length; offset += MAX_QUESTIONS_PER_BATCH) {
      const chunk = candidates.slice(offset, offset + MAX_QUESTIONS_PER_BATCH);
      const questions = buildQuestionsForCandidates(chunk, criteria);
      const result = await this.queryDecisions(settings, stateJson, questions);

      for (const candidate of chunk) {
        const answer: ClefChoiceAnswer | undefined = result.answers?.[candidate.questionKey];
        if (!answer || typeof answer.choice !== "string") {
          continue;
        }
        const chosen = answer.choice as ClefFieldSlot;
        const probability =
          typeof answer.probabilities?.[chosen] === "number"
            ? answer.probabilities[chosen]
            : typeof answer.confidence === "number"
              ? answer.confidence
              : 0;
        const confidence =
          typeof answer.confidence === "number" ? answer.confidence : probability;

        classificationsByFieldKey[candidate.fieldKey] = {
          slot: chosen,
          probability,
          confidence,
        };
      }
    }

    return classificationsByFieldKey;
  }

  async testConnection(settings: ClefSettings): Promise<ClefConnectionTestResult> {
    const start = Date.now();
    try {
      const sampleState = JSON.stringify({
        page: { origin: "https://example.com", pathname: "/login" },
        fields: [{ key: "f_0", tag: "input", type: "email", name: "login_email", labelTag: "Email" }],
      });
      const result = await this.queryDecisions(settings, sampleState, {
        f_0: {
          type: "choice",
          instructions: 'Classify form field "f_0" into the best autofill slot.',
          criteria: {
            [ClefFieldSlots.LoginUsername]: "Login username or email address",
            [ClefFieldSlots.LoginPassword]: "Account password",
            [ClefFieldSlots.None]: "Unrelated field",
          },
        },
      });
      const latencyMs = Date.now() - start;
      const selectedChoice = result.answers?.f_0?.choice ?? "unknown";
      return {
        ok: true,
        latencyMs,
        model: result.model ?? settings.model,
        selectedChoice,
        message: `OK (${latencyMs}ms, choice=${selectedChoice})`,
      };
    } catch (error) {
      const latencyMs = Date.now() - start;
      const message = error instanceof Error ? error.message : String(error);
      return {
        ok: false,
        latencyMs,
        message,
      };
    }
  }
}
