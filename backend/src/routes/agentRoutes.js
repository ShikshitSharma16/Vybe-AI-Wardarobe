import { Router } from 'express';
import { orchestrateAgents } from '../controllers/agentController.js';

const router = Router();

router.post('/orchestrate', orchestrateAgents);

export default router;
