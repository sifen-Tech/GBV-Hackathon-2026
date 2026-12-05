import axios from "axios";
import type { Conversation, Message } from "./conversationApi";
import { API_ROOT } from "./apiConfig";

const API_URL = `${API_ROOT}/conversations`;

interface ConversationsResponse {
  success: boolean;
  conversations: Conversation[];
}

interface ConversationResponse {
  conversation: Conversation;
}

const getAdvisorHeaders = () => {
  const token = localStorage.getItem("advisor_token");
  if (!token) {
    throw new Error("Advisor authentication is required.");
  }

  return {
    Authorization: `Bearer ${token}`,
  };
};

export const getPendingConversations = async (): Promise<Conversation[]> => {
  const response = await axios.get<ConversationsResponse>(
    `${API_URL}/pending`,
    {
      headers: getAdvisorHeaders(),
    },
  );

  return response.data.conversations;
};

export const getAdvisorConversation = async (
  conversationId: string,
): Promise<Conversation> => {
  const response = await axios.get<ConversationResponse>(
    `${API_URL}/${conversationId}`,
    {
      headers: getAdvisorHeaders(),
    },
  );

  return response.data.conversation;
};

export const sendAdvisorMessage = async (
  conversationId: string,
  text: string,
): Promise<Conversation> => {
  const response = await axios.post<ConversationResponse>(
    `${API_URL}/${conversationId}/message`,
    {
      text,
    },
    {
      headers: getAdvisorHeaders(),
    },
  );

  return response.data.conversation;
};
