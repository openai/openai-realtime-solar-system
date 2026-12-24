"use client";

import { X } from "lucide-react";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import ChartPanel from "@/components/charts/panel";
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

  const onNavigation = useCallback(() => session.current?.onNavigation(), []);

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
      onMouseDownCapture={(event) => {
        // Native focus moves on mouse down, even when a drag cancels the
        // click. Leave keyboard and assistive button activation alone.
        if (
          event.button === 0 &&
          event.target instanceof Element &&
          event.target.closest("button")
        ) {
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
        }
      }}
    >
      <Scene
        camera={view.camera}
        dispatch={dispatch}
        onNavigation={onNavigation}
      />
      <div className="pointer-events-none absolute inset-x-0 top-18 bottom-3 flex flex-col items-end gap-2 px-4 sm:px-8">
        {view.chart && (
          <ChartPanel
            key={view.chartId}
            chart={view.chart}
            onClose={() => dispatch("dismiss_chart")}
          />
        )}
        {error && (
          <div className="pointer-events-auto flex max-h-[40dvh] max-w-sm shrink-0 items-start gap-2 overflow-y-auto rounded-xl bg-slate-900 p-3 text-sm text-white">
            <p role="alert">{error}</p>
            <button
              type="button"
              className="cursor-pointer p-1"
              aria-label="Dismiss error"
              onClick={() => setError(undefined)}
            >
              <X size={18} />
            </button>
          </div>
        )}
      </div>
      <Controls
        handleConnectClick={toggleSession}
        handleMicToggleClick={() => session.current?.toggleMicrophone()}
        isConnected={status === "connected"}
        isConnecting={status === "connecting"}
        isListening={isListening}
      />
      <Logs messages={logs} />
    </main>
  );
}
