import { prisma } from "@/lib/db";
import { assertSameOrigin,jsonData,parseJson,routeError } from "@/lib/http";
import { getAppSettings } from "@/lib/settings";
import { getProviderConfiguration,providerSummary,providerUpdateSchema,resolveProviderConfiguration,updateProviderConfiguration } from "@/lib/provider-config";
import { enforceRateLimit } from "@/lib/rate-limit";
/** Returns non-secret provider configuration summaries. */
export async function GET(request:Request){try{return jsonData(providerSummary(await getProviderConfiguration()));}catch(e){return routeError(e,request);}}
/** Validates and stores encrypted provider updates and removes obsolete connections. */
export async function PATCH(request:Request){try{
  assertSameOrigin(request);await enforceRateLimit(request,"settings:providers",10,60000);const input=await parseJson(request,providerUpdateSchema,12288);await getAppSettings();
  const result=await prisma.$transaction(async tx=>{
    await tx.$queryRaw`SELECT id FROM "AppSettings" WHERE id='global' FOR UPDATE`;
    const settings=await tx.appSettings.findUniqueOrThrow({where:{id:"global"}});const changed=updateProviderConfiguration(resolveProviderConfiguration(settings.providerConfig),input);
    await tx.appSettings.update({where:{id:"global"},data:{providerConfig:changed.payload}});
    if(changed.telegramChanged)await tx.railTelegram.deleteMany({});
    if(changed.googleChanged)await tx.railGoogle.updateMany({data:{enabled:false,lease:null,leaseUntil:null,lastError:"Google configuration changed. Reconnect Google Calendar in Settings."}});
    return providerSummary(changed.next);
  });
  return jsonData(result);
}catch(e){return routeError(e,request);}}
