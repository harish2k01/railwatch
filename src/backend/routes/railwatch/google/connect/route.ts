import { getProviderConfiguration,googleConfigured } from "@/lib/provider-config";
import { getFeaturePolicy } from "@/lib/settings";
import { cookies } from "@/backend/context";
import { randomBytes,createHash } from "node:crypto";
import { ApiError,assertSameOrigin,jsonData,routeError } from "@/lib/http";
import { googleRedirect } from "@/lib/railwatch-google";
import { encryptSecret } from "@/lib/crypto";
/** Starts Google's consent for calendar access only. */
export async function POST(request:Request){try{assertSameOrigin(request);if(!(await getFeaturePolicy()).googleCalendarEnabled)throw new ApiError(403,"Google Calendar is turned off in Settings.","FEATURE_DISABLED");const config=await getProviderConfiguration();const google=config.google;if(!googleConfigured(config)||!google)throw new ApiError(503,"Google Calendar has not been set up in Settings.");const state=randomBytes(32).toString("base64url"),verifier=randomBytes(32).toString("base64url");(await cookies()).set("railwatch_oauth",encryptSecret(JSON.stringify({state,verifier,providerId:google.id})),{httpOnly:true,sameSite:"lax",secure:(process.env.APP_URL??"http://localhost").startsWith("https:"),maxAge:600,path:"/api/railwatch/google"});const url=new URL("https://accounts.google.com/o/oauth2/v2/auth");url.search=new URLSearchParams({client_id:google.clientId,redirect_uri:googleRedirect(),response_type:"code",scope:"https://www.googleapis.com/auth/calendar.app.created",access_type:"offline",prompt:"consent",state,code_challenge:createHash("sha256").update(verifier).digest("base64url"),code_challenge_method:"S256"}).toString();return jsonData({url:url.href});}catch(e){return routeError(e,request);}}
