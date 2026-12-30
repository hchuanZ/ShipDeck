import { BadRequestException, Injectable, NotFoundException, PayloadTooLargeException, UnauthorizedException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import { Repository } from "typeorm";
import type { Principal } from "./auth-access.js";
import { USER_ROLE, User } from "./user.entity.js";

export const AVATAR_FILE_FIELD = "avatar";
const AVATAR_MAX_MB = 5;
export const AVATAR_MAX_BYTES = AVATAR_MAX_MB * 1024 * 1024;
export const AVATAR_CONTENT_TYPE = "image/webp";
const AVATAR_EDGE = 256;
const AVATAR_MAX_PIXELS = 20_000_000;
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPEG_SIGNATURE = Buffer.from([0xff, 0xd8, 0xff]);
const AVATAR_FORMATS = new Set(["jpeg", "png", "webp"]);

function mayBeAvatar(input: Buffer): boolean {
  return input.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE) ||
    input.subarray(0, JPEG_SIGNATURE.length).equals(JPEG_SIGNATURE) ||
    (input.toString("ascii", 0, 4) === "RIFF" && input.toString("ascii", 8, 12) === "WEBP");
}

async function thumbnail(input: Buffer | undefined): Promise<Buffer> {
  if (!input?.length) throw new BadRequestException("请选择头像图片。");
  if (input.length > AVATAR_MAX_BYTES) throw new PayloadTooLargeException(`头像不能超过 ${AVATAR_MAX_MB} MB。`);
  if (!mayBeAvatar(input)) throw new BadRequestException("请选择 JPG、PNG 或 WebP 图片。");

  try {
    const photo = sharp(input, { limitInputPixels: AVATAR_MAX_PIXELS });
    const { format, pages } = await photo.metadata();
    if (!format || !AVATAR_FORMATS.has(format) || (pages ?? 1) > 1) {
      throw new BadRequestException("请选择静态 JPG、PNG 或 WebP 图片。");
    }
    return await photo.rotate().resize(AVATAR_EDGE, AVATAR_EDGE, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
  } catch (error) {
    if (error instanceof BadRequestException) throw error;
    throw new BadRequestException("图片无法读取或分辨率过高，请换一张图片。");
  }
}

@Injectable()
export class AvatarService {
  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  async read(id: number, viewer: Principal): Promise<Buffer> {
    const [avatar] = await this.users.manager.query<{ data: Buffer }[]>(`SELECT u.avatar_data AS data FROM users u
      WHERE u.id = $1 AND u.avatar_data IS NOT NULL AND ($2 OR u.id = $3 OR EXISTS (
        SELECT 1 FROM project_members viewer JOIN projects p ON p.id = viewer.project_id
        WHERE viewer.user_id = $3 AND p.deleted_at IS NULL AND (
          EXISTS (SELECT 1 FROM project_members member WHERE member.project_id = p.id AND member.user_id = u.id)
          OR EXISTS (SELECT 1 FROM releases r JOIN deployment_targets t ON t.id = r.target_id
            WHERE t.project_id = p.id AND t.deleted_at IS NULL AND r.actor_id = u.id)
        )
      ))`, [id, viewer.role === USER_ROLE.ADMIN, viewer.id]);
    if (!avatar) throw new NotFoundException("头像不存在。");
    return avatar.data;
  }

  async upload(userId: number, input: Buffer | undefined) {
    return this.save(userId, await thumbnail(input), randomUUID());
  }

  remove(userId: number) {
    return this.save(userId, null, null);
  }

  private async save(userId: number, avatarData: Buffer | null, avatarVersion: string | null) {
    const result = await this.users.update({ id: userId, active: true }, { avatarData, avatarVersion });
    if (!result.affected) throw new UnauthorizedException("当前账号已失效。");
    return { avatarVersion };
  }
}
