/** A storage in memory. The real one is tried in the browser test. */
export const files = new Map<string, Buffer>();
export const uploads = new Map<string, { key: string; parts: Map<number, Buffer> }>();
export const broken = { deletes: false };

export const PART_BYTES = 10 * 1024 * 1024;
let n = 0;
export async function startUpload(key: string) {
  const id = `upload-${++n}`;
  uploads.set(id, { key, parts: new Map() });
  return id;
}
export const partLink = async (_key: string, uploadId: string, part: number) =>
  `https://files.example.com/${uploadId}/${part}`;
export const listParts = async (_key: string, uploadId: string) => {
  const upload = uploads.get(uploadId);
  if (!upload) throw new Error("NoSuchUpload");
  return [...upload.parts].map(([PartNumber, data]) => ({ PartNumber, Size: data.length, ETag: "x" }));
};
export async function finishUpload(key: string, uploadId: string) {
  const parts = [...uploads.get(uploadId)!.parts].sort(([a], [b]) => a - b).map(([, data]) => data);
  files.set(key, Buffer.concat(parts));
  uploads.delete(uploadId);
}
export const abortUpload = async (_key: string, uploadId: string) => void uploads.delete(uploadId);
export async function inspectFile(key: string): Promise<{ size: number; head: Uint8Array } | null> {
  const data = files.get(key);
  return data ? { size: data.length, head: data.subarray(0, 32) } : null;
}
export async function deleteFile(key: string) {
  if (broken.deletes) throw new Error("storage is down");
  files.delete(key);
}
export const downloadLink = async (key: string) => `https://files.example.com/${key}`;
