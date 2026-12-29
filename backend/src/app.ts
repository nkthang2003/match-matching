import express, { Request, Response, NextFunction } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env";

const app = express();

app.use(helmet());
app.use(
  cors({
    origin: env.CLIENT_ORIGIN === "*" ? "*" : env.CLIENT_ORIGIN.split(","),
    credentials: env.CLIENT_ORIGIN !== "*",
  }),
);
app.use(morgan("dev"));
app.use(express.json({ limit: "5mb" }));

app.get("/api/v1/health", (_req: Request, res: Response) => {
  res.status(200).json({
    status: "ok",
    service: "pitch-match-backend",
    timestamp: new Date().toISOString(),
  });
});

// 404 handler (tránh dùng '*' để tương thích cả Express 4 và 5)
app.use((_req: Request, res: Response) => {
  res.status(404).json({ message: "Endpoint not found" });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  res.status(500).json({ message: "Internal server error" });
});

export default app;
