import { redirect } from "next/navigation";

/** RailWatch has no passwords: old invitation and reset links open the app. */
export default function SetPasswordPage() { redirect("/"); }
