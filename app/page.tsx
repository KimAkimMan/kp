import { Suspense } from "react";
import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/modules/auth/auth.context";
import Application from "./Application";
import { SessionPending } from "./components/SessionPending";

async function Entry() {
  // Only a hint. The API validates the session before any private UI is mounted.
  // A separate API host may own a cookie that this server cannot see.
  const remoteApi = /^(?:https?:)?\/\//i.test(process.env.NEXT_PUBLIC_API_URL ?? "");
  const restoreSession = remoteApi || (await cookies()).has(SESSION_COOKIE);
  return <Application restoreSession={restoreSession} />;
}

export default function Home() {
  return (
    <Suspense fallback={<SessionPending />}>
      <Entry />
    </Suspense>
  );
}
