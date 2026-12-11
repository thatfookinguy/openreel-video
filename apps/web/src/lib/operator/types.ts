import type { MxStudioId } from "../../components/marketxyn/brand";

export type OperatorAction = {
  id: string;
  label: string;
  studio: MxStudioId;
  /** Prefill hint for the target studio */
  payload?: {
    url?: string;
    prompt?: string;
    bookTitle?: string;
  };
};

export type OperatorMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  actions?: OperatorAction[];
  at: number;
};

export type OperatorChatRequest = {
  message: string;
  history?: { role: "user" | "assistant"; content: string }[];
};

export type OperatorChatResponse = {
  reply: string;
  actions?: OperatorAction[];
  source?: "modal" | "local" | "error";
  error?: string;
};
