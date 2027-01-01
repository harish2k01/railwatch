import { getFeaturePolicy } from "@/lib/settings";
import { completeTelegramLogin } from "@/lib/telegram-login";
/** Consumes the verified Telegram authorization flow and returns to settings. */
export async function GET(request:Request){
 const result=new URL("/settings",process.env.APP_URL??request.url);
 try{const policy=await getFeaturePolicy(),url=new URL(request.url);if(!policy.remindersEnabled||!policy.telegramEnabled||url.searchParams.has("error"))throw new Error("Authorization unavailable");await completeTelegramLogin(url.searchParams.get("state")??"",url.searchParams.get("code")??"");result.searchParams.set("telegram","connected");}
 catch(error){console.warn("Telegram authorization rejected",{type:error instanceof Error?error.name:"UnknownError",code:typeof error==="object"&&error!==null&&"code" in error?String(error.code):"AUTHORIZATION_FAILED"});result.searchParams.set("telegram","failed");}
 return new Response(null,{status:303,headers:{Location:result.href,"Cache-Control":"no-store","Referrer-Policy":"no-referrer"}});
}
