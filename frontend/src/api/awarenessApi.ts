import axios from "axios";
import { API_BASE_URL } from "./apiConfig";

const API_URL = API_BASE_URL;

export type Language = "en" | "am" | "om" | "ti";

export interface AwarenessPost {
  _id: string;
  language: Language;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

interface GetAwarenessPostsResponse {
  posts: AwarenessPost[];
}

export const getAwarenessPosts = async (): Promise<AwarenessPost[]> => {
  const response = await axios.get<GetAwarenessPostsResponse>(
    `${API_URL}/api/admin/awareness-posts`,
  );

  return response.data.posts;
};
