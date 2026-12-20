import { redirect } from "next/navigation";
/** Members were removed with accounts: old links open Workspace settings. */
export default function Page(){redirect("/settings/workspace");}
