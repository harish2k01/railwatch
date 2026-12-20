import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/auth-screen";
import { getSessionState } from "@/lib/backend-client";

export const dynamic = "force-dynamic";

/** Renders the one-time invitation or password-reset form. */
export default async function SetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; type?: string }> }) {
  // A single-person RailWatch has no passwords to set.
  if ((await getSessionState()).singleUser) redirect("/");
  const { token, type } = await searchParams;
  return (
    <AuthScreen
      mode="tokenPassword"
      allowSignups={false}
      token={token}
      tokenType={type === "invitation" ? "invitation" : "reset"}
    />
  );
}
