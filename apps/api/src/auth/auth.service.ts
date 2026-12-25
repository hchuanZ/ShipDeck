import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { QueryFailedError, Repository } from "typeorm";
import type { Principal } from "./auth-access.js";
import { hashPassword, isValidPassword, normalizeUsername, PASSWORD_MAX_LENGTH, verifyPassword } from "./credentials.js";
import { USER_ROLE, User } from "./user.entity.js";

@Injectable()
export class AuthService {
  private readonly dummyHash = hashPassword("ShipDeck authentication timing placeholder");

  constructor(@InjectRepository(User) private readonly users: Repository<User>) {}

  async login(input: unknown): Promise<Principal> {
    if (!input || typeof input !== "object" || !("username" in input) || !("password" in input)) {
      throw new UnauthorizedException("账号或密码错误。");
    }
    const username = normalizeUsername(input.username);
    const password = input.password;
    if (!username || typeof password !== "string" || !password || password.length > PASSWORD_MAX_LENGTH) {
      throw new UnauthorizedException("账号或密码错误。");
    }
    const user = await this.users
      .createQueryBuilder("user")
      .addSelect("user.passwordHash")
      .where("user.username = :username AND user.active = true", { username })
      .getOne();
    const valid = await verifyPassword(user?.passwordHash ?? (await this.dummyHash), password);
    if (!user || !valid) throw new UnauthorizedException("账号或密码错误。");
    return { id: user.id, username: user.username, role: user.role };
  }

  async findActiveUser(id: number): Promise<Principal | null> {
    return this.users.findOne({
      select: { id: true, username: true, role: true },
      where: { id, active: true },
    });
  }

  async listUsers() {
    return this.users.find({
      select: { id: true, username: true, role: true, active: true, createdAt: true },
      order: { id: "ASC" },
    });
  }

  async createUser(input: unknown): Promise<Principal> {
    if (
      !input ||
      typeof input !== "object" ||
      !("username" in input) ||
      !("password" in input) ||
      !("role" in input)
    ) {
      throw new BadRequestException("请填写账号、初始密码和角色。");
    }
    const username = normalizeUsername(input.username);
    if (!username) throw new BadRequestException("账号须为 3–64 位字母、数字、点、下划线或连字符，并以字母或数字开头。");
    if (!isValidPassword(input.password)) throw new BadRequestException("初始密码须为 12–128 个字符。");
    const role = input.role;
    if (role !== USER_ROLE.ADMIN && role !== USER_ROLE.DEVELOPER) {
      throw new BadRequestException("请选择管理员或开发者。");
    }
    const passwordHash = await hashPassword(input.password);
    try {
      const user = await this.users.save(this.users.create({ username, passwordHash, role }));
      return { id: user.id, username: user.username, role: user.role };
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === "23505") {
        throw new ConflictException("这个账号已存在。");
      }
      throw error;
    }
  }
}
