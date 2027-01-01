import { WORKSPACE_ID } from "@/lib/workspace-id";
import {getProviderConfiguration,googleConfigured,telegramConfigured,telegramLoginConfigured} from "@/lib/provider-config";
import {getFeaturePolicy} from "@/lib/settings";
import {decryptSecret} from "@/lib/crypto";
import {z} from "zod";
import {prisma} from "@/lib/db";
import {ApiError,assertSameOrigin,jsonData,parseJson,routeError} from "@/lib/http";
import {googleReady} from "@/lib/railwatch-google";

/** Returns connection readiness without exposing delivery records or provider secrets. */
export async function GET(request:Request){try{
  const policy=await getFeaturePolicy(),config=await getProviderConfiguration();
  const [telegram,google]=await Promise.all([
    prisma.railTelegram.findUnique({where:{id: WORKSPACE_ID},select:{providerId:true,enabled:true,username:true,chatId:true,linkTokenHash:true,linkExpiresAt:true}}),
    prisma.railGoogle.findUnique({where:{id: WORKSPACE_ID},select:{enabled:true,syncedAt:true,lastError:true,calendarId:true}}),
  ]);
  const current=telegram?.providerId===config.telegram?.id;
  // Per-channel delivery health so Settings can show last sent, next due and failures.
  const kinds=["PUSH","TELEGRAM"] as const;
  const deliveries=Object.fromEntries(await Promise.all(kinds.map(async kind=>{
    const [sent,failed,next]=await Promise.all([
      prisma.railJob.findFirst({where:{kind,state:"SENT"},orderBy:{sentAt:"desc"},select:{sentAt:true}}),
      prisma.railJob.findFirst({where:{kind,state:"FAILED"},orderBy:{updatedAt:"desc"},select:{updatedAt:true,lastError:true}}),
      prisma.railJob.findFirst({where:{kind,state:"PENDING"},orderBy:{dueAt:"asc"},select:{dueAt:true}}),
    ]);
    const failing=failed&&(!sent?.sentAt||failed.updatedAt>sent.sentAt)?{at:failed.updatedAt.toISOString(),error:failed.lastError??"Delivery failed."}:null;
    return [kind,{lastSent:sent?.sentAt?.toISOString()??null,next:next?.dueAt.toISOString()??null,failing}];
  })));
  return jsonData({telegramPairingPending:Boolean(current&&telegram?.linkTokenHash&&telegram.linkExpiresAt&&telegram.linkExpiresAt>new Date()),
    telegramLoginReady:policy.telegramEnabled&&telegramLoginConfigured(config),telegramBotUsername:config.telegram?.botUsername??"",
    telegramReady:policy.telegramEnabled&&telegramConfigured(config),telegram:current&&telegram?.chatId?{enabled:telegram.enabled,username:telegram.username}:null,
    deliveries,policy,googleReady:policy.googleCalendarEnabled&&await googleReady(),google});
}catch(error){return routeError(error,request);}}

/** Turns Google Calendar sync on or off. */
export async function POST(request:Request){try{
  assertSameOrigin(request);const input=await parseJson(request,z.object({googleEnabled:z.boolean()}).strict());
  if(!(await getFeaturePolicy()).googleCalendarEnabled)throw new ApiError(403,"Google Calendar is turned off in Settings.","FEATURE_DISABLED");
  if(input.googleEnabled){const config=await getProviderConfiguration();const connection=await prisma.railGoogle.findUnique({where:{id: WORKSPACE_ID}});
    if(!googleConfigured(config)||!connection||JSON.parse(decryptSecret(connection.tokens)!).providerId!==config.google?.id)throw new ApiError(400,"Reconnect Google Calendar before resuming sync.","GOOGLE_RECONNECT_REQUIRED");
  }
  await prisma.railGoogle.updateMany({where:{id: WORKSPACE_ID},data:{enabled:input.googleEnabled}});
  return jsonData({saved:true});
}catch(error){return routeError(error,request);}}
