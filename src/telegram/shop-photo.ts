import type { Db } from "mongodb";
import { telegram, TelegramError } from "./api";
import { telegramPhotoBuffer } from "./photo";

type PhotoMessage={photo?:Array<{file_id:string}>};

// A missing or unreadable image must never prevent a customer from ordering.
export async function sendShopPhoto(db:Db,token:string,chat:string,id:string,quality:number,caption:string) {
  try {
    const cache=db.collection("telegram_file_cache");
    const key=token.split(":")[0]+":"+quality+":"+id;
    const cached=await cache.findOne({_id:key as never});
    let sent:PhotoMessage|undefined;
    if(cached?.fileId) {
      try {sent=await telegram<PhotoMessage>(token,"sendPhoto",{chat_id:chat,photo:cached.fileId,caption});}
      catch(e){if(!(e instanceof TelegramError)||e.code!==400)throw e;}
    }
    if(!sent) {
      const buffer=await telegramPhotoBuffer(id,quality);
      if(!buffer)return;
      const form=new FormData();
      form.set("chat_id",chat);
      form.set("caption",caption);
      form.set("photo",new Blob([new Uint8Array(buffer)],{type:"image/jpeg"}),"product.jpg");
      sent=await telegram<PhotoMessage>(token,"sendPhoto",form);
    }
    const fileId=sent.photo?.at(-1)?.file_id;
    if(fileId)await cache.updateOne({_id:key as never},{$set:{fileId,updatedAt:new Date()}},{upsert:true});
  } catch {
    // Photo previews are optional. The selection menu remains available.
  }
}
