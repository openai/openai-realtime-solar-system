import type {
  RealtimeClientEvent,
  RealtimeServerEvent,
} from "openai/resources/realtime/realtime";
import { createToolHandler, type SceneAction } from "@/lib/realtime-tools";

interface SessionHandlers {
  onOpen: () => void;
  onClose: (error?: string) => void;
  onMicrophone: (active: boolean) => void;
  onError: (message?: string) => void;
  onLog: (items: unknown[]) => void;
  onActions: (actions: SceneAction[]) => void;
}

const connectionError =
  "Could not connect to Realtime. Check your connection and server configuration.";
const microphoneError =
  "Could not access the microphone. Check your browser permissions and try again.";
const lostConnection = "Realtime connection lost. Please reconnect.";

// All callbacks and pending work belong to one connection, including permission prompts.
export function createSession(handlers: SessionHandlers) {
  const controller = new AbortController();
  const { signal } = controller;
  let peer: RTCPeerConnection | undefined;
  let channel: RTCDataChannel | undefined;
  let audio: HTMLAudioElement | undefined;
  let sender: RTCRtpSender | undefined;
  let microphone: MediaStream | undefined;
  let requesting = false;
  let connectTimer: ReturnType<typeof setTimeout> | undefined;
  let disconnectTimer: ReturnType<typeof setTimeout> | undefined;

  function send(event: RealtimeClientEvent) {
    if (channel?.readyState === "open") {
      channel.send(JSON.stringify({ event_id: crypto.randomUUID(), ...event }));
    }
  }
  const tools = createToolHandler(handlers.onActions, send);

  function releaseMicrophone() {
    for (const track of microphone?.getTracks() ?? []) track.stop();
    microphone = undefined;
  }

  function close(error?: string) {
    if (signal.aborted) return;
    controller.abort();
    clearTimeout(connectTimer);
    clearTimeout(disconnectTimer);
    tools.cancel();
    releaseMicrophone();
    channel?.close();
    peer?.close();
    if (audio) audio.srcObject = null;
    handlers.onClose(error);
  }

  function handleMessage({ data }: MessageEvent) {
    if (signal.aborted) return;
    let event: RealtimeServerEvent;
    try {
      event = JSON.parse(data);
    } catch {
      return;
    }
    switch (event?.type) {
      case "input_audio_buffer.speech_started":
      case "response.created":
        tools.cancel();
        handlers.onError();
        break;
      case "error":
        handlers.onLog([event]);
        handlers.onError("Realtime reported an error. Try again or reconnect.");
        break;
      case "response.done": {
        const { status, output } = event.response ?? {};
        if (status === "failed") {
          handlers.onError(
            "Realtime could not complete the response. Please try again.",
          );
        }
        if (status && Array.isArray(output) && output.length) {
          handlers.onLog(output);
          void tools
            .handleResponse({ status, output })
            .catch(() => close(connectionError));
        }
        break;
      }
    }
  }

  async function acquireMicrophone() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (signal.aborted) {
      for (const track of stream.getTracks()) track.stop();
      return;
    }
    // Capture starts as soon as the browser grants the stream, even when
    // the SDP exchange or the events channel is still pending.
    microphone = stream;
    handlers.onMicrophone(true);
    const [track] = stream.getAudioTracks();
    track.onended = () => {
      if (microphone !== stream) return;
      releaseMicrophone();
      handlers.onMicrophone(false);
      handlers.onError(microphoneError);
    };
    return { track, stream };
  }

  async function start() {
    try {
      const mic = await acquireMicrophone();
      if (!mic || signal.aborted) return;
      peer = new RTCPeerConnection();
      audio = new Audio();
      audio.autoplay = true;
      peer.ontrack = ({ streams, track }) => {
        if (audio && !signal.aborted)
          audio.srcObject = streams[0] ?? new MediaStream([track]);
      };
      peer.onconnectionstatechange = () => {
        if (signal.aborted) return;
        switch (peer?.connectionState) {
          case "failed":
          case "closed":
            close(lostConnection);
            break;
          case "disconnected":
            // Allow a brief network change, then release the microphone.
            disconnectTimer ??= setTimeout(() => close(lostConnection), 10_000);
            break;
          case "connected":
            clearTimeout(disconnectTimer);
            disconnectTimer = undefined;
            break;
        }
      };
      sender = peer.addTrack(mic.track, mic.stream);
      channel = peer.createDataChannel("oai-events");
      channel.onmessage = handleMessage;
      channel.onopen = () => {
        if (signal.aborted) return;
        clearTimeout(connectTimer);
        handlers.onOpen();
      };
      channel.onclose = () =>
        close("Realtime session ended. Please reconnect.");
      channel.onerror = () => close(connectionError);
      connectTimer = setTimeout(
        () => close("Connection timed out. Please try again."),
        30_000,
      );

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      if (signal.aborted) return;
      const response = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/sdp" },
        body: offer.sdp,
        signal,
      });
      if (!response.ok) {
        close(
          response.status === 429
            ? "Realtime rate limit reached. Please try again later."
            : connectionError,
        );
        return;
      }
      const sdp = await response.text();
      if (!signal.aborted)
        await peer.setRemoteDescription({ type: "answer", sdp });
    } catch {
      close(peer || microphone ? connectionError : microphoneError);
    }
  }

  async function toggleMicrophone() {
    if (signal.aborted) return;
    // Allow immediate mute during negotiation. Opening the channel must
    // never reacquire a microphone the user has already stopped.
    if (microphone) {
      releaseMicrophone();
      handlers.onMicrophone(false);
      return;
    }
    if (!sender || channel?.readyState !== "open" || requesting) return;
    requesting = true;
    try {
      const mic = await acquireMicrophone();
      if (!mic || signal.aborted) return;
      await sender.replaceTrack(mic.track);
    } catch {
      releaseMicrophone();
      if (!signal.aborted) {
        handlers.onMicrophone(false);
        handlers.onError(microphoneError);
      }
    } finally {
      requesting = false;
    }
  }

  return { start, close, toggleMicrophone, onNavigation: tools.onNavigation };
}
