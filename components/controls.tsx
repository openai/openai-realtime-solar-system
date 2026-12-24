import { LoaderCircle, Mic, MicOff, Wifi } from "lucide-react";
import type React from "react";

interface ControlsProps {
  isConnected: boolean;
  isConnecting: boolean;
  isListening: boolean;
  handleConnectClick: () => void;
  handleMicToggleClick: () => void;
}

const Controls: React.FC<ControlsProps> = ({
  isConnected,
  isConnecting,
  isListening,
  handleConnectClick,
  handleMicToggleClick,
}) => {
  return (
    <div className="absolute top-4 right-4 flex items-center z-10">
      <button
        type="button"
        aria-label={
          isConnecting
            ? "Cancel connection"
            : isConnected
              ? "Disconnect"
              : "Connect"
        }
        className="flex bg-slate-800 p-2.5 items-center rounded-full mr-2 cursor-pointer"
        onClick={handleConnectClick}
      >
        {isConnecting ? (
          <LoaderCircle className="size-6 text-white motion-safe:animate-spin" />
        ) : (
          <Wifi
            className={`h-6 w-6 ${
              isConnected ? "text-green-500" : "text-red-500"
            }`}
          />
        )}
      </button>
      <button
        type="button"
        aria-label={isListening ? "Mute microphone" : "Unmute microphone"}
        disabled={!isConnected && !isListening}
        className={`flex bg-slate-800 p-2.5 items-center rounded-full ${
          isConnected || isListening ? "cursor-pointer" : "cursor-not-allowed"
        }`}
        onClick={handleMicToggleClick}
      >
        {isListening ? (
          <Mic className="h-6 w-6 text-green-500" />
        ) : (
          <MicOff className="h-6 w-6 text-red-500" />
        )}
      </button>
    </div>
  );
};

export default Controls;
