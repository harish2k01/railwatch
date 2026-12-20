import { Prisma } from "@prisma/client";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { ApiError,assertSameOrigin,jsonData,parseJson,routeError } from "@/lib/http";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getFeaturePolicy } from "@/lib/settings";
import { writeAudit } from "@/lib/audit";
const schema=z.object({name:z.string().trim().min(2).max(120),email:z.string().trim().email().max(254).toLowerCase(),phoneNumber:z.string().trim().max(20).refine(v=>!v||/^\+[1-9]\d{7,14}$/.test(v),"Use an international number starting with +.")}).strict();
/** Returns the owner's profile and non-secret policy. */
export async function GET(request:Request){try{const user=await requireUser();return jsonData({...user,name:user.name??user.email,policy:await getFeaturePolicy()});}catch(e){return routeError(e,request);}}
/** Saves the owner's name, reminder email and phone; a new email needs verifying again before reminders use it. */
export async function PATCH(request:Request){try{assertSameOrigin(request);const user=await requireUser();await enforceRateLimit(request,"profile:"+user.id,10,60000);const input=await parseJson(request,schema,4096);
const saved=await prisma.$transaction(async tx=>{await tx.$queryRaw`SELECT id FROM "User" WHERE id=${user.id} FOR UPDATE`;const record=await tx.user.findUniqueOrThrow({where:{id:user.id}});const changed=input.email!==record.email;const saved=await tx.user.update({where:{id:user.id},data:{name:input.name,email:input.email,phoneNumber:input.phoneNumber||null,...(changed?{emailVerifiedAt:null}:{})}});if(changed)await tx.accountToken.deleteMany({where:{userId:user.id,usedAt:null}});return saved;});
await writeAudit({actorId:user.id,action:"user.profile_updated",targetType:"User",targetId:user.id,request});return jsonData({id:saved.id,name:saved.name??saved.email,email:saved.email,phoneNumber:saved.phoneNumber??"",role:saved.role,emailVerified:Boolean(saved.emailVerifiedAt),policy:await getFeaturePolicy()});
}catch(e){if(e instanceof Prisma.PrismaClientKnownRequestError&&e.code==="P2002")return routeError(new ApiError(409,"This email is already registered.","EMAIL_IN_USE"),request);return routeError(e,request);}}
