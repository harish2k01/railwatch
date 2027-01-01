import { WORKSPACE_ID, lockWorkspace } from "./workspace-id";
import { createHash } from "node:crypto";
import { z } from "zod";
import { ApiError } from "./http";
import { prisma } from "./db";
import { decryptSecret, encryptSecret } from "./crypto";
import { getProviderConfiguration, resolveProviderConfiguration, telegramConfigured, type TelegramConfiguration } from "./provider-config";
import { enforceRateLimit } from "./rate-limit";
export const /** Hashes one-time Telegram credentials before storage. */ tokenHash=(token:string)=>createHash("sha256").update(token).digest("hex");
export const /** Hashes a Telegram chat identifier without persisting its raw value. */ telegramChatHash=(providerId:string,chatId:string)=>tokenHash(`${providerId}:${chatId}`);
/** Makes a bounded Telegram Bot API request without logging bot tokens or raw messages. */
export async function telegramRequest<T>(token:string,method:"getMe"|"deleteWebhook"|"getUpdates"|"sendMessage",body:object={}):Promise<T>{
 const send=()=>fetch(`https://api.telegram.org/bot${token}/${method}`,{method:"POST",redirect:"error",headers:{"Content-Type":"application/json"},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});
 // Retry one network failure for reads; a lost sendMessage response may already have delivered the message.
 let response:Response;try{response=await send();}catch{if(method==="sendMessage")throw new ApiError(502,"Telegram could not be reached. Try again.","TELEGRAM_UNAVAILABLE");try{response=await send();}catch{throw new ApiError(502,"Telegram could not be reached. Try again.","TELEGRAM_UNAVAILABLE");}}
 const data=await response.json().catch(()=>null);
 if(!response.ok||!data?.ok){
  const status=Number(data?.error_code??response.status);
  throw new ApiError(502,status===409?"Another application is reading this bot’s messages. Use a dedicated bot for RailWatch.":status===401?"Telegram rejected the bot token. Update it from BotFather.":status===429?"Telegram is temporarily limiting requests. RailWatch will retry automatically.":"Telegram rejected the request. Try again shortly.",`TELEGRAM_${status}`);
 }
 return data.result as T;
}
/** Sends a booking reminder to the linked chat. */
export async function sendTelegram(chatId:string,message:string,providerId:string,url?:string){const config=await getProviderConfiguration();if(!telegramConfigured(config)||config.telegram?.id!==providerId)throw new ApiError(409,"Reconnect Telegram before sending reminders.");const result=await telegramRequest<{message_id:number}>(config.telegram.botToken,"sendMessage",{chat_id:chatId,text:message,...(url&&/^https:\/\//.test(url)?{reply_markup:{inline_keyboard:[[{text:"Open RailWatch",url}]]}}:{}),link_preview_options:{is_disabled:true}});if(!Number.isSafeInteger(result.message_id))throw new ApiError(502,"Telegram did not confirm the message.");return String(result.message_id);}
export const telegramUpdateSchema=z.object({update_id:z.number().int().nonnegative(),message:z.object({text:z.string().max(4096).optional(),chat:z.object({id:z.number().int().safe(),type:z.string()}),from:z.object({id:z.number().int().safe(),is_bot:z.boolean().optional(),username:z.string().max(100).optional()}).optional()}).optional()});
/** Validates private bot messages and consumes unexpired pairing codes. */
export async function receiveTelegramUpdate(update:z.infer<typeof telegramUpdateSchema>,config:TelegramConfiguration){
 const message=update.message;if(!message||message.chat.type!=="private"||!message.from||message.from.is_bot||message.from.id!==message.chat.id)return null;
 const chatId=String(message.chat.id),chatHash=telegramChatHash(config.id,chatId),match=message.text?.match(/^\/start(?:@[A-Za-z0-9_]+)? ([A-Za-z0-9_-]{43})$/),pair=message.text?.match(/^\/connect(?:@[A-Za-z0-9_]+)?\s+([A-Fa-f0-9]{4}-?[A-Fa-f0-9]{4}-?[A-Fa-f0-9]{4})\s*$/);
 if(message.text==="/start"||message.text==="/help"||message.text==="/connect")return {method:"sendMessage",chat_id:chatId,text:"🚆 Welcome to RailWatch!\n\nYour journeys. Right on time.\n\nGet reminders before booking opens for your planned train journeys.\n\nConnect this chat:\n1. Open RailWatch.\n2. Open Settings → Reminders → Pair With Code.\n3. Send /connect followed by your one-time code here.\n\nSend /stop to pause reminders. Book and cancel your tickets through IRCTC."};
 if(!match&&!pair&&message.text!=="/stop")return null;
 if(pair)await enforceRateLimit(new Request("https://railwatch.invalid"),"telegram:pair",5,60000,chatHash);
 return prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM "AppSettings" WHERE id='global' FOR UPDATE`;
  const settings=await tx.appSettings.findUniqueOrThrow({where:{id:"global"}}),current=resolveProviderConfiguration(settings.providerConfig).telegram;
  if(!settings.telegramEnabled||!settings.remindersEnabled||current?.id!==config.id||!current.webhookReady)return null;
  if(message.text==="/stop"){const result=await tx.railTelegram.updateMany({where:{providerId:config.id,chatHash},data:{enabled:false,linkTokenHash:null,linkExpiresAt:null}});return result.count?{method:"sendMessage",chat_id:chatId,text:"Telegram booking reminders are paused. You can reconnect or enable them in RailWatch Settings."}:null;}
  const connection=await tx.railTelegram.findFirst({where:{providerId:config.id,linkTokenHash:tokenHash(pair?pair[1].replaceAll("-","").toUpperCase():match![1]),linkExpiresAt:{gt:new Date()}}});if(!connection)return {method:"sendMessage",chat_id:chatId,text:"This connection code is invalid or expired. Generate a new code in RailWatch Settings → Reminders."};
  await lockWorkspace(tx);
  const claimed=await tx.railTelegram.updateMany({where:{id: WORKSPACE_ID,linkTokenHash:connection.linkTokenHash,linkExpiresAt:{gt:new Date()}},data:{chatId:encryptSecret(chatId),chatHash,username:message.from!.username??null,enabled:true,linkTokenHash:null,linkExpiresAt:null,authStateHash:null,authPayload:null,authExpiresAt:null}});
  return claimed.count?{method:"sendMessage",chat_id:chatId,text:"Telegram is connected to RailWatch. Booking reminders will arrive here. Send /stop to pause them."}:null;
 });
}
/** Links the verified Telegram chat. */
export async function bindTelegramAccount(chatId:string,username:string|null,bot:TelegramConfiguration,credentialHash:string){
 await prisma.$transaction(async tx=>{
  await tx.$queryRaw`SELECT id FROM "AppSettings" WHERE id='global' FOR UPDATE`;
  const settings=await tx.appSettings.findUniqueOrThrow({where:{id:"global"}}),current=resolveProviderConfiguration(settings.providerConfig).telegram;
  if(!settings.telegramEnabled||!settings.remindersEnabled||!current?.webhookReady||current.id!==bot.id||tokenHash(`${current.clientId}:${current.clientSecret}`)!==credentialHash)throw new ApiError(409,"Telegram setup changed. Connect again.");
  await lockWorkspace(tx);
  const chatHash=telegramChatHash(bot.id,chatId);
  const data={providerId:bot.id,chatId:encryptSecret(chatId),chatHash,username,enabled:true,linkTokenHash:null,linkExpiresAt:null,authStateHash:null,authPayload:null,authExpiresAt:null};
  const existing=await tx.railTelegram.findUnique({where:{id: WORKSPACE_ID}});if(!existing||existing.providerId!==bot.id||existing.authStateHash||existing.linkTokenHash)throw new ApiError(409,"Connection cancelled or replaced. Try again.");
  await tx.railTelegram.update({where:{id: WORKSPACE_ID},data});
 });
}
/** Resolves the chat to write to for the currently configured bot. */
export function telegramRecipient(connection:{chatId:string|null;enabled:boolean;providerId:string}|null,providerId?:string){return connection?.enabled&&connection.providerId===providerId?decryptSecret(connection.chatId)??"":"";}
