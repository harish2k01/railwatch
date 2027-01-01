import { z } from "zod";
import { prisma } from "@/lib/db";
import { getAppSettings,publicPolicy } from "@/lib/settings";
import { assertSameOrigin,jsonData,parseJson,routeError } from "@/lib/http";
const clock=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/,"Use a time such as 08:00.");
const schema=z.object({weekStartsOn:z.union([z.literal(0),z.literal(1)]),routineHorizonMode:z.enum(["months","count"]),routineMonthsAhead:z.number().int().min(1).max(24),routineTicketCount:z.number().int().min(1).max(100),bookingWindowDays:z.number().int().min(1).max(365),bookingOpensAt:clock,tatkalDaysBefore:z.number().int().min(0).max(30),tatkalAcAt:clock,tatkalNonAcAt:clock,remindersEnabled:z.boolean(),telegramEnabled:z.boolean(),googleCalendarEnabled:z.boolean(),ticketUploadsEnabled:z.boolean(),calendarExportEnabled:z.boolean()}).strict().partial().refine(value=>Object.keys(value).length>0,"Choose settings to update.");
/** Returns the settings that apply to the whole app. */
export async function GET(request:Request){try{return jsonData(publicPolicy(await getAppSettings()));}catch(e){return routeError(e,request);}}
/** Saves the submitted group of settings. */
export async function PATCH(request:Request){try{assertSameOrigin(request);const input=await parseJson(request,schema,4096);await getAppSettings();return jsonData(publicPolicy(await prisma.appSettings.update({where:{id:"global"},data:input})));}catch(e){return routeError(e,request);}}
