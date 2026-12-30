import { Image as Photo, Type, Video, type LucideIcon } from "lucide-react";
import type { PostKind } from "@/platforms";

export const KIND_ICONS: Record<PostKind, LucideIcon> = { video: Video, photo: Photo, text: Type };
