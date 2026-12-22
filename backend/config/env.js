import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load the backend .env exactly once, before any other module reads configuration.
dotenv.config({ path: path.join(__dirname, "..", ".env") });

const missing = [];

const readRequired = (name, value) => {
  const raw = value === undefined || value === null ? "" : String(value).trim();
  // Treat copied placeholders as missing so misconfigured environments fail fast.
  if (!raw || /^(your_|changeme|replace|long-random-string)/i.test(raw)) {
    missing.push(name);
  }
  return raw;
};

const mongoUri = readRequired("MONGO_URI (or legacy MongoURL)", process.env.MONGO_URI || process.env.MongoURL);
const jwtSecret = readRequired("JWT_SECRET", process.env.JWT_SECRET || process.env.AuthSecret);
const googleClientId = readRequired("GOOGLE_CLIENT_ID", process.env.GOOGLE_CLIENT_ID);
const aiInternalKey = readRequired("AI_INTERNAL_KEY", process.env.AI_INTERNAL_KEY);

const cloudinary = {
  cloudName: (process.env.CLOUDINARY_CLOUD_NAME || "").trim(),
  apiKey: (process.env.CLOUDINARY_API_KEY || "").trim(),
  apiSecret: (process.env.CLOUDINARY_API_SECRET || "").trim(),
};
const cloudinaryValueCount = Object.values(cloudinary).filter(Boolean).length;
if (cloudinaryValueCount > 0 && cloudinaryValueCount < 3) {
  missing.push("CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET (must be set together)");
}

if (missing.length > 0) {
  throw new Error(
    `Missing or placeholder backend environment variable(s): ${missing.join(", ")}. ` +
      "Copy backend/.env.example to backend/.env and set real values."
  );
}

const smtp = {
  host: (process.env.SMTP_HOST || "").trim(),
  port: Number(process.env.SMTP_PORT) || 587,
  user: (process.env.SMTP_USER || "").trim(),
  pass: process.env.SMTP_PASS || "",
  fromName: process.env.FROM_NAME || "FarmEasy",
  fromEmail: process.env.FROM_EMAIL || "noreply@farmeasy.com",
};

const config = Object.freeze({
  nodeEnv: process.env.NODE_ENV || "development",
  server: {
    port: Number(process.env.PORT) || 3333,
    clientUrl: process.env.CLIENT_URL || "http://localhost:5173",
  },
  mongoUri,
  jwt: {
    secret: jwtSecret,
    expiresIn: process.env.JWT_EXPIRE || "30d",
  },
  google: {
    clientId: googleClientId,
  },
  cloudinary: {
    enabled: cloudinaryValueCount === 3,
    ...cloudinary,
  },
  smtp: {
    enabled: Boolean(smtp.host && smtp.user && smtp.pass),
    ...smtp,
  },
  ai: {
    serviceUrl: process.env.AI_SERVICE_URL || "http://localhost:8000",
    internalKey: aiInternalKey,
  },
});

export default config;
