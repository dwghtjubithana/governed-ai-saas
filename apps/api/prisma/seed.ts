import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const email = 'demo@example.com';
  const password = 'demo1234';
  const passwordHash = await bcrypt.hash(password, 12);

  const user = await prisma.user.upsert({
    where: { email },
    update: { name: 'Demo User', role: 'super_admin' },
    create: { email, name: 'Demo User', passwordHash, role: 'super_admin' },
  });

  const organization = await prisma.organization.upsert({
    where: { slug: 'demo-org' },
    update: { name: 'Demo Org' },
    create: { name: 'Demo Org', slug: 'demo-org' },
  });

  await prisma.organizationMember.upsert({
    where: {
      organizationId_userId: { organizationId: organization.id, userId: user.id },
    },
    update: {},
    create: {
      organizationId: organization.id,
      userId: user.id,
      role: 'owner',
    },
  });

  const project = await prisma.project.upsert({
    where: { id: 'demo-project' },
    update: { name: 'Demo Project', intent: 'Seeded project intent' },
    create: {
      id: 'demo-project',
      organizationId: organization.id,
      name: 'Demo Project',
      intent: 'Seeded project intent',
      createdById: user.id,
    },
  });

  await prisma.turn.create({
    data: {
      projectId: project.id,
      turnNumber: 1,
      phase: 0,
      objective: 'Seeded turn objective',
      agentName: 'single-agent',
      status: 'completed',
      createdById: user.id,
      manifest: {
        version: '0.1',
        summary: 'Seeded turn manifest',
        artifacts: [],
      },
      startedAt: new Date(),
      completedAt: new Date(),
      durationMs: 0,
    },
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
