import { CodeXml, SidebarClose } from "lucide-react";
import type React from "react";
import { useState } from "react";

interface LogsProps {
  messages: unknown[];
}

const Logs: React.FC<LogsProps> = ({ messages }) => {
  const [isConsoleOpen, setIsConsoleOpen] = useState(false);

  const toggleConsole = () => {
    setIsConsoleOpen(!isConsoleOpen);
  };

  return (
    <div className="absolute top-4 left-4 z-20">
      <button
        type="button"
        aria-label="Open logs"
        aria-expanded={isConsoleOpen}
        onClick={toggleConsole}
        className="cursor-pointer bg-slate-800 text-white rounded-full p-2.5 flex items-center justify-center"
      >
        <CodeXml size={24} />
      </button>
      <div
        inert={!isConsoleOpen}
        className={`fixed top-18 bottom-0 left-0 w-full max-w-[350px] rounded-tr-xl bg-slate-900 font-mono text-white transform ${
          isConsoleOpen ? "translate-x-0" : "-translate-x-full"
        } transition-transform duration-300 ease-in-out`}
      >
        <div className="flex h-full flex-col p-4">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold">Logs</h2>
            <button
              type="button"
              aria-label="Close logs"
              className="cursor-pointer"
              onClick={toggleConsole}
            >
              <SidebarClose />
            </button>
          </div>
          <div className="overflow-auto">
            <pre className="mt-4 text-xs">
              {isConsoleOpen &&
                messages
                  .map((message) => JSON.stringify(message, null, 2))
                  .join("\n\n")}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Logs;
