"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import Controls from "@/components/controls";
import Logs from "@/components/logs";
import Scene from "@/components/scene";
import { createSession } from "@/lib/realtime-session";
import { updateView } from "@/lib/scene-view";

export default function App() {
  const session = useRef<ReturnType<typeof createSession> | null>(null);
  const [logs, setLogs] = useState<unknown[]>([]);
  const [view, dispatch] = useReducer(updateView, { chartId: 0 });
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
        dispatch([]);
        setError(message);
      },
      onMicrophone: (active) => {
        setIsListening(active);
        if (active) setError(undefined);
      },
      onError: setError,
      onLog: (items) =>
        setLogs((previous) => [...items, ...previous].slice(0, 100)),
      onActions: dispatch,
    });
    void session.current.start();
  }

  return (
    <main
      className="relative h-dvh w-full overflow-hidden outline-none"
      tabIndex={-1}
      onClickCapture={(event) => {
        // Pointer clicks should leave camera shortcuts on the scene. Keyboard
        // and assistive activations (detail 0) retain native button focus.
        if (
          event.detail > 0 &&
          event.target instanceof Element &&
          event.target.closest("button")
        ) {
          event.currentTarget.focus({ preventScroll: true });
        }
      }}
    >
      <Scene view={view} dispatch={dispatch} />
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
