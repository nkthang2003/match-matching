import path from "path";
import express, { Request, Response } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { env } from "./config/env";
import { errorHandler, notFoundHandler } from "./middlewares/error.middleware";
import { adminRouter } from "./modules/admin/admin.routes";
import { authRouter } from "./modules/auth/auth.routes";
import { bookingsRouter } from "./modules/bookings/bookings.routes";
import { calendarRouter } from "./modules/calendar/calendar.routes";
import { chatRouter } from "./modules/chat/chat.routes";
import { complexesRouter } from "./modules/complexes/complexes.routes";
import { matchesRouter } from "./modules/matches/matches.routes";
import { notificationsRouter } from "./modules/notifications/notifications.routes";
import { ownerRouter } from "./modules/owner/owner.routes";
import { pickupRouter } from "./modules/pickup/pickup.routes";
import { reviewsRouter } from "./modules/reviews/reviews.routes";
import { teamsRouter } from "./modules/teams/teams.routes";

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

app.use("/api/v1/admin", adminRouter);
app.use("/api/v1/auth", authRouter);
app.use("/api/v1/complexes", complexesRouter);
app.use("/api/v1/bookings", bookingsRouter);
app.use("/api/v1/calendar", calendarRouter);
app.use("/api/v1/owner", ownerRouter);
app.use("/api/v1/teams", teamsRouter);
app.use("/api/v1/matches", matchesRouter);
app.use("/api/v1/pickup", pickupRouter);
app.use("/api/v1/chat", chatRouter);
app.use("/api/v1/notifications", notificationsRouter);
app.use("/api/v1/reviews", reviewsRouter);

const adminWebDir = path.resolve(__dirname, "../../web");
app.use("/admin", express.static(adminWebDir));
app.get("/admin", (_req: Request, res: Response) => {
  res.sendFile(path.join(adminWebDir, "index.html"));
});

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
