// Changes a photo to a JPEG that both TikTok and Facebook take (Architecture, section 8): at most 1080×1920
// (1920×1080 for a wide photo) and under 4 MB. Drawing it again also removes the location data in the file.

const LONG = 1920;
const SHORT = 1080;
const MAX_BYTES = 4 * 1024 * 1024 - 1024;

/** The preview is small: many photos at full size would fill the memory of a phone. */
const PREVIEW = 320;

export type ReadyPhoto = { blob: Blob; preview: Blob; width: number; height: number };

/** The new size. A small photo is never made bigger. */
export function fitPhoto(width: number, height: number): { width: number; height: number } {
  const [maxWidth, maxHeight] = width > height ? [LONG, SHORT] : [SHORT, LONG];
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** The shorter side of the preview is at most 320, enough for a sharp small square. */
export function fitPreview(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, PREVIEW / Math.min(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

const toJpeg = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

let last: Promise<unknown> = Promise.resolve();

/** Null if this browser can't read the photo. One photo at a time: an open photo needs about 50 MB of memory. */
export function preparePhoto(file: File): Promise<ReadyPhoto | null> {
  const ready = last.then(() => prepare(file));
  last = ready.catch(() => undefined);
  return ready;
}

async function prepare(file: File): Promise<ReadyPhoto | null> {
  let image: ImageBitmap;
  try {
    image = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  const canvas = document.createElement("canvas");
  try {
    const { width, height } = fitPhoto(image.width, image.height);
    canvas.width = width;
    canvas.height = height;
    const draw = canvas.getContext("2d");
    if (!draw) return null;
    draw.fillStyle = "#ffffff"; // a JPEG has no transparent parts
    draw.fillRect(0, 0, width, height);
    draw.imageSmoothingQuality = "high";
    draw.drawImage(image, 0, 0, width, height);
    for (const quality of [0.92, 0.85, 0.75, 0.6]) {
      const blob = await toJpeg(canvas, quality);
      if (!blob || blob.size > MAX_BYTES) continue;
      const small = fitPreview(width, height);
      canvas.width = small.width; // this also empties the canvas
      canvas.height = small.height;
      draw.imageSmoothingQuality = "high";
      draw.drawImage(image, 0, 0, small.width, small.height);
      return { blob, preview: (await toJpeg(canvas, 0.8)) ?? blob, width, height };
    }
    return null;
  } finally {
    image.close();
    canvas.width = canvas.height = 0; // gives the memory back at once
  }
}
