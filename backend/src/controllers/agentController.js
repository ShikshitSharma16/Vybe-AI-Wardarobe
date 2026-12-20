import mongoose from 'mongoose';
import { createUserWindowRateLimiter } from '../services/llmStylingService.js';
import { orchestrateMultiAgentRequest } from '../services/multiAgentCoordinator.js';

export const AGENT_ORCHESTRATE_RATE_LIMIT = {
  maxRequests: 20,
  windowMs: 60_000,
};

const agentRateLimiter = createUserWindowRateLimiter(AGENT_ORCHESTRATE_RATE_LIMIT);

export const createAgentOrchestrateHandler =
  ({
    orchestrateFn = orchestrateMultiAgentRequest,
    rateLimiter = agentRateLimiter,
  } = {}) =>
  async (req, res, next) => {
    try {
      const authenticatedUserId =
        typeof req.userId === 'string' ? req.userId.trim() : '';
      if (!authenticatedUserId) {
        return res.status(401).json({
          success: false,
          code: 'AUTHENTICATION_REQUIRED',
          error: 'Authenticated user context is required.',
        });
      }

      const gate = rateLimiter.check(authenticatedUserId);
      if (!gate.allowed) {
        return res.status(429).json({
          success: false,
          code: 'AGENT_RATE_LIMITED',
          error: 'Too many multi-agent requests. Please wait a moment and try again.',
          retryAfterSeconds: Math.ceil(gate.retryAfterMs / 1000),
        });
      }

      const rawPrompt = req.body?.prompt;
      if (typeof rawPrompt !== 'string' || !rawPrompt.trim()) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_PROMPT',
          error: 'Prompt is required.',
        });
      }

      const conversationId = req.body?.conversationId
        ? String(req.body.conversationId).trim()
        : null;
      if (conversationId && !mongoose.Types.ObjectId.isValid(conversationId)) {
        return res.status(400).json({
          success: false,
          code: 'INVALID_CONVERSATION_ID',
          error: 'Invalid conversationId format.',
        });
      }

      const result = await orchestrateFn(authenticatedUserId, {
        prompt: rawPrompt.trim().slice(0, 1000),
        occasion:
          typeof req.body?.occasion === 'string' && req.body.occasion.trim()
            ? req.body.occasion.trim().slice(0, 60)
            : null,
        conversationId,
        lat:
          req.body?.lat !== undefined && req.body?.lat !== null
            ? Number(req.body.lat)
            : null,
        lon:
          req.body?.lon !== undefined && req.body?.lon !== null
            ? Number(req.body.lon)
            : null,
        location:
          typeof req.body?.location === 'string'
            ? req.body.location.trim().slice(0, 120)
            : null,
        departureHour:
          req.body?.departureHour !== undefined && req.body?.departureHour !== null
            ? Number(req.body.departureHour)
            : null,
        targetDay: req.body?.targetDay === 'tomorrow' ? 'tomorrow' : 'today',
        weatherContext: req.body?.weatherContext || null,
        preferredLanguage:
          typeof req.body?.preferredLanguage === 'string'
            ? req.body.preferredLanguage.trim().toLowerCase().slice(0, 16)
            : 'auto',
        previousLanguage:
          typeof req.body?.previousLanguage === 'string'
            ? req.body.previousLanguage.trim().toLowerCase().slice(0, 16)
            : 'en',
        includeShoppingSearch: Boolean(req.body?.includeShoppingSearch),
      });

      return res.json({
        success: true,
        ...result,
      });
    } catch (err) {
      if (err?.statusCode) {
        return res.status(err.statusCode).json({
          success: false,
          error: err.message,
        });
      }
      return next(err);
    }
  };

export const orchestrateAgents = createAgentOrchestrateHandler();
