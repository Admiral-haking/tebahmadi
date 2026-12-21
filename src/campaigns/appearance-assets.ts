import { ObjectId, type Db } from "mongodb";
import { ALLOWED_IMAGE_MIME_SET } from "@/lib/media-constants";
import { appearanceReadable, type Appearance } from "./appearance";

export async function validAppearanceAsset(db: Db, appearance?: Appearance) {
  if (appearance && !appearanceReadable(appearance)) return false;
  if (!appearance?.artworkId) return true;
  const media = await db.collection<{ _id: ObjectId; scope: string; kind: string; contentType: string }>("media")
    .findOne({ _id: new ObjectId(appearance.artworkId), scope: "gallery", kind: "image" },
      { projection: { contentType: 1 } });
  return Boolean(media && ALLOWED_IMAGE_MIME_SET.has(media.contentType));
}
