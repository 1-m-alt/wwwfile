import { Archive, Code, File, FileText, Folder, Image, Music, Video, type LucideIcon } from "lucide-react";
import type { Entry } from "./api";

const byExt: Record<string, LucideIcon> = {};
const add = (icon: LucideIcon, exts: string) => exts.split(" ").forEach((x) => (byExt[x] = icon));
add(FileText, "pdf md markdown txt rtf doc docx odt pages epub csv log");
add(Image, "png jpg jpeg gif webp svg avif bmp ico heic tiff psd");
add(Code, "ts tsx js jsx mjs cjs css scss less html htm json yaml yml toml xml py rb go rs java kt c h cpp hpp cs php sh zsh bash lua swift sql vue svelte");
add(Archive, "zip tar gz tgz bz2 xz 7z rar zst dmg iso");
add(Video, "mp4 mov mkv webm avi m4v wmv");
add(Music, "mp3 wav flac ogg m4a aac opus aiff");

export function EntryIcon({ entry }: { entry: Entry }) {
  const ext = entry.name.includes(".") ? entry.name.split(".").pop()!.toLowerCase() : "";
  const Icon = entry.dir ? Folder : byExt[ext] ?? File;
  return <Icon size={16} strokeWidth={1.6} className="icon" />;
}
