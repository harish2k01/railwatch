import { z } from "zod";
import { assertSameOrigin, jsonData, parseJson, routeError } from "@/lib/http";
import { exportWorkspace,loadWorkspace,loadWorkspaceMetadata, saveWorkspace } from "@/lib/railwatch-store";
import { plannerSchema } from "@/lib/travel-planner";
/** Loads the plans (or the export file's content), bringing routines, past trips and old tickets up to date. */
export async function GET(request:Request){try{const query=new URL(request.url).searchParams;if(query.get("export")==="1")return jsonData({planner:await exportWorkspace()});return jsonData(query.get("partial")==="1"?await loadWorkspaceMetadata():await loadWorkspace());}catch(e){return routeError(e,request);}}
/** Validates and saves compatible account edits using the supplied concurrency revision. */
export async function PUT(request:Request){try{assertSameOrigin(request);const input=await parseJson(request,z.object({planner:plannerSchema,revision:z.number().int().min(1),base:plannerSchema.optional(),partial:z.boolean().default(false),restore:z.boolean().default(false)}),8_000_000);return jsonData(await saveWorkspace(input.planner,input.revision,input.base,input.restore?false:input.partial,input.restore));}catch(e){return routeError(e,request);}}
