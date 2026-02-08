import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import { ActorType, Plan, Prisma, Role, UserRole } from '@prisma/client';
import { randomBytes } from 'crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { LoginDto } from './dto/login.dto';
import { LogoutDto } from './dto/logout.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';

export type AuthUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
};

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly auditService: AuditService,
  ) {}

  async register(
    dto: RegisterDto,
  ): Promise<{ user: AuthUser; accessToken: string; refreshToken: string }> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (existing) {
      throw new ConflictException('Email already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, 12);

    // Use a transaction to create user and their personal organization together
    const { user, personalOrg } = await this.prisma.$transaction(async (tx) => {
      // Create the user
      const newUser = await tx.user.create({
        data: {
          email: dto.email,
          passwordHash,
          name: dto.name,
        },
        select: { id: true, email: true, name: true, role: true },
      });

      // Create a personal organization for the user
      // Use a slug based on user ID to ensure uniqueness
      const orgSlug = `personal-${newUser.id.slice(0, 8)}`;
      const orgName = dto.name ? `${dto.name}'s Workspace` : 'My Workspace';

      const org = await tx.organization.create({
        data: {
          name: orgName,
          slug: orgSlug,
          plan: Plan.free,
          members: {
            create: {
              userId: newUser.id,
              role: Role.owner,
            },
          },
        },
      });

      return { user: newUser, personalOrg: org };
    });

    const accessToken = await this.signToken(user.id, user.email);
    const refreshToken = await this.issueRefreshToken(user.id);

    // Log the registration event to the user's new personal org
    await this.auditService.logEvent({
      organizationId: personalOrg.id,
      action: 'auth:register',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'user',
      resourceId: user.id,
      metadata: { email: user.email, personalOrgId: personalOrg.id },
    });

    return { user, accessToken, refreshToken };
  }

  async login(
    dto: LoginDto,
  ): Promise<{ user: AuthUser; accessToken: string; refreshToken: string }> {
    const userRecord = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    if (!userRecord) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const isValid = await bcrypt.compare(dto.password, userRecord.passwordHash);
    if (!isValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const user = {
      id: userRecord.id,
      email: userRecord.email,
      name: userRecord.name,
      role: userRecord.role,
    };
    const accessToken = await this.signToken(user.id, user.email);
    const refreshToken = await this.issueRefreshToken(user.id);
    const systemOrgId = await this.getSystemOrganizationId();
    await this.auditService.logEvent({
      organizationId: systemOrgId,
      action: 'auth:login',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'user',
      resourceId: user.id,
      metadata: { email: user.email },
    });
    return { user, accessToken, refreshToken };
  }

  async me(token: string): Promise<AuthUser> {
    let payload: { sub: string; email: string };
    try {
      payload = await this.jwtService.verifyAsync<{
        sub: string;
        email: string;
      }>(token);
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, name: true, role: true },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    return user;
  }

  async authenticate(authHeader?: string): Promise<AuthUser> {
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing bearer token');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    return this.me(token);
  }

  async refresh(
    dto: RefreshDto,
  ): Promise<{ accessToken: string; refreshToken: string }> {
    const tokenRecord = await this.prisma.refreshToken.findUnique({
      where: { token: dto.refreshToken },
    });

    if (!tokenRecord || tokenRecord.revokedAt) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    if (tokenRecord.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh token expired');
    }

    await this.prisma.refreshToken.update({
      where: { id: tokenRecord.id },
      data: { revokedAt: new Date() },
    });

    const user = await this.prisma.user.findUnique({
      where: { id: tokenRecord.userId },
      select: { id: true, email: true },
    });

    if (!user) {
      throw new UnauthorizedException('User not found');
    }

    const accessToken = await this.signToken(user.id, user.email);
    const refreshToken = await this.issueRefreshToken(user.id);

    const systemOrgId = await this.getSystemOrganizationId();
    await this.auditService.logEvent({
      organizationId: systemOrgId,
      action: 'auth:refresh',
      actorId: user.id,
      actorType: ActorType.user,
      resourceType: 'user',
      resourceId: user.id,
    });

    return { accessToken, refreshToken };
  }

  async logout(dto: LogoutDto): Promise<{ revoked: boolean }> {
    const tokenRecord = await this.prisma.refreshToken.findUnique({
      where: { token: dto.refreshToken },
    });

    if (!tokenRecord || tokenRecord.revokedAt) {
      return { revoked: false };
    }

    await this.prisma.refreshToken.update({
      where: { id: tokenRecord.id },
      data: { revokedAt: new Date() },
    });

    const systemOrgId = await this.getSystemOrganizationId();
    await this.auditService.logEvent({
      organizationId: systemOrgId,
      action: 'auth:logout',
      actorId: tokenRecord.userId,
      actorType: ActorType.user,
      resourceType: 'user',
      resourceId: tokenRecord.userId,
    });

    return { revoked: true };
  }

  private async signToken(userId: string, email: string): Promise<string> {
    return this.jwtService.signAsync({ sub: userId, email });
  }

  private async issueRefreshToken(userId: string): Promise<string> {
    const token = randomBytes(48).toString('hex');
    const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 30);

    await this.prisma.refreshToken.create({
      data: {
        userId,
        token,
        expiresAt,
      },
    });

    return token;
  }

  private async getSystemOrganizationId(): Promise<string> {
    const slug = 'system';
    try {
      const systemOrg = await this.prisma.organization.upsert({
        where: { slug },
        update: {},
        create: {
          name: 'System',
          slug,
          plan: Plan.free,
        },
      });

      return systemOrg.id;
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        const existing = await this.prisma.organization.findUnique({
          where: { slug },
        });
        if (existing) {
          return existing.id;
        }
      }
      throw error;
    }
  }
}
