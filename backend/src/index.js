import express from 'express';
import mongoose from 'mongoose';
import dns from 'node:dns';

import { validateCloudinaryConfig } from './config/cloudinary.js';
import { requireAuth } from './middleware/userContext.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

import authRoutes from './routes/authRoutes.js';

import garmentRoutes from './routes/garmentRoutes.js';
import outfitRoutes from './routes/outfitRoutes.js';
import historyRoutes from './routes/historyRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import assistantRoutes from './routes/assistantRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import shoppingRoutes from './routes/shoppingRoutes.js';
import tryOnRoutes from './routes/tryOnRoutes.js';
import weatherRoutes from './routes/weatherRoutes.js';
import companionRoutes from './routes/companionRoutes.js';
import purchaseRoutes from './routes/purchaseRoutes.js';
import agentRoutes from './routes/agentRoutes.js';

// Use Google's DNS for MongoDB Atlas SRV lookups
dns.setServers(['8.8.8.8']);

const app = express();
const PORT = process.env.PORT || 3000;

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('MongoDB Atlas connected successfully!');
  } catch (error) {
    console.error('MongoDB connection failed:', error.message);
    process.exit(1);
  }
};

// CORS headers for Expo Web and cross-origin local testing
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header(
    'Access-Control-Allow-Methods',
    'GET, POST, PUT, PATCH, DELETE, OPTIONS'
  );
  res.header(
    'Access-Control-Allow-Headers',
    'Content-Type, Authorization, x-user-id'
  );
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  return next();
});

app.use(express.json({ limit: '2mb' }));

// Health check & public auth endpoints
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'VYBE backend is running!',
    service: 'VYBE API',
  });
});

app.use('/api/auth', authRoutes);

// All wardrobe, styling, shopping, try-on, and companion routes require verified JWT auth
app.use('/api/garments', requireAuth, garmentRoutes);
app.use('/api/outfits', requireAuth, outfitRoutes);
app.use('/api/history', requireAuth, historyRoutes);
app.use('/api/profile', requireAuth, profileRoutes);
app.use('/api/assistant', requireAuth, assistantRoutes);
app.use('/api/upload', requireAuth, uploadRoutes);
app.use('/api/ai', requireAuth, aiRoutes);
app.use('/api/shopping', requireAuth, shoppingRoutes);
app.use('/api/tryon', requireAuth, tryOnRoutes);
app.use('/api/weather', requireAuth, weatherRoutes);
app.use('/api/companion', requireAuth, companionRoutes);
app.use('/api/purchases', purchaseRoutes);
app.use('/api/agents', requireAuth, agentRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

const startServer = async () => {
  const missingCloudinaryVariables = validateCloudinaryConfig();

  if (missingCloudinaryVariables.length > 0) {
    console.error(
      'Backend cannot start: required Cloudinary configuration is missing.'
    );
    process.exit(1);
  }

  await connectDB();

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`VYBE backend running on port ${PORT}`);
  });
};

startServer();
