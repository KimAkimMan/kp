import { ApiClientError, authApi } from "@/lib/api";
import type { User } from "../types";
import { mapApiUserToUser } from "./api-mappers";

// Only a rejected session means the user is signed out. Connection errors
// and unusable responses must stay retryable without changing the session.
export async function readSessionUser(): Promise<User | null> {
  try {
    const { data } = await authApi.me();
    const user = mapApiUserToUser(data);
    if (!Number.isSafeInteger(user.id) || !user.role || typeof user.nama !== "string" || typeof user.email !== "string") {
      throw new Error("Data sesi tidak lengkap.");
    }
    return user;
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 401) return null;
    throw error;
  }
}
