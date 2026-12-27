import { telegram, TelegramError } from "./api";
import type { Db } from "mongodb";
import { createHash } from "node:crypto";

type Destination = {chatId:string;topicId?:number};
type Bot = {id:number;can_read_all_group_messages?:boolean};
type Chat = {id:number;type:string;is_forum?:boolean};
type Member = {status:string;can_send_messages?:boolean};

function proofKey(token:string,destination:Destination) {
  // The bot ID identifies the bot across token rotations without storing its token.
  return createHash("sha256").update(JSON.stringify([
    token.split(":")[0],destination.chatId,destination.topicId??null,
  ])).digest("hex");
}

export async function testDestination(db:Db,token:string,destination:Destination) {
  const proofs=db.collection("telegram_destination_tests");
  const id=proofKey(token,destination);
  try {
    const sent=await telegram<{message_thread_id?:number}>(token,"sendMessage",{chat_id:destination.chatId,
      ...(destination.topicId?{message_thread_id:destination.topicId}:{}),
      text:"پیام آزمایشی ربات طب احمدی"});
    if(destination.topicId&&sent.message_thread_id!==destination.topicId)throw new TelegramError(400);
  } catch(error) {
    await proofs.deleteOne({_id:id as never});
    throw error;
  }
  await proofs.updateOne({_id:id as never},{$set:{testedAt:new Date()}},{upsert:true});
}

export function destinationHealthResult(bot:Bot,chat:Chat,member:Member,destination:Destination) {
  const memberActive=!["left","kicked"].includes(member.status);
  const canSend=memberActive&&(member.status!=="restricted"||member.can_send_messages===true);
  const group=["group","supergroup"].includes(chat.type);
  const ordinaryMessages=group
    ? member.status==="administrator"||member.status==="creator"||bot.can_read_all_group_messages===true
    : chat.type==="private";
  return {
    memberActive,canSend,ordinaryMessages,
    topicSupported:!destination.topicId||chat.is_forum===true,
    topicVerified:!destination.topicId,
    group,
  };
}

export async function diagnoseDestination(token:string,destination:Destination,db?:Db) {
  try {
    const bot=await telegram<Bot>(token,"getMe",{});
    const chat=await telegram<Chat>(token,"getChat",{chat_id:destination.chatId});
    const member=await telegram<Member>(token,"getChatMember",{chat_id:destination.chatId,user_id:bot.id});
    const health=destinationHealthResult(bot,chat,member,destination);
    const proof=db?await db.collection("telegram_destination_tests").findOne(
      {_id:proofKey(token,destination) as never},{projection:{testedAt:1}},
    ):null;
    return {...health,topicVerified:health.topicSupported&&health.canSend&&
      (!destination.topicId||Boolean(proof)),lastTestAt:proof?.testedAt??null};
  } catch(error) {
    if(error instanceof TelegramError)throw error;
    throw new TelegramError(503);
  }
}
