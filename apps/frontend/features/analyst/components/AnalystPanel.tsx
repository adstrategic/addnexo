"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  useAgent,
  useSession,
  useSessionMessages,
} from "@livekit/components-react";
import { TokenSource } from "livekit-client";

import { AgentAudioVisualizerBar } from "@/components/agents-ui/agent-audio-visualizer-bar";
import { AgentChatTranscript } from "@/components/agents-ui/agent-chat-transcript";
import { AgentControlBar } from "@/components/agents-ui/agent-control-bar";
import { AgentSessionProvider } from "@/components/agents-ui/agent-session-provider";
import { StartAudioButton } from "@/components/agents-ui/start-audio-button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { dedupeSessionMessages } from "@/features/analyst/lib/dedupe-messages";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

function AnalystSessionInner({ onEnd }: { onEnd: () => void }) {
  const session = useSession(
    useMemo(
      () =>
        TokenSource.endpoint(`${API_BASE}/api/v1/analyst/token`, {
          credentials: "include",
        }),
      [],
    ),
  );
  const agent = useAgent(session);
  const { messages } = useSessionMessages(session);
  const dedupedMessages = useMemo(
    () => dedupeSessionMessages(messages),
    [messages],
  );
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Drive session lifecycle off mount (dialog open). useSession returns a
  // fresh object on every connectionState change, so depend on a ref — not
  // `session` — to avoid tear-down + restart on every transition.
  // Pattern from LiveKit agent-popup-01 block.
  const sessionRef = useRef(session);
  sessionRef.current = session;

  useEffect(() => {
    let cancelled = false;
    setError(null);
    void sessionRef.current
      .start({
        tracks: {
          microphone: { enabled: true },
        },
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(
          cause instanceof Error
            ? cause.message
            : "Failed to start analyst session",
        );
      });
    return () => {
      cancelled = true;
      void sessionRef.current.end();
    };
  }, []);

  const handleDisconnect = useCallback(() => {
    void sessionRef.current.end().finally(onEnd);
  }, [onEnd]);

  const microphoneTrack =
    "microphoneTrack" in agent ? agent.microphoneTrack : undefined;

  return (
    <AgentSessionProvider session={session}>
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        <StartAudioButton
          label="Enable audio"
          className="mx-auto w-full max-w-xs rounded-full"
        />

        {error ? (
          <p className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        ) : null}

        <div className="flex shrink-0 items-center justify-center py-2">
          <AgentAudioVisualizerBar
            size="md"
            state={agent.state}
            audioTrack={microphoneTrack}
            className="text-[#1ECAD3]"
          />
        </div>

        <div className="min-h-0 flex-1 overflow-hidden rounded-md border bg-white/70">
          <AgentChatTranscript
            agentState={agent.state}
            messages={dedupedMessages}
            className="h-full **:data-[slot=message-scroller-content]:p-3"
          />
        </div>

        <AgentControlBar
          variant="livekit"
          isConnected={session.isConnected}
          isChatOpen={isChatOpen}
          onIsChatOpenChange={setIsChatOpen}
          onDisconnect={handleDisconnect}
          controls={{
            microphone: true,
            chat: true,
            leave: true,
            camera: false,
            screenShare: false,
          }}
        />
      </div>
    </AgentSessionProvider>
  );
}

export function AnalystPanel({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [sessionKey, setSessionKey] = useState(0);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        onOpenChange(next);
        if (!next) {
          setSessionKey((k) => k + 1);
        }
      }}
    >
      <DialogContent
        className="flex h-[min(85vh,720px)] w-full max-w-[calc(100%-2rem)] flex-col gap-3 overflow-hidden sm:max-w-xl"
        showCloseButton
      >
        <DialogHeader className="shrink-0">
          <DialogTitle>Business analyst</DialogTitle>
          <DialogDescription>
            Ask about receivables, inventory, sales, and suppliers. Voice or
            text. Read-only.
          </DialogDescription>
        </DialogHeader>
        {open ? (
          <AnalystSessionInner
            key={sessionKey}
            onEnd={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
