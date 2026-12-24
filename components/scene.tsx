import Spline from "@splinetool/react-spline";
import type { Application } from "@splinetool/runtime";
import { type Dispatch, useEffect, useMemo, useState } from "react";
import ChartPanel from "@/components/charts/panel";
import ViewBoundary from "@/components/view-boundary";
import { createCameraController } from "@/lib/scene-camera";
import type { SceneView, ViewUpdate } from "@/lib/scene-view";
import "./scene.css";

function SolarCanvas({ camera }: Pick<SceneView, "camera">) {
  const [spline, setSpline] = useState<Application | null>(null);
  const controller = useMemo(
    () => spline && createCameraController(spline),
    [spline],
  );
  useEffect(() => controller?.apply(camera), [camera, controller]);

  return (
    <Spline
      scene="https://prod.spline.design/yH4ADQUBzWTJ2ITk/scene.splinecode"
      onLoad={setSpline}
    />
  );
}

export default function Scene({
  view,
  dispatch,
}: {
  view: SceneView;
  dispatch: Dispatch<ViewUpdate>;
}) {
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const key = event.code;
      if (!["KeyM", "Space", "Enter", "KeyD", "Escape"].includes(key)) return;
      // Spline listens globally. Keep native button activation and camera
      // shortcuts mutually exclusive, even when a button has keyboard focus.
      event.stopPropagation();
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
          dispatch([{ name: "show_orbit" }]);
          break;
        case "Space":
          dispatch([{ name: "reset_camera" }]);
          break;
        case "Enter":
          dispatch("main_camera");
          break;
        default:
          dispatch("dismiss_chart");
      }
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [dispatch]);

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
        <SolarCanvas camera={view.camera} />
      </ViewBoundary>
      {view.chart && (
        <ChartPanel
          key={view.chartId}
          chart={view.chart}
          onClose={() => dispatch("dismiss_chart")}
        />
      )}
    </div>
  );
}
