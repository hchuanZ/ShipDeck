import {
  Controller, Delete, Get, Header, Param, ParseIntPipe, Put, Req, StreamableFile, UploadedFile, UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import type { AuthenticatedRequest } from "./auth-access.js";
import { AUTH_PATH } from "./auth.constants.js";
import { AVATAR_CONTENT_TYPE, AVATAR_FILE_FIELD, AVATAR_MAX_BYTES, AvatarService } from "./avatar.service.js";

@Controller(AUTH_PATH.avatars)
export class AvatarController {
  constructor(private readonly avatars: AvatarService) {}

  @Get(":id")
  @Header("Cache-Control", "private, no-store")
  @Header("X-Content-Type-Options", "nosniff")
  async read(@Param("id", ParseIntPipe) id: number, @Req() request: AuthenticatedRequest) {
    const data = await this.avatars.read(id, request.currentUser);
    return new StreamableFile(data, { type: AVATAR_CONTENT_TYPE });
  }

  @Put(AUTH_PATH.me)
  @UseInterceptors(FileInterceptor(AVATAR_FILE_FIELD, {
    limits: { files: 1, fields: 0, parts: 2, fileSize: AVATAR_MAX_BYTES + 1 },
  }))
  upload(@UploadedFile() file: { buffer: Buffer } | undefined, @Req() request: AuthenticatedRequest) {
    return this.avatars.upload(request.currentUser.id, file?.buffer);
  }

  @Delete(AUTH_PATH.me)
  remove(@Req() request: AuthenticatedRequest) {
    return this.avatars.remove(request.currentUser.id);
  }
}
