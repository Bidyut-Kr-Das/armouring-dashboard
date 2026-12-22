import { randomUUID } from "node:crypto";
import { sendConfirmed } from "@/lib/tenderexec/rabbitmq";
import { QUEUES, automationQueues } from "./config";

export type TenderTaskPayload = {
  tenderId: number;
  referenceNo?: string;
  timestamp: number;
  file_type?: "network" | "external";
  decrypted_fileId?: string;
} & (
  | { type: "GEM_DOWNLOAD"; gemId: string }
  | { type: "NON_GEM_DOWNLOAD" }
  | { type: "COSTING_ATTACHMENT_PARSING"; file_link: string }
);

// Each stage's worker only calls back when the job carries that stage's client ID (docs/tender-lifecycle.md §7).
export function requireClientId(envName: keyof NodeJS.ProcessEnv): string {
  const clientId = process.env[envName];
  if (!clientId) throw Object.assign(new Error(`${envName} is not set`), { status: 500 });
  return clientId;
}

function withClientId<T extends object>(envName: keyof NodeJS.ProcessEnv, payload: T) {
  return { ...payload, client_id: requireClientId(envName) };
}

async function publishToQueue(
  queue: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  return sendConfirmed(`publish to ${queue}`, async (ch) => {
    await ch.assertQueue(queue, { durable: true });
    ch.sendToQueue(queue, Buffer.from(JSON.stringify(payload)), { persistent: true });
  });
}

// notification-service (D:\laser\notification-service) consumes this exchange; envelope per its README.
const NOTIFICATIONS_EXCHANGE = "notifications";

/** Queues one WhatsApp message. `to` is digits only with country code. */
export async function publishWhatsAppNotification(to: string, text: string): Promise<boolean> {
  return sendConfirmed("WhatsApp notification", async (ch) => {
    // Same declaration as the notifier's, so this is a no-op once it has run.
    await ch.assertExchange(NOTIFICATIONS_EXCHANGE, "topic", { durable: true });
    const envelope = {
      id: randomUUID(),
      version: 1,
      notification_platform: "whatsapp",
      recipient: { to },
      text,
    };
    ch.publish(NOTIFICATIONS_EXCHANGE, "whatsapp", Buffer.from(JSON.stringify(envelope)), {
      persistent: true,
      contentType: "application/json",
    });
  });
}

export async function publishTenderTask(
  payload: TenderTaskPayload,
): Promise<boolean> {
  return publishToQueue(
    automationQueues().tasks,
    withClientId("TENDER_AUTOMATION_AUTOMATION_CLIENT_ID", payload),
  );
}

export type NicDownloadPayload = {
  type: "NIC_DOWNLOAD";
  referenceNo: string;
  /** Portal URL (TenderMerged.website) the worker downloads the documents from. */
  portal: string;
};

// Same queue and client ID as the GeM / non-GeM download jobs.
export async function publishNicDownloadTask(payload: NicDownloadPayload): Promise<boolean> {
  return publishToQueue(
    automationQueues().tasks,
    withClientId("TENDER_AUTOMATION_AUTOMATION_CLIENT_ID", payload),
  );
}

export async function publishTenderParsingTask(
  payload: TenderTaskPayload & { type: "COSTING_ATTACHMENT_PARSING" },
): Promise<boolean> {
  return publishToQueue(
    automationQueues().parsing,
    withClientId("TENDER_AUTOMATION_PARSING_CLIENT_ID", payload),
  );
}

export type NonGemBoqParsingPayload = {
  type: "NON_GEM_BOQ_PARSING";
  referenceNo: string;
  file_link: string;
};

export async function publishNonGemBoqParsingTask(
  payload: NonGemBoqParsingPayload,
): Promise<boolean> {
  return publishToQueue(
    automationQueues().parsing,
    withClientId("TENDER_AUTOMATION_PARSING_CLIENT_ID", payload),
  );
}

export type GemPdfParsingPayload = {
  type: "GEM_PDF_PARSING";
  referenceNo: string;
};

export async function publishGemPdfParsingTask(
  payload: GemPdfParsingPayload,
): Promise<boolean> {
  return publishToQueue(
    automationQueues().parsing,
    withClientId("TENDER_AUTOMATION_PARSING_CLIENT_ID", payload),
  );
}

export type TenderFileParsingPayload = {
  type: "GEM_PDF_PARSING" | "RA_GEM_PDF_PARSING" | "NON_GEM_BOQ_PARSING";
  referenceNo: string;
  file_link: string;
};

export async function publishTenderFileParsingTask(
  payload: TenderFileParsingPayload,
): Promise<boolean> {
  return publishToQueue(
    automationQueues().parsing,
    withClientId("TENDER_AUTOMATION_PARSING_CLIENT_ID", payload),
  );
}

export type NicSyncPayload = {
  portals: string[];
  /** How many days back the worker scrapes. */
  days: number;
};

export async function publishNicSyncTask(payload: NicSyncPayload): Promise<boolean> {
  return publishToQueue(
    QUEUES.AUTOMATION_V2_SYNC,
    withClientId("TENDER_AUTOMATION_SYNC_CLIENT_ID", payload),
  );
}

export type KnowledgebasePayload = {
  mode: "direct";
  collection: string;
  contentKey: string;
  content: string;
};

export async function publishKnowledgebaseTask(
  payload: KnowledgebasePayload,
): Promise<boolean> {
  return publishToQueue(QUEUES.KNOWLEDGEBASE, payload);
}

export type AiRelevancePayload = {
  payloadType: "analysis";
  referenceNo: string;
  company: "laser" | "gmd";
  tenderbrief: string;
  itemcategory: string;
  category: string | null;
  tenderAmount: number | null;
};

export async function publishAiRelevanceTask(
  payload: AiRelevancePayload,
): Promise<boolean> {
  return publishToQueue(
    QUEUES.AGENT_RELEVANCE,
    withClientId("TENDER_AGENT_RELEVANCE_CLIENT_ID", payload),
  );
}

export type FeedbackPayload = {
  payload_type: "feedback";
  reference_no: string;
  company: "laser" | "gmd";
  tender_id: number;
  tender_type: string;
  brief_text: string;
  original_ai: string;
  corrected_ai: string;
  feedback_reason: string;
};

export async function publishFeedbackTask(
  payload: FeedbackPayload,
): Promise<boolean> {
  return publishToQueue(
    QUEUES.AGENT_RELEVANCE,
    withClientId("TENDER_AGENT_FEEDBACK_CLIENT_ID", payload),
  );
}

export type IngestionPayload = {
  referenceNo: string;
  files: {
    id: number;
    name: string;
    extension: string;
    url: string;
    source: string;
    tags: string[];
  }[];
};

// Prisma select for the TenderFile rows sent in IngestionPayload.files.
export const INGESTION_FILE_SELECT = {
  id: true,
  name: true,
  extension: true,
  url: true,
  source: true,
  tags: true,
} as const;

// Wire shape the ingestion worker validates: a jobId plus camelCase file fields (fileTag = the file's tag).
export async function publishIngestionTask(
  payload: IngestionPayload,
): Promise<boolean> {
  return publishToQueue(
    QUEUES.AGENT_INGESTION,
    withClientId("TENDER_AGENT_INGESTION_CLIENT_ID", {
      jobId: `ingest-${randomUUID()}`,
      referenceNo: payload.referenceNo,
      files: payload.files.map((f) => ({
        documentId: f.id,
        fileUrl: f.url,
        fileName: f.name,
        fileType: f.extension,
        fileTag: f.tags[0] ?? "",
      })),
    }),
  );
}

export type AgentIntelligencePayload = {
  payloadType: "analysis";
  referenceNo: string;
  company: "laser" | "gmd";
  tenderbrief: string;
  itemcategory: string;
};

export async function publishAgentIntelligenceTask(
  payload: AgentIntelligencePayload,
): Promise<boolean> {
  return publishToQueue(
    QUEUES.AGENT_INTELLIGENCE,
    withClientId("TENDER_AGENT_INTELLIGENCE_CLIENT_ID", payload),
  );
}

export type PerformanceCertFile = {
  performanceCertificateId: string;
  fileUrl: string;
  fileName: string;
  fileTag: string;
};

export type PerformanceCertPayload = {
  jobId: string;
  files: PerformanceCertFile[];
};

export async function publishPerformanceCertTask(
  payload: PerformanceCertPayload,
): Promise<boolean> {
  return publishToQueue(
    QUEUES.AGENT_PERFORMANCE_CERT,
    withClientId("TENDER_AGENT_PERFORMANCE_CERT_CLIENT_ID", payload),
  );
}

/** A docket's costing sheet for laser-tender's costing parsing (lib/tender/costing-parsed.ts); the worker calls back /api/costing/parsed. */
export type CostingParsePayload = { referenceNo: string; file_link: string };

export async function publishCostingParseTask(p: CostingParsePayload): Promise<boolean> {
  // laser-tender lib/tenderQueue.ts: an external (Drive / AppSheet) file, sender laser_cost, routed back by AUTOMATION_V2_CLIENT_ID
  return publishToQueue(QUEUES.AUTOMATION_V2_PARSING, withClientId("AUTOMATION_V2_CLIENT_ID", {
    type: "COSTING_ATTACHMENT_PARSING",
    referenceNo: p.referenceNo,
    file_link: p.file_link,
    file_type: "external",
    sender: "laser_cost",
    timestamp: Date.now(),
  }));
}
