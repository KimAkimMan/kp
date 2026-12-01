import { ApiError } from "./api-error";

/** Count bytes while reading, BEFORE the platform buffers/parses multipart. */
export async function readBoundedFormData(request: Request, maxBytes: number): Promise<FormData> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error("Batas body tidak valid.");
  const tooLarge = () => new ApiError("PAYLOAD_TOO_LARGE", "Ukuran body unggahan melebihi batas yang diizinkan.", 413);
  const declared = request.headers.get("content-length");
  if (declared && /^\d+$/.test(declared) && Number(declared) > maxBytes) {
    void request.body?.cancel().catch(() => {});
    throw tooLarge();
  }
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^multipart\/form-data(?:;|$)/i.test(contentType)) {
    throw new ApiError("VALIDATION_ERROR", "Body harus berupa multipart/form-data.", 400);
  }
  if (!request.body) throw new ApiError("VALIDATION_ERROR", "Body unggahan tidak ditemukan.", 400);
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw tooLarge();
      chunks.push(value);
    }
  } catch (error) {
    // Do not wait on cancellation of a tee'd request stream.
    void reader.cancel().catch(() => {});
    throw error;
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  try {
    return await new Response(bytes, { headers: { "content-type": contentType } }).formData();
  } catch {
    throw new ApiError("VALIDATION_ERROR", "Body multipart tidak valid.", 400);
  }
}
