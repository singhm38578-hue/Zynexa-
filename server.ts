import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  formatGeminiError,
  runCreate,
  runExecuteProposal,
  runImproveAnalysis,
  runPlan,
  runThink,
} from './server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();

  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'ZYNEXA AI LIFE OS' });
  });

  app.post('/api/ai/think', async (req, res) => {
    try {
      const { message, history, userName } = req.body ?? {};
      if (typeof message !== 'string' || message.trim().length === 0 || message.length > 6000) {
        res.status(400).json({ error: 'Please enter a valid message between 1 and 6,000 characters.' });
        return;
      }
      const safeHistory = Array.isArray(history)
        ? history
            .filter(
              (item): item is { role: 'user' | 'assistant'; content: string } =>
                Boolean(item) &&
                (item.role === 'user' || item.role === 'assistant') &&
                typeof item.content === 'string' &&
                item.content.trim().length > 0
            )
            .slice(-14)
        : [];

      const result = await runThink({
        message: message.trim(),
        history: safeHistory,
        userName: typeof userName === 'string' ? userName.slice(0, 80) : undefined,
      });
      res.json(result);
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/plan', async (req, res) => {
    try {
      const { goal, category, timeframe, context } = req.body ?? {};
      const validCategories = ['Study', 'Work', 'Business', 'Personal'] as const;
      if (typeof goal !== 'string' || goal.trim().length < 3 || goal.length > 1000) {
        res.status(400).json({ error: 'Please describe your goal (3 to 1,000 characters).' });
        return;
      }
      if (!validCategories.includes(category)) {
        res.status(400).json({ error: 'Please select a valid category: Study, Work, Business, or Personal.' });
        return;
      }
      if (typeof timeframe !== 'string' || timeframe.trim().length === 0 || timeframe.length > 100) {
        res.status(400).json({ error: 'Please specify a target timeframe.' });
        return;
      }

      const result = await runPlan({
        goal: goal.trim(),
        category,
        timeframe: timeframe.trim(),
        context: typeof context === 'string' ? context.trim().slice(0, 1500) : undefined,
      });
      res.json(result);
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/create', async (req, res) => {
    try {
      const { prompt, contentType, tone, audience } = req.body ?? {};
      if (typeof prompt !== 'string' || prompt.trim().length < 3 || prompt.length > 3000) {
        res.status(400).json({ error: 'Please provide clear content instructions (3 to 3,000 characters).' });
        return;
      }
      const safeType =
        typeof contentType === 'string' && contentType.trim().length > 0
          ? contentType.trim().slice(0, 60)
          : 'Structured Document';
      const safeTone =
        typeof tone === 'string' && tone.trim().length > 0 ? tone.trim().slice(0, 60) : 'Clear & Executive';

      const result = await runCreate({
        prompt: prompt.trim(),
        contentType: safeType,
        tone: safeTone,
        audience: typeof audience === 'string' ? audience.trim().slice(0, 120) : undefined,
      });
      res.json(result);
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/execute', async (req, res) => {
    try {
      const { requestText } = req.body ?? {};
      if (typeof requestText !== 'string' || requestText.trim().length < 3 || requestText.length > 2000) {
        res.status(400).json({ error: 'Please describe the digital task to prepare (3 to 2,000 characters).' });
        return;
      }
      const result = await runExecuteProposal({ requestText: requestText.trim() });
      res.json(result);
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/ai/improve', async (req, res) => {
    try {
      const { metrics, recentActivitySummary, userNote } = req.body ?? {};
      if (!metrics || typeof metrics !== 'object') {
        res.status(400).json({ error: 'Approved activity metrics are required for analysis.' });
        return;
      }

      const safeMetrics = {
        conversationsCount: Number(metrics.conversationsCount) || 0,
        plansCount: Number(metrics.plansCount) || 0,
        totalPlanSteps: Number(metrics.totalPlanSteps) || 0,
        completedPlanSteps: Number(metrics.completedPlanSteps) || 0,
        creationsCount: Number(metrics.creationsCount) || 0,
        executedActionsCount: Number(metrics.executedActionsCount) || 0,
        pendingActionsCount: Number(metrics.pendingActionsCount) || 0,
        rejectedActionsCount: Number(metrics.rejectedActionsCount) || 0,
        checkinsCount: Number(metrics.checkinsCount) || 0,
      };

      const result = await runImproveAnalysis({
        metrics: safeMetrics,
        recentActivitySummary:
          typeof recentActivitySummary === 'string' ? recentActivitySummary.slice(0, 4000) : '',
        userNote: typeof userNote === 'string' ? userNote.trim().slice(0, 1000) : undefined,
      });
      res.json(result);
    } catch (error) {
      const formatted = formatGeminiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ZYNEXA server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ZYNEXA server:', err);
  process.exit(1);
});
