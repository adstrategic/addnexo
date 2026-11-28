import { randomUUID } from "node:crypto";

import { RoomAgentDispatch, RoomConfiguration } from "@livekit/protocol";
import type { Request, Response } from "express";
import { AccessToken } from "livekit-server-sdk";

import { getContext } from "../../middleware/context.middleware.js";
import { ANALYST_AGENT_NAME } from "./analyst.context.js";

const TOKEN_TTL = "15m";

/**
 * POST /api/v1/analyst/token
 *
 * LiveKit-standard token endpoint. Mints a short-lived room join token and
 * explicitly dispatches the erp-analyst agent with trusted org/period metadata
 * from the authenticated session (never from the client body).
 *
 * Response shape matches TokenSource.endpoint:
 *   { server_url, participant_token }
 */
export const createAnalystTokenHandler = async (req: Request, res: Response) => {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const serverUrl = process.env.LIVEKIT_URL;

  if (!apiKey || !apiSecret || !serverUrl) {
    res.status(500).json({
      error: "LiveKit is not configured (LIVEKIT_URL / API_KEY / API_SECRET)",
    });
    return;
  }

  const ctx = getContext(req);
  const body = (req.body ?? {}) as {
    participant_identity?: string;
    participant_name?: string;
    room_name?: string;
  };

  const roomName =
    typeof body.room_name === "string" && body.room_name.trim() !== ""
      ? body.room_name.trim()
      : `analyst-${ctx.organizationId.slice(0, 8)}-${randomUUID()}`;

  const participantIdentity =
    typeof body.participant_identity === "string" &&
    body.participant_identity.trim() !== ""
      ? body.participant_identity.trim()
      : `user-${ctx.userId}`;

  const participantName =
    typeof body.participant_name === "string" &&
    body.participant_name.trim() !== ""
      ? body.participant_name.trim()
      : ctx.userEmail;

  const jobMetadata = JSON.stringify({
    organizationId: ctx.organizationId,
    userId: ctx.userId,
    userEmail: ctx.userEmail,
    mes: ctx.mes,
    ano: ctx.ano,
  });

  const at = new AccessToken(apiKey, apiSecret, {
    identity: participantIdentity,
    name: participantName,
    ttl: TOKEN_TTL,
  });

  at.addGrant({
    roomJoin: true,
    room: roomName,
    canPublish: true,
    canSubscribe: true,
    canPublishData: true,
  });

  // Always force our agent + trusted metadata. Ignore any client-supplied
  // agent_metadata so the model cannot spoof org/period.
  at.roomConfig = new RoomConfiguration({
    agents: [
      new RoomAgentDispatch({
        agentName: ANALYST_AGENT_NAME,
        metadata: jobMetadata,
      }),
    ],
  });

  const participantToken = await at.toJwt();

  res.status(201).json({
    server_url: serverUrl,
    participant_token: participantToken,
  });
};
