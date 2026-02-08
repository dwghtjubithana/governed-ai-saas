import { PrismaClient } from '@prisma/client';
import fs from 'fs';
import path from 'path';
import { ProfileSchemaValidatorService } from '../../src/modules/lanes/profile-schema-validator.service';

const prisma = new PrismaClient();
const validator = new ProfileSchemaValidatorService();

type BookmakerProfileConfig = {
  profiles: Array<{
    name: string;
    description?: string;
    isDefault?: boolean;
    profile: Record<string, unknown>;
  }>;
};

function loadConfig(configPath: string): BookmakerProfileConfig {
  const raw = fs.readFileSync(configPath, 'utf8');
  return JSON.parse(raw) as BookmakerProfileConfig;
}

async function resolveOrganizationId(): Promise<string> {
  const orgId = process.env.ORG_ID;
  if (orgId) return orgId;

  const orgSlug = process.env.ORG_SLUG;
  if (!orgSlug) {
    throw new Error('Set ORG_ID or ORG_SLUG to seed bookmaker profiles.');
  }

  const org = await prisma.organization.findFirst({ where: { slug: orgSlug } });
  if (!org) {
    throw new Error(`Organization slug not found: ${orgSlug}`);
  }

  return org.id;
}

async function resolveAdminUserId(): Promise<string | null> {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (adminEmail) {
    const user = await prisma.user.findFirst({ where: { email: adminEmail } });
    return user?.id ?? null;
  }

  const superAdmin = await prisma.user.findFirst({
    where: { role: 'super_admin' },
    orderBy: { createdAt: 'asc' },
  });

  return superAdmin?.id ?? null;
}

function buildSnapshot(profile: {
  name: string;
  description: string | null;
  isDefault: boolean;
  isActive: boolean;
  profile: unknown;
}) {
  return {
    name: profile.name,
    description: profile.description,
    isDefault: profile.isDefault,
    isActive: profile.isActive,
    profile: profile.profile,
  } as const;
}

async function main() {
  const configPath = process.env.BOOKMAKER_PROFILE_CONFIG
    ? path.resolve(process.env.BOOKMAKER_PROFILE_CONFIG)
    : path.resolve(__dirname, 'bookmaker-profiles.json');

  const config = loadConfig(configPath);
  const organizationId = await resolveOrganizationId();
  const createdById = await resolveAdminUserId();
  const updateExisting = process.env.UPDATE_EXISTING === 'true';

  if (!config.profiles?.length) {
    throw new Error('No profiles found in bookmaker-profiles.json');
  }

  for (const entry of config.profiles) {
    validator.validateSportsProfilePayload(entry.profile);
  }

  const defaultProfiles = config.profiles.filter((p) => p.isDefault);
  if (defaultProfiles.length > 1) {
    throw new Error('Only one profile can be set as default per organization.');
  }

  if (defaultProfiles.length === 1) {
    await prisma.sportsBookmakerProfile.updateMany({
      where: { organizationId, isDefault: true },
      data: { isDefault: false },
    });
  }

  const results: Array<{ name: string; action: string; id: string }> = [];

  for (const entry of config.profiles) {
    const existing = await prisma.sportsBookmakerProfile.findFirst({
      where: { organizationId, name: entry.name },
    });

    if (existing && !updateExisting) {
      results.push({ name: entry.name, action: 'skipped', id: existing.id });
      continue;
    }

    if (!existing) {
      const created = await prisma.sportsBookmakerProfile.create({
        data: {
          organizationId,
          name: entry.name,
          description: entry.description,
          isDefault: entry.isDefault ?? false,
          isActive: true,
          profile: entry.profile,
          createdById,
          currentVersion: 1,
        },
      });

      await prisma.sportsBookmakerProfileVersion.create({
        data: {
          profileId: created.id,
          version: created.currentVersion,
          snapshot: buildSnapshot({
            name: created.name,
            description: created.description,
            isDefault: created.isDefault,
            isActive: created.isActive,
            profile: created.profile,
          }),
          action: 'created',
          note: 'Seeded bookmaker profile',
          createdById,
        },
      });

      results.push({ name: entry.name, action: 'created', id: created.id });
      continue;
    }

    const updated = await prisma.sportsBookmakerProfile.update({
      where: { id: existing.id },
      data: {
        description: entry.description,
        isDefault: entry.isDefault ?? false,
        profile: entry.profile,
        currentVersion: existing.currentVersion + 1,
      },
    });

    await prisma.sportsBookmakerProfileVersion.create({
      data: {
        profileId: updated.id,
        version: updated.currentVersion,
        snapshot: buildSnapshot({
          name: updated.name,
          description: updated.description,
          isDefault: updated.isDefault,
          isActive: updated.isActive,
          profile: updated.profile,
        }),
        action: 'seed-update',
        note: 'Seeded bookmaker profile update',
        createdById,
      },
    });

    results.push({ name: entry.name, action: 'updated', id: updated.id });
  }

  const lines = results
    .map((r) => `- ${r.action.toUpperCase()}: ${r.name} (${r.id})`)
    .join('\n');
  console.log(`Bookmaker profile seed complete for org ${organizationId}:\n${lines}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
