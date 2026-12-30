import { BadRequestException, ConflictException, Injectable, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { QueryFailedError, Repository } from "typeorm";
import { pagination } from "../pagination.js";
import type { Principal } from "./auth-access.js";
import {
  hashPassword,
  isValidPassword,
  normalizeUsername,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  verifyPassword,
} from "./credentials.js";
import { USER_ROLE, User, type UserRole } from "./user.entity.js";

function accountIdentity(input: unknown): { username: string; role: UserRole } {
  if (!input || typeof input !== "object" || !("username" in input) || !("role" in input)) {
    throw new BadRequestException("请填写账号和角色。");
  }
  const username = normalizeUsername(input.username);
  if (!username) throw new BadRequestException("账号须为 3–64 位字母、数字、点、下划线或连字符，并以字母或数字开头。");
  const role = input.role;
  if (role !== USER_ROLE.ADMIN && role !== USER_ROLE.DEVELOPER) throw new BadRequestException("请选择管理员或开发者。");
  return { username, role };
}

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
    return { id: user.id, username: user.username, role: user.role, avatarVersion: user.avatarVersion };
  }

  async findActiveUser(id: number): Promise<Principal | null> {
    return this.users.findOne({
      select: { id: true, username: true, role: true, avatarVersion: true },
      where: { id, active: true },
    });
  }

  async listUsers(input: unknown) {
    const { page, pageSize, offset: skip } = pagination(input);
    const [items, total] = await this.users.findAndCount({
      select: { id: true, username: true, role: true, active: true, createdAt: true, avatarVersion: true },
      order: { id: "ASC" },
      skip,
      take: pageSize,
    });
    const counts = new Map<number, number>();
    if (items.length) {
      const rows = await this.users.query<{ userId: number; count: number }[]>(`
        SELECT m.user_id AS "userId", count(*)::int AS count
        FROM project_members m JOIN projects p ON p.id = m.project_id AND p.deleted_at IS NULL
        WHERE m.user_id = ANY($1::int[]) GROUP BY m.user_id
      `, [items.map(({ id }) => id)]);
      for (const row of rows) counts.set(row.userId, row.count);
    }
    return { items: items.map((user) => ({ ...user, projectCount: counts.get(user.id) ?? 0 })), total, page, pageSize };
  }

  async accountProjectAccess(id: number) {
    if (!(await this.users.existsBy({ id }))) throw new NotFoundException("账号不存在。");
    return this.users.query<{ id: number; name: string; slug: string }[]>(`
      SELECT p.id, p.name, p.slug
      FROM project_members m JOIN projects p ON p.id = m.project_id AND p.deleted_at IS NULL
      WHERE m.user_id = $1 ORDER BY p.name, p.id
    `, [id]);
  }

  accountOptions() {
    return this.users.find({
      select: { id: true, username: true },
      where: { active: true },
      order: { username: "ASC", id: "ASC" },
    });
  }

  async disableUser(id: number, actorId: number) {
    if (id === actorId) throw new ConflictException("当前登录的管理员不能停用自己的账号。");
    return this.manageUser(id, actorId, async (users) => {
      await users.update(id, { active: false });
      return { ok: true };
    });
  }

  async updateUser(id: number, actorId: number, input: unknown): Promise<Principal> {
    const identity = accountIdentity(input);
    if (id === actorId && identity.role !== USER_ROLE.ADMIN) {
      throw new ConflictException("当前登录的管理员不能修改自己的角色。");
    }
    try {
      return await this.manageUser(id, actorId, async (users, user) => {
        await users.update(id, identity);
        return { id, ...identity, avatarVersion: user.avatarVersion };
      });
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === "23505") {
        throw new ConflictException("这个账号已存在。");
      }
      throw error;
    }
  }

  private manageUser<T>(id: number, actorId: number, update: (users: Repository<User>, user: User) => Promise<T>): Promise<T> {
    return this.users.manager.transaction(async (db) => {
      const users = db.getRepository(User);
      const locked = await users.createQueryBuilder("user")
        .where("user.id IN (:...ids)", { ids: [id, actorId] }).orderBy("user.id", "ASC").setLock("pessimistic_write").getMany();
      if (!locked.some((user) => user.id === actorId && user.active && user.role === USER_ROLE.ADMIN)) {
        throw new UnauthorizedException("当前账号已失效。");
      }
      const user = locked.find((account) => account.id === id);
      if (!user) throw new NotFoundException("账号不存在。");
      return update(users, user);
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
    const { username, role } = accountIdentity(input);
    if (!isValidPassword(input.password)) {
      throw new BadRequestException(`初始密码须为 ${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} 个字符。`);
    }
    const passwordHash = await hashPassword(input.password);
    try {
      const user = await this.users.save(this.users.create({ username, passwordHash, role }));
      return { id: user.id, username: user.username, role: user.role, avatarVersion: null };
    } catch (error) {
      if (error instanceof QueryFailedError && (error.driverError as { code?: string }).code === "23505") {
        throw new ConflictException("这个账号已存在。");
      }
      throw error;
    }
  }
}
