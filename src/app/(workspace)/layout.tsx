import { Manrope } from "next/font/google";
import { getPolicy } from "@/lib/backend-client";
import { AccountApp } from "@/components/travel-planner/account-app";
const font=Manrope({subsets:["latin"],variable:"--font-railwatch",display:"swap"});
export const dynamic="force-dynamic";
/** Loads the app's settings once for every page. */
export default async function Layout({children}:{children:React.ReactNode}){const policy=await getPolicy();return <div className={font.variable}><AccountApp policy={policy}/>{children}</div>;}
