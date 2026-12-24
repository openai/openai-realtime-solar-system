"use client";

import { useEffect, useRef, useState } from "react";
import Controls from "@/components/controls";
import Logs from "@/components/logs";
import Scene from "@/components/scene";
import { createSession } from "@/lib/realtime-session";
import type { SceneAction } from "@/lib/realtime-tools";

export default function App() {
  const session = useRef<ReturnType<typeof createSession> | null>(null);
  const [logs, setLogs] = useState<unknown[]>([]);
  const [actions, setActions] = useState<SceneAction[]>([]);
  const [status, setStatus] = useState<"idle" | "connecting" | "connected">(
    "idle",
  );
  const [isListening, setIsListening] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    const disconnect = () => session.current?.close();
    window.addEventListener("pagehide", disconnect);
    return () => {
      window.removeEventListener("pagehide", disconnect);
      disconnect();
    };
  }, []);

  function toggleSession() {
    if (session.current) {
      session.current.close();
      return;
    }

    setError(undefined);
    setLogs([]);
    setStatus("connecting");
    session.current = createSession({
      onOpen: () => setStatus("connected"),
      onClose: (message) => {
        session.current = null;
        setStatus("idle");
        setIsListening(false);
        setActions([]);
        setError(message);
      },
      onMicrophone: (active) => {
        setIsListening(active);
        if (active) setError(undefined);
      },
      onError: setError,
      onLog: (items) =>
        setLogs((previous) => [...items, ...previous].slice(0, 100)),
      onActions: setActions,
    });
    void session.current.start();
  }

  return (
    <main className="relative h-dvh w-full overflow-hidden">
      <Scene actions={actions} />
      <Controls
        handleConnectClick={toggleSession}
        handleMicToggleClick={() => session.current?.toggleMicrophone()}
        isConnected={status === "connected"}
        isConnecting={status === "connecting"}
        isListening={isListening}
      />
      {error && (
        <p
          role="alert"
          className="absolute top-18 right-4 left-4 ml-auto max-w-sm rounded-xl bg-slate-900 p-3 text-sm text-white"
        >
          {error}
        </p>
      )}
      <Logs messages={logs} />
    </main>
  );
}
