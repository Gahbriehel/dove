/**
 * One-off backfill that gives every church a default "Profile link" WhatsApp template.
 *
 *   bun scripts/seed-profile-link-template.ts           # dry run (default)
 *   bun scripts/seed-profile-link-template.ts --apply   # create the missing templates
 *
 * The seed only adds default templates to a church that has none, so churches that
 * existed before the PROFILE_LINK purpose have no template and the admin
 * "Send Profile Link (WhatsApp)" button stays disabled (NO_TEMPLATE).
 *
 * Safe to re-run: a church that already has any WhatsApp PROFILE_LINK template,
 * active or not, is skipped, so an edited or deactivated template is never replaced.
 */
import { MessageChannel, OutreachPurpose, PrismaClient } from '@prisma/client';
import { DEFAULT_MESSAGE_TEMPLATES } from '../prisma/default-message-templates';

const apply = process.argv.includes('--apply');
const prisma = new PrismaClient();

const template = DEFAULT_MESSAGE_TEMPLATES.find(
  (t) => t.purpose === OutreachPurpose.PROFILE_LINK,
);

async function main() {
  if (!template) {
    throw new Error('No PROFILE_LINK entry in DEFAULT_MESSAGE_TEMPLATES');
  }

  const churches = await prisma.church.findMany({
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });

  const toCreate: typeof churches = [];
  const skipped: typeof churches = [];

  for (const church of churches) {
    const existing = await prisma.messageTemplate.count({
      where: {
        churchId: church.id,
        channel: MessageChannel.WHATSAPP,
        purpose: OutreachPurpose.PROFILE_LINK,
      },
    });
    (existing > 0 ? skipped : toCreate).push(church);
  }

  console.log(`Churches: ${churches.length}`);
  console.log(`Already have a profile link template: ${skipped.length}`);
  console.log(`Missing one: ${toCreate.length}`);
  for (const c of toCreate) console.log(`  + ${c.name} (${c.id})`);

  if (!apply) {
    console.log('\nDry run. Re-run with --apply to create them.');
    return;
  }

  if (toCreate.length === 0) {
    console.log('\nNothing to do.');
    return;
  }

  const result = await prisma.messageTemplate.createMany({
    data: toCreate.map((c) => ({
      churchId: c.id,
      channel: MessageChannel.WHATSAPP,
      purpose: template.purpose,
      checkInReason: template.checkInReason,
      name: template.name,
      body: template.body,
    })),
  });
  console.log(`\nCreated ${result.count} template(s).`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
