import type { FaceKey } from "./cube";

/* Standard cube scheme, spaced apart in hue and lightness so yellow and orange
   never read as the same sticker on a small net. */
export const FACE_COLORS: Record<FaceKey, string> = {
  U: "#f4f4f8",
  R: "#ef4750",
  F: "#21c77a",
  D: "#ffd84a",
  L: "#ff8a3c",
  B: "#4d8bff",
};
