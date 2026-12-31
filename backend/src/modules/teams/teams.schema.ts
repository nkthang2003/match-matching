import { SkillLevel } from "@prisma/client";
import { z } from "zod";

export const teamIdParamsSchema = z.object({
  id: z.uuid("ID đội bóng không hợp lệ"),
});

export const teamMemberParamsSchema = z.object({
  id: z.uuid("ID đội bóng không hợp lệ"),
  userId: z.uuid("ID thành viên không hợp lệ"),
});

export const teamInvitationParamsSchema = z.object({
  invitationId: z.uuid("ID lời mời không hợp lệ"),
});

export const teamAndInvitationParamsSchema = z.object({
  id: z.uuid("ID đội bóng không hợp lệ"),
  invitationId: z.uuid("ID lời mời không hợp lệ"),
});

export const respondTeamInvitationSchema = z.object({
  action: z.enum(["ACCEPT", "REJECT"]),
});

export const createTeamSchema = z.object({
  name: z.string().trim().min(2, "Tên đội tối thiểu 2 ký tự").max(80),
  logoUrl: z
    .string()
    .trim()
    .refine(
      (val) => val.startsWith("preset:") || /^https?:\/\/\S+$/i.test(val),
      "Logo đội không hợp lệ",
    )
    .nullable()
    .optional(),
  jerseyColor: z.string().trim().min(1).max(40).optional(),
  skillLevel: z.enum(SkillLevel).default(SkillLevel.INTERMEDIATE),
  area: z.string().trim().min(2).max(100).optional(),
});

export const updateTeamSchema = createTeamSchema.partial();

export const listTeamsQuerySchema = z.object({
  search: z.string().trim().min(1).optional(),
  area: z.string().trim().min(1).optional(),
  skillLevel: z.enum(SkillLevel).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export const addTeamMemberSchema = z
  .object({
    userId: z.uuid("ID người dùng không hợp lệ").optional(),
    email: z.email("Email không hợp lệ").optional(),
  })
  .refine((val) => Boolean(val.userId || val.email), {
    error: "Cần truyền userId hoặc email để thêm thành viên",
  });

export type CreateTeamInput = z.infer<typeof createTeamSchema>;
export type UpdateTeamInput = z.infer<typeof updateTeamSchema>;
export type ListTeamsQuery = z.infer<typeof listTeamsQuerySchema>;
export type AddTeamMemberInput = z.infer<typeof addTeamMemberSchema>;
