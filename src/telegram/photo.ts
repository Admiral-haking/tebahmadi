import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import MediaModel from "@/media/models/Media";
import { getBucket } from "@/lib/gridfs";

export async function telegramPhotoBuffer(id:string,quality:number) {
  if(id.startsWith("fallback:"))return sharp(await readFile(path.join(process.cwd(),"public/placeholder.jpg"))).resize({width:1600,height:1600,fit:"inside",withoutEnlargement:true}).jpeg({quality}).toBuffer();
  const media=await MediaModel.findById(id).lean();
  if(!media||media.kind!=="image"||!["gallery","attachment"].includes(media.scope))return null;
  const stream=getBucket().openDownloadStream(media.originalId);
  const chunks:Buffer[]=[];let size=0;
  for await (const chunk of stream) {
    size+=chunk.length;
    if(size>20*1024*1024){stream.destroy();return null;}
    chunks.push(Buffer.from(chunk));
  }
  return sharp(Buffer.concat(chunks),{limitInputPixels:40_000_000}).rotate().resize({width:1600,height:1600,fit:"inside",withoutEnlargement:true}).jpeg({quality}).toBuffer();
}
