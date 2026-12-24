import Spline from "@splinetool/react-spline";
import { type Dispatch, useEffect, useState } from "react";
import ViewBoundary from "@/components/view-boundary";
import { createCameraController } from "@/lib/scene-camera";
import type { SceneView, ViewUpdate } from "@/lib/scene-view";
import "./scene.css";

interface CanvasProps {
  camera: SceneView["camera"];
  onNavigation: () => void;
}

function SolarCanvas({ camera, onNavigation }: CanvasProps) {
  const [controller, setController] =
    useState<ReturnType<typeof createCameraController>>();
  useEffect(() => controller?.apply(camera), [camera, controller]);

  return (
    <Spline
      scene="https://prod.spline.design/yH4ADQUBzWTJ2ITk/scene.splinecode"
      onLoad={(app) => setController(createCameraController(app, onNavigation))}
    >
      <p
        role="status"
        className="absolute inset-x-0 top-1/2 text-center text-sm text-slate-200"
      >
        Loading solar system…
      </p>
    </Spline>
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
      // Spline also listens globally. Only one handler should act on each key.
      event.stopPropagation();
      const target = event.target instanceof Element ? event.target : null;
      // Native Enter repeats could toggle Mute or Disconnect back on.
      if (key === "Enter" && event.repeat && target?.closest("button"))
        return event.preventDefault();
      if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing)
        return;
      if (
        key !== "Escape" &&
        target?.closest("button, a, input, textarea, select, [contenteditable]")
      )
        return;
      event.preventDefault();
      if (event.repeat) return;
      if (key === "KeyD" || key === "Escape") return dispatch("dismiss_chart");
      if (key !== "Enter" || camera?.name === "show_orbit") onNavigation();
      if (key === "Space") dispatch([{ name: "reset_camera" }]);
      else dispatch(key === "KeyM" ? "orbit_camera" : "main_camera");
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
