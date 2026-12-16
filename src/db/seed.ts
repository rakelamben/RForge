import { config } from "dotenv";
import { eq } from "drizzle-orm";
import { DEMO_ACCOUNTS } from "../lib/demo-accounts";

config({ path: ".env.local" });
config();

async function seedDemoAccounts() {
  // Dynamic import setelah dotenv memuat .env.local agar bebas dari ESM import hoisting
  const [{ db, isDatabaseConfigured }, { user }, { auth }] = await Promise.all([
    import("./index"),
    import("./schema"),
    import("../lib/auth"),
  ]);

  if (!isDatabaseConfigured()) {
    console.error(
      "DATABASE_URL belum diatur di .env.local. Tempel Connection String Neon Anda terlebih dahulu."
    );
    process.exit(1);
  }

  console.log("Seeding akun demo RForge ke Neon PostgreSQL...");

  for (const account of DEMO_ACCOUNTS) {
    const existing = await db
      .select({ id: user.id, email: user.email })
      .from(user)
      .where(eq(user.email, account.email))
      .limit(1);

    if (existing.length > 0) {
      console.log(`  ✓ Sudah ada: ${account.email} (${account.name})`);
      continue;
    }

    await auth.api.signUpEmail({
      body: {
        name: account.name,
        email: account.email,
        password: account.password,
      },
    });
    console.log(`  + Dibuat:    ${account.email} (${account.name})`);
  }

  console.log("Selesai! Akun demo siap dipakai.");
}

seedDemoAccounts().catch((err) => {
  console.error("Gagal seed akun demo:", err);
  process.exit(1);
});
