import Spline from "@splinetool/react-spline";
import type { Application } from "@splinetool/runtime";
import { type Dispatch, useEffect, useMemo, useState } from "react";
import ViewBoundary from "@/components/view-boundary";
import { createCameraController } from "@/lib/scene-camera";
import type { SceneView, ViewUpdate } from "@/lib/scene-view";
import "./scene.css";

interface CanvasProps {
  camera: SceneView["camera"];
  onNavigation: () => void;
}

function SolarCanvas({ camera, onNavigation }: CanvasProps) {
  const [spline, setSpline] = useState<Application | null>(null);
  const controller = useMemo(
    () => spline && createCameraController(spline, onNavigation),
    [spline, onNavigation],
  );
  useEffect(() => controller?.apply(camera), [camera, controller]);

  return (
    <>
      {!spline && (
        <p
          role="status"
          className="absolute inset-x-0 top-1/2 text-center text-sm text-slate-200"
        >
          Loading solar system…
        </p>
      )}
      <Spline
        scene="https://prod.spline.design/yH4ADQUBzWTJ2ITk/scene.splinecode"
        onLoad={setSpline}
      />
    </>
  );
}

export default function Scene({
  camera,
  onNavigation,
  dispatch,
}: CanvasProps & {
  dispatch: Dispatch<ViewUpdate>;
}) {
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const key = event.code === "NumpadEnter" ? "Enter" : event.code;
      if (!["KeyM", "Space", "Enter", "KeyD", "Escape"].includes(key)) return;
      // Spline listens globally. Keep native button activation and camera
      // shortcuts mutually exclusive, even when a button has keyboard focus.
      event.stopPropagation();
      // A held Enter activates native buttons on each keydown, even after
      // the first activation changes Mute to Unmute or Disconnect to Connect.
      if (
        key === "Enter" &&
        event.repeat &&
        event.target instanceof Element &&
        event.target.closest("button")
      ) {
        event.preventDefault();
        return;
      }
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing)
        return;
      if (
        event.target instanceof Element &&
        event.target.closest(
          "button, a, input, textarea, select, [contenteditable]",
        ) &&
        key !== "Escape"
      )
        return;
      event.preventDefault();
      if (event.repeat) return;
      switch (key) {
        case "KeyM":
          onNavigation();
          dispatch("orbit_camera");
          break;
        case "Space":
          onNavigation();
          dispatch([{ name: "reset_camera" }]);
          break;
        case "Enter":
          if (camera?.name === "show_orbit") onNavigation();
          dispatch("main_camera");
          break;
        default:
          dispatch("dismiss_chart");
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [camera?.name, dispatch, onNavigation]);

  return (
    <div className="size-full relative scene-bg">
      <ViewBoundary
        key={retry}
        fallback={
          <div className="grid size-full place-items-center text-white">
            <button
              type="button"
              className="rounded-xl bg-slate-800 p-4 cursor-pointer"
              onClick={() => setRetry((v) => v + 1)}
            >
              Scene unavailable. Retry
            </button>
          </div>
        }
      >
        <SolarCanvas camera={camera} onNavigation={onNavigation} />
      </ViewBoundary>
    </div>
  );
}
