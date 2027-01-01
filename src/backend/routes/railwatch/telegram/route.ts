import { WORKSPACE_ID } from "@/lib/workspace-id";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { ApiError,assertSameOrigin,jsonData,parseJson,routeError } from "@/lib/http";
import { getFeaturePolicy } from "@/lib/settings";
import { getProviderConfiguration,telegramConfigured,telegramLoginConfigured } from "@/lib/provider-config";
import { sendTelegram,telegramRecipient,tokenHash } from "@/lib/telegram";
import { beginTelegramLogin } from "@/lib/telegram-login";
import { enforceRateLimit } from "@/lib/rate-limit";
/** Performs Telegram pairing, preference, disconnect, or test actions. */
export async function POST(request:Request){try{
 assertSameOrigin(request);await enforceRateLimit(request,"telegram:connection",10,60000);const input=await parseJson(request,z.object({action:z.enum(["authorize","pair","connect","disconnect","enable","pause","test"])}).strict(),1024);
 if(input.action==="disconnect"){await prisma.railTelegram.deleteMany({where:{id: WORKSPACE_ID}});return jsonData({saved:true});}
 const policy=await getFeaturePolicy();if(!policy.telegramEnabled||!policy.remindersEnabled)throw new ApiError(403,"Telegram reminders are turned off in Settings.");const config=await getProviderConfiguration(),bot=config.telegram;if(!bot||!telegramConfigured(config))throw new ApiError(400,"Telegram setup is incomplete. Add your bot in Settings.");
 if(input.action==="authorize"){if(!telegramLoginConfigured(config))throw new ApiError(400,"Telegram authorization is not configured. Use Pair With Code, or add Telegram login credentials in Settings.");return jsonData({url:await beginTelegramLogin(bot)});}
 if(input.action==="pair"){const code=randomBytes(6).toString("hex").toUpperCase(),data={providerId:bot.id,linkTokenHash:tokenHash(code),linkExpiresAt:new Date(Date.now()+600000),authStateHash:null,authPayload:null,authExpiresAt:null};await prisma.railTelegram.upsert({where:{id: WORKSPACE_ID},create:{...data},update:data});return jsonData({code:code.match(/.{4}/g)!.join("-"),botUsername:bot.botUsername,expiresAt:data.linkExpiresAt});}
 if(input.action==="connect"){const token=randomBytes(32).toString("base64url"),data={providerId:bot.id,linkTokenHash:tokenHash(token),linkExpiresAt:new Date(Date.now()+600000)};await prisma.railTelegram.upsert({where:{id: WORKSPACE_ID},create:{...data},update:data});return jsonData({url:`https://t.me/${bot.botUsername}?start=${token}`,expiresAt:data.linkExpiresAt});}
 const connection=await prisma.railTelegram.findUnique({where:{id: WORKSPACE_ID}});if(!connection?.chatId||connection.providerId!==bot.id)throw new ApiError(400,"Connect your Telegram account first.");
 if(input.action==="test"){if(!connection.enabled)throw new ApiError(400,"Enable Telegram reminders before testing.");await sendTelegram(telegramRecipient(connection,bot.id),"🚆 RailWatch · Connection Test\n\nYour Telegram connection is working. Booking reminders will follow your personal reminder preferences.",bot.id);return jsonData({saved:true});}
 await prisma.railTelegram.update({where:{id: WORKSPACE_ID},data:{enabled:input.action==="enable"}});return jsonData({saved:true});
}catch(e){return routeError(e,request);}}
