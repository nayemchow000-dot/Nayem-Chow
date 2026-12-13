import 'dotenv/config';
import express from 'express';
import serverless from 'serverless-http';
import { apiRouter } from '../../src/api';
import cors from 'cors';
import { applySecurityMiddleware, corsOptionsDelegate } from '../../src/lib/securityMiddleware';

const app = express();

applySecurityMiddleware(app);
app.use(cors(corsOptionsDelegate));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));
app.use('/api', apiRouter);
app.use('/', apiRouter);

export const handler = serverless(app);
