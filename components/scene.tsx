import Spline from "@splinetool/react-spline";
import type { Application } from "@splinetool/runtime";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import "./scene.css";
import dynamic from "next/dynamic";
import { focusJupiterMoon, moonView } from "@/lib/moon-view";
import type { ChartData, SceneAction } from "@/lib/realtime-tools";

const Chart = dynamic(() => import("@/components/charts/chart"), {
  ssr: false,
});

interface SceneProps {
  actions: SceneAction[];
}

const Scene: React.FC<SceneProps> = ({ actions }) => {
  const [spline, setSpline] = useState<Application | null>(null);
  const currentCamera = useRef("main");
  const shownMoons = useRef(new Set<string>());
  const [chart, setChart] = useState<ChartData>();

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (
        event.code === "KeyD" ||
        event.key === "Escape" ||
        event.code === "Space"
      ) {
        setChart(undefined);
      }
      if (event.code === "KeyM") currentCamera.current = "high_level";
      if (event.code === "Enter") currentCamera.current = "main";
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    const display = actions.findLast(
      (action) => action.name === "display_data",
    );
    setChart(display?.chart);
  }, [actions]);

  // Spline loads asynchronously. Apply the latest actions once the scene is ready.
  useEffect(() => {
    if (!spline || !actions.length) return;
    let cancelled = false;
    let cancelCloseUp: (() => void) | undefined;

    function triggerAnimation(objectName: string) {
      try {
        spline?.emitEvent("mouseDown", objectName);
      } catch (error) {
        console.error("Failed to trigger animation:", error);
      }
    }

    // Show moons in sequence
    async function showMoons(moons: string[]) {
      for (const moon of moons) {
        if (cancelled) return;
        // The scene creates a persistent copy each time this event fires.
        if (shownMoons.current.has(moon)) continue;
        triggerAnimation(moon);
        shownMoons.current.add(moon);
        // small delay to make the moons appear sequentially
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }

    function restoreMainCamera() {
      if (currentCamera.current !== "main") {
        triggerAnimation("trigger_camera_main");
        currentCamera.current = "main";
      }
    }

    const view = moonView(actions);
    for (const action of actions) {
      switch (action.name) {
        case "focus_planet":
          if (action.planet === view?.planet) break;
          restoreMainCamera();
          triggerAnimation(action.planet);
          break;

        case "get_iss_position":
          restoreMainCamera();
          triggerAnimation("ISS");
          break;

        case "reset_camera":
          triggerAnimation("trigger_reset");
          restoreMainCamera();
          break;

        case "show_orbit":
          triggerAnimation("trigger_camera_high_level");
          currentCamera.current = "high_level";
          break;
      }
    }
    if (view) {
      if (view.planet) {
        restoreMainCamera();
        // The native transition restores the correct lens as well as the position.
        triggerAnimation(view.planet);
        if (view.planet === "Jupiter" && view.moons.length === 1) {
          cancelCloseUp = focusJupiterMoon(spline, view.moons[0]);
        }
      }
      void showMoons(view.moons);
    }
    return () => {
      cancelCloseUp?.();
      cancelled = true;
    };
  }, [actions, spline]);

  return (
    <div className="size-full relative scene-bg">
      <Spline
        scene="https://prod.spline.design/yH4ADQUBzWTJ2ITk/scene.splinecode"
        onLoad={(app) => {
          shownMoons.current.clear();
          setSpline(app);
        }}
      />

      {chart && <Chart chart={chart} onClose={() => setChart(undefined)} />}
    </div>
  );
};

export default Scene;
