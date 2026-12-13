import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { apiRouter } from '../src/api';
import { applySecurityMiddleware, corsOptionsDelegate } from '../src/lib/securityMiddleware';

const app = express();

applySecurityMiddleware(app);
app.use(cors(corsOptionsDelegate));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Handle both direct /api/... requests and rewritten /... requests
app.use('/api', apiRouter);
app.use('/', apiRouter);

export default app;
