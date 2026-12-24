"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import Controls from "@/components/controls";
import Logs from "@/components/logs";
import Scene from "@/components/scene";
import { INSTRUCTIONS, TOOLS } from "@/lib/config";
import { REALTIME_CALLS_URL } from "@/lib/constants";
import { createToolHandler, type SceneAction } from "@/lib/realtime-tools";

type RealtimeClientSecret = {
  value: string;
  expires_at: number;
  session?: {
    id?: string;
  };
};

function stopTracks(stream: MediaStream | null) {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

export default function App() {
  const [logs, setLogs] = useState<unknown[]>([]);
  const [actions, setActions] = useState<SceneAction[]>([]);
  const [isSessionStarted, setIsSessionStarted] = useState(false);
  const [isSessionActive, setIsSessionActive] = useState(false);
  const [isListening, setIsListening] = useState(false);

  const [dataChannel, setDataChannel] = useState<RTCDataChannel | null>(null);
  const peerConnection = useRef<RTCPeerConnection | null>(null);
  const audioElement = useRef<HTMLAudioElement | null>(null);
  const audioStream = useRef<MediaStream | null>(null);
  const audioSender = useRef<RTCRtpSender | null>(null);

  // Start a new realtime session
  async function startSession() {
    let pc: RTCPeerConnection | null = null;
    let stream: MediaStream | null = null;

    try {
      if (!isSessionStarted) {
        setIsSessionStarted(true);

        const sessionResponse = await fetch("/api/session");
        if (!sessionResponse.ok) {
          throw new Error(await sessionResponse.text());
        }

        const session: RealtimeClientSecret = await sessionResponse.json();
        const sessionToken = session.value;
        const sessionId = session.session?.id;

        if (!sessionToken) {
          throw new Error(
            "Realtime client secret is missing from /api/session",
          );
        }

        if (sessionId) {
          console.log("Session id:", sessionId);
        }

        // Create a peer connection
        pc = new RTCPeerConnection();
        const activePeerConnection = pc;

        // Set up to play remote audio from the model
        if (!audioElement.current) {
          audioElement.current = document.createElement("audio");
        }
        audioElement.current.autoplay = true;
        activePeerConnection.ontrack = (e) => {
          if (audioElement.current) {
            audioElement.current.srcObject = e.streams[0];
          }
        };

        stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        audioStream.current = stream;
        audioSender.current = activePeerConnection.addTrack(
          stream.getAudioTracks()[0],
          stream,
        );

        // Set up data channel for sending and receiving events
        const dc = activePeerConnection.createDataChannel("oai-events");
        setDataChannel(dc);

        // Start the session using the Session Description Protocol (SDP)
        const offer = await activePeerConnection.createOffer();
        await activePeerConnection.setLocalDescription(offer);

        const sdpResponse = await fetch(REALTIME_CALLS_URL, {
          method: "POST",
          body: offer.sdp,
          headers: {
            Authorization: `Bearer ${sessionToken}`,
            "Content-Type": "application/sdp",
          },
        });

        if (!sdpResponse.ok) {
          throw new Error(await sdpResponse.text());
        }

        const answer: RTCSessionDescriptionInit = {
          type: "answer",
          sdp: await sdpResponse.text(),
        };
        await activePeerConnection.setRemoteDescription(answer);

        peerConnection.current = activePeerConnection;
      }
    } catch (error) {
      console.error("Error starting session:", error);
      stopTracks(stream);
      pc?.close();
      audioSender.current = null;
      audioStream.current = null;
      setDataChannel(null);
      setIsSessionStarted(false);
      setIsSessionActive(false);
      setIsListening(false);
    }
  }

  // Stop current session, clean up peer connection and data channel
  function stopSession() {
    if (dataChannel) {
      dataChannel.close();
    }
    if (peerConnection.current) {
      peerConnection.current.close();
    }

    setIsSessionStarted(false);
    setIsSessionActive(false);
    setDataChannel(null);
    setActions([]);
    peerConnection.current = null;
    audioSender.current = null;
    stopRecording();
    if (audioElement.current) {
      audioElement.current.srcObject = null;
    }
  }

  async function startRecording() {
    const sender = audioSender.current;
    if (!sender || audioStream.current) return;
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      // Permission may arrive after disconnect, reconnect, or another unmute.
      if (audioSender.current !== sender || audioStream.current) {
        stopTracks(stream);
        return;
      }
      audioStream.current = stream;
      await sender.replaceTrack(stream.getAudioTracks()[0]);
      if (audioStream.current === stream) setIsListening(true);
    } catch (error) {
      stopTracks(stream);
      if (audioStream.current === stream) audioStream.current = null;
      console.error("Error accessing microphone:", error);
    }
  }

  function stopRecording() {
    // Keep the negotiated sender so we can replace its ended track on unmute.
    stopTracks(audioStream.current);
    audioStream.current = null;
    setIsListening(false);
  }

  // Send a message to the model
  const sendClientEvent = useCallback(
    (message: { type: string; [key: string]: unknown }) => {
      if (dataChannel?.readyState === "open") {
        dataChannel.send(
          JSON.stringify({ event_id: crypto.randomUUID(), ...message }),
        );
      } else {
        console.error(
          "Failed to send message - no data channel available",
          message,
        );
      }
    },
    [dataChannel],
  );

  const onChannelClose = useEffectEvent(stopSession);

  // Attach event listeners to the data channel when a new one is created
  useEffect(() => {
    if (dataChannel) {
      const tools = createToolHandler(setActions, sendClientEvent);
      const handleMessage = (e: MessageEvent) => {
        let event: {
          type: string;
          response?: { status: string; output: unknown[] };
        };
        try {
          event = JSON.parse(e.data);
        } catch {
          return;
        }
        if (!event) return;

        if (
          event.type === "input_audio_buffer.speech_started" ||
          event.type === "response.created"
        ) {
          tools.cancel();
          return;
        }

        if (event.type === "error") {
          console.error("Realtime error:", event);
          setLogs((prev) => [event, ...prev]);
          return;
        }

        if (event.type === "response.done" && event.response) {
          const outputs = event.response.output;
          if (Array.isArray(outputs) && outputs.length > 0) {
            setLogs((prev) => [...outputs, ...prev]);
            void tools.handleResponse(event.response);
          }
        }
      };

      const handleOpen = () => {
        setIsSessionActive(true);
        setIsListening(true);
        setLogs([]);

        const sessionUpdate = {
          type: "session.update",
          session: {
            type: "realtime",
            tools: TOOLS,
            instructions: INSTRUCTIONS,
          },
        };

        sendClientEvent(sessionUpdate);
        console.log("Session update sent:", sessionUpdate);
      };

      // Append new server events to the list
      dataChannel.addEventListener("message", handleMessage);

      // Set session active when the data channel is opened
      dataChannel.addEventListener("open", handleOpen);
      const handleClose = () => {
        tools.cancel();
        onChannelClose();
      };
      dataChannel.addEventListener("close", handleClose);

      return () => {
        tools.cancel();
        dataChannel.removeEventListener("close", handleClose);
        dataChannel.removeEventListener("message", handleMessage);
        dataChannel.removeEventListener("open", handleOpen);
      };
    }
  }, [dataChannel, sendClientEvent]);

  const handleConnectClick = async () => {
    if (isSessionActive) {
      console.log("Stopping session.");
      stopSession();
    } else {
      console.log("Starting session.");
      startSession();
    }
  };

  const handleMicToggleClick = async () => {
    if (!isSessionActive) return;

    if (isListening) {
      console.log("Stopping microphone.");
      stopRecording();
    } else {
      console.log("Starting microphone.");
      startRecording();
    }
  };

  return (
    <div className="relative size-full">
      <Scene actions={actions} />
      <Controls
        handleConnectClick={handleConnectClick}
        handleMicToggleClick={handleMicToggleClick}
        isConnected={isSessionActive}
        isListening={isListening}
      />
      <Logs messages={logs} />
    </div>
  );
}
