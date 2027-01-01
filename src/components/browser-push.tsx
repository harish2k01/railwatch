"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { apiRequest } from "@/lib/client-api";

const subscribe = () => () => {};
const capable = () => window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

/** Reminders on this browser: whether it can show them, whether it is registered, and turning them on, off or testing them. */
export function usePush({ notice, fail }: { notice: (message: string) => void; fail: (message: string) => void }) {
  const supported = useSyncExternalStore(subscribe, capable, () => false);
  const [connected, setConnected] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    if (capable()) void navigator.serviceWorker.getRegistration().then(async registration => {
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) { const status = await apiRequest<{ subscribed: boolean }>("/api/railwatch/push", { method: "POST", body: JSON.stringify({ action: "status", endpoint: subscription.endpoint }) }); if (live) setConnected(status.subscribed); }
    }).catch(() => {});
    return () => { live = false; };
  }, []);
  /** Changes only this browser; other devices keep their own registration. */
  async function run(kind: "enable" | "remove" | "test") {
    setBusy(true);
    try {
      if (kind === "enable") {
        // Permission must be requested before awaiting network calls on iOS.
        if (await Notification.requestPermission() !== "granted") throw new Error("Allow notifications in your browser or phone settings first.");
        const config = await apiRequest<{ publicKey: string; enabled: boolean }>("/api/railwatch/push");
        if (!config.enabled) throw new Error("Reminders are turned off under Settings, Features.");
        await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
        const registration = await navigator.serviceWorker.ready;
        const bytes = Uint8Array.from(atob(config.publicKey.replace(/-/g, "+").replace(/_/g, "/")), character => character.charCodeAt(0));
        const subscription = await registration.pushManager.getSubscription() ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
        await apiRequest("/api/railwatch/push", { method: "POST", body: JSON.stringify({ action: "subscribe", subscription: subscription.toJSON() }) });
        setConnected(true); notice("Reminders are on for this device.");
      } else {
        const subscription = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
        if (!subscription) { setConnected(false); throw new Error("Turn on reminders on this device first."); }
        await apiRequest("/api/railwatch/push", { method: "POST", body: JSON.stringify({ action: kind, endpoint: subscription.endpoint }) });
        if (kind === "remove") { await subscription.unsubscribe(); setConnected(false); notice("Reminders are off for this device."); }
        else notice("Test sent. Check this device’s notifications.");
      }
    } catch (error) { fail(error instanceof Error ? error.message : "Could not change this device’s notifications."); }
    finally { setBusy(false); }
  }
  return { supported, connected, busy, run };
}
