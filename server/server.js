import dotenv from 'dotenv';
if (process.env.NODE_ENV !== 'production') {
  dotenv.config();
}
import express from "express";
import cors from "cors";
import fs from "fs";
import apiRoutes from "./routes/api.js";



const app = express();
app.set('trust proxy', 1); // Trust Render's proxy for accurate IP-based rate limiting
const PORT = process.env.PORT || 5000;

import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const allowedOrigins = [
  'http://localhost:5173',
  'https://deptcast-fd.onrender.com',
  ...(process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : [])
];

app.use(cors({
  origin: function (origin, callback) {
    // Highly secure origin validation
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Cross-Origin Request Blocked by Security Policy'));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  credentials: true
}));
app.use(express.json());

// Serve generated videos statically
app.use('/outputs', express.static(path.join(__dirname, 'public/outputs')));

app.use("/api", apiRoutes);

// Express 5-compatible API 404: never fall through to the React SPA.
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'API route not found', path: req.originalUrl });
});

const clientDist = path.resolve(__dirname, '../client/dist');
const clientIndex = path.join(clientDist, 'index.html');
if (!fs.existsSync(clientDist) || !fs.existsSync(clientIndex)) {
  throw new Error(`React production build not found at ${clientIndex}. Run the client build before starting the server.`);
}

app.use(express.static(clientDist));

// SPA fallback for browser navigation only. This regex excludes backend routes.
app.get(/^\/(?!api(?:\/|$)|outputs(?:\/|$)).*/, (req, res) => {
  res.sendFile(clientIndex);
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server is running on port ${PORT}`);
}).on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`ERROR: Port ${PORT} is already in use.`);
    console.error("Please close any other terminals running this backend.");
  } else {
    console.error("Server error:", err);
  }
  process.exit(1);
});
