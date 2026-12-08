import express from 'express';
import mongoose from 'mongoose';
import dns from 'node:dns';

import { validateCloudinaryConfig } from './config/cloudinary.js';
import { resolveUserContext } from './middleware/userContext.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';

import garmentRoutes from './routes/garmentRoutes.js';
import outfitRoutes from './routes/outfitRoutes.js';
import historyRoutes from './routes/historyRoutes.js';
import profileRoutes from './routes/profileRoutes.js';
import assistantRoutes from './routes/assistantRoutes.js';
import uploadRoutes from './routes/uploadRoutes.js';
import aiRoutes from './routes/aiRoutes.js';
import shoppingRoutes from './routes/shoppingRoutes.js';
import weatherRoutes from './routes/weatherRoutes.js';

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
app.use(resolveUserContext);

// Health check
app.get('/api/health', (req, res) => {
  res.status(200).json({
    success: true,
    message: 'VYBE backend is running!',
    service: 'VYBE API',
    userId: req.userId,
  });
});

// Modular VYBE routes
app.use('/api/garments', garmentRoutes);
app.use('/api/outfits', outfitRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/profile', profileRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/upload', uploadRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/shopping', shoppingRoutes);
app.use('/api/weather', weatherRoutes);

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
