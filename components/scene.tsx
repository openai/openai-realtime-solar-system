import Spline from "@splinetool/react-spline";
import type { Application } from "@splinetool/runtime";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import "./scene.css";
import { getComponent } from "@/lib/components-mapping";
import type { SceneAction } from "@/lib/realtime-tools";

interface SceneProps {
  actions: SceneAction[];
}

const Scene: React.FC<SceneProps> = ({ actions }) => {
  const spline = useRef<Application | null>(null);
  const currentCamera = useRef("main");
  const [displayComponent, setDisplayComponent] =
    useState<React.ReactNode | null>(null);

  // Set the Spline scene on load
  const onLoad = (splineApp: Application) => {
    spline.current = splineApp;
  };

  // Keydown listener
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Reset UI when "d" key is pressed, to clear data without tool calls from the model
      if (event.code === "d") {
        setDisplayComponent(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  // Tool calls handling
  useEffect(() => {
    setDisplayComponent(null);
    if (!actions.length) return;
    let cancelled = false;

    // Trigger animation in spline for a given object
    // The mouseDown events need to be set up in the spline scene
    function triggerAnimation(objectName: string) {
      if (spline.current) {
        try {
          spline.current.emitEvent("mouseDown", objectName);
        } catch (error) {
          console.error("Failed to trigger animation:", error);
        }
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
      console.log("Resetting camera to initial position");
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

        case "display_data":
          setDisplayComponent(getComponent(action.chart));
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
  }, [actions]);

  return (
    <div className="size-full relative scene-bg">
      <Spline
        scene="https://prod.spline.design/yH4ADQUBzWTJ2ITk/scene.splinecode"
        onLoad={onLoad}
      />

      {displayComponent && (
        <div className="absolute top-0 text-white right-16 h-full flex items-center justify-center">
          {displayComponent}
        </div>
      )}
    </div>
  );
};

export default Scene;
