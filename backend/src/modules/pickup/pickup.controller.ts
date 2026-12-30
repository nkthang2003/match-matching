import type { Request, Response } from "express";
import { AppError } from "../../utils/app-error";
import type {
  ApplyPickupInput,
  CreatePickupPostInput,
  ListPickupPostsQuery,
  ReviewPickupApplicationInput,
  UpdatePickupPostInput,
} from "./pickup.schema";
import * as pickupService from "./pickup.service";

export async function createPickupPostController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const pickupPost = await pickupService.createPickupPost(
    req.user,
    req.body as CreatePickupPostInput,
  );
  res.status(201).json({ pickupPost });
}

export async function listPickupPostsController(_req: Request, res: Response) {
  const query = res.locals.validated.query as ListPickupPostsQuery;
  const result = await pickupService.listPickupPosts(query);
  res.status(200).json(result);
}

export async function listMyPickupApplicationsController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const items = await pickupService.listMyPickupApplications(req.user.id);
  res.status(200).json({ items });
}

export async function getPickupPostByIdController(
  _req: Request,
  res: Response,
) {
  const { id } = res.locals.validated.params as { id: string };
  const pickupPost = await pickupService.getPickupPostById(id);
  res.status(200).json({ pickupPost });
}

export async function updatePickupPostController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const pickupPost = await pickupService.updatePickupPost(
    id,
    req.user,
    req.body as UpdatePickupPostInput,
  );
  res.status(200).json({ pickupPost });
}

export async function applyToPickupPostController(req: Request, res: Response) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const result = await pickupService.applyToPickupPost(
    id,
    req.user.id,
    req.body as ApplyPickupInput,
  );
  res.status(201).json(result);
}

export async function listPickupApplicationsController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id } = res.locals.validated.params as { id: string };
  const items = await pickupService.listPickupApplications(id, req.user);
  res.status(200).json({ items });
}

export async function reviewPickupApplicationController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id, applicationId } = res.locals.validated.params as {
    id: string;
    applicationId: string;
  };
  const result = await pickupService.reviewPickupApplication(
    id,
    applicationId,
    req.user,
    req.body as ReviewPickupApplicationInput,
  );
  res.status(200).json(result);
}

export async function cancelMyPickupApplicationController(
  req: Request,
  res: Response,
) {
  if (!req.user) throw new AppError(401, "Vui lòng đăng nhập", "UNAUTHORIZED");
  const { id, applicationId } = res.locals.validated.params as {
    id: string;
    applicationId: string;
  };
  const result = await pickupService.cancelMyPickupApplication(
    id,
    applicationId,
    req.user.id,
  );
  res.status(200).json(result);
}
