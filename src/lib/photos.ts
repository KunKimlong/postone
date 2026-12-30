// Changes a photo to a JPEG that both TikTok and Facebook take (Architecture, section 8): at most 1080×1920
// (1920×1080 for a wide photo) and under 4 MB. Drawing it again also removes the location data in the file.

const LONG = 1920;
const SHORT = 1080;
const MAX_BYTES = 4 * 1024 * 1024 - 1024;

export type ReadyPhoto = { blob: Blob; width: number; height: number };

/** The new size. A small photo is never made bigger. */
export function fitPhoto(width: number, height: number): { width: number; height: number } {
  const [maxWidth, maxHeight] = width > height ? [LONG, SHORT] : [SHORT, LONG];
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Null if this browser can't read the photo. */
export async function preparePhoto(file: File): Promise<ReadyPhoto | null> {
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  try {
    const { width, height } = fitPhoto(image.width, image.height);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const draw = canvas.getContext("2d");
    if (!draw) return null;
    draw.fillStyle = "#ffffff"; // a JPEG has no transparent parts
    draw.fillRect(0, 0, width, height);
    draw.imageSmoothingQuality = "high";
    draw.drawImage(image, 0, 0, width, height);
    for (const quality of [0.92, 0.85, 0.75, 0.6]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= MAX_BYTES) return { blob, width, height };
    }
    return null;
  } finally {
    image.close();
  }
}
