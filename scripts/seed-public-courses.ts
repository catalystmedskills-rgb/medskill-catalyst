import { config as loadEnv } from "dotenv";
loadEnv({ path: ".env.local", quiet: true });

import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

async function main() {
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL! }),
  });

  // Seed Foundation Program
  const foundationCourse = await db.course.upsert({
    where: { slug: "foundation-program" },
    create: {
      name: "MedTech Immersion Program",
      slug: "foundation-program",
      description: "Fundamental accelerator for life-science graduates entering global MedTech brands.",
      base_price_paise: 2500000, // ₹25,000 + GST
      gst_rate_pct: 18,
      duration_weeks: 6,
      mode: "ONLINE",
      is_active: true,
    },
    update: {
      base_price_paise: 2500000, // ₹25,000 + GST
      duration_weeks: 6,
      is_active: true,
    },
  });

  console.log(`Foundation Program Course ID: ${foundationCourse.id}`);

  await db.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
