import Spline from "@splinetool/react-spline";
import type { Application } from "@splinetool/runtime";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import "./scene.css";
import dynamic from "next/dynamic";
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
        triggerAnimation(moon);
        // small delay to make the moons appear sequentially
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }

    function resetCamera() {
      triggerAnimation("trigger_reset");
      if (currentCamera.current !== "main") {
        triggerAnimation("trigger_camera_main");
        currentCamera.current = "main";
      }
    }

    for (const action of actions) {
      switch (action.name) {
        case "focus_planet":
          triggerAnimation(action.planet);
          break;

        case "show_moons":
          void showMoons(action.moons);
          break;

        case "get_iss_position":
          triggerAnimation("ISS");
          break;

        case "reset_camera":
          resetCamera();
          break;

        case "show_orbit":
          triggerAnimation("trigger_camera_high_level");
          currentCamera.current = "high_level";
          break;
      }
    }
    return () => {
      cancelled = true;
    };
  }, [actions, spline]);

  return (
    <div className="size-full relative scene-bg">
      <Spline
        scene="https://prod.spline.design/yH4ADQUBzWTJ2ITk/scene.splinecode"
        onLoad={setSpline}
      />

      {chart && <Chart chart={chart} onClose={() => setChart(undefined)} />}
    </div>
  );
};

export default Scene;
