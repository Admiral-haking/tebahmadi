import { ObjectId, type Db } from "mongodb";
import { ALLOWED_IMAGE_MIME_SET } from "@/lib/media-constants";
import { appearanceReadable, type Appearance } from "./appearance";

export async function validAppearanceAsset(db: Db, appearance?: Appearance) {
  if (appearance && !appearanceReadable(appearance)) return false;
  const ids = [...new Set([appearance?.artworkId, appearance?.giftClosedArtworkId,
    appearance?.giftOpenArtworkId].filter((id): id is string => Boolean(id)))];
  if (!ids.length) return true;
  const media = await db.collection<{ _id: ObjectId; scope: string; kind: string; contentType: string }>("media")
    .find({ _id: { $in: ids.map(id => new ObjectId(id)) }, scope: "gallery", kind: "image" },
      { projection: { contentType: 1 } }).toArray();
  return media.length === ids.length && media.every(item => ALLOWED_IMAGE_MIME_SET.has(item.contentType));
}
