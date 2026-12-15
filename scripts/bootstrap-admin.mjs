import fs from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";
import { stdin as input, stdout as output } from "node:process";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIndex = line.indexOf("=");
    if (eqIndex === -1) continue;
    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!process.env[key]) {
      process.env[key] = value;
    }
  }
}

async function main() {
  loadEnvFile(path.resolve(process.cwd(), ".env.local"));
  loadEnvFile(path.resolve(process.cwd(), ".env"));

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    console.error(
      "Error: NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib diisi di .env.local sebelum menjalankan bootstrap Admin."
    );
    process.exit(1);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  // Pastikan belum ada admin aktif
  const { data: existingAdmins, error: checkError } = await supabase
    .from("profiles")
    .select("id, email")
    .eq("role", "admin")
    .limit(1);

  if (checkError) {
    console.error(
      "Gagal memeriksa tabel profiles. Pastikan migrasi 0001_phase1_profiles_and_roles.sql sudah dijalankan."
    );
    console.error(checkError.message);
    process.exit(1);
  }

  if (existingAdmins && existingAdmins.length > 0) {
    console.log(
      `Admin pertama sudah terdaftar (${existingAdmins[0].email}). Bootstrap dibatalkan agar tidak menimpa data.`
    );
    process.exit(0);
  }

  const rl = readline.createInterface({ input, output });
  try {
    console.log("=== Bootstrap Admin Pertama ===");
    const fullName = (await rl.question("Nama lengkap Admin: ")).trim();
    const email = (await rl.question("Email Admin: ")).trim().toLowerCase();
    const password = (
      await rl.question("Kata sandi sementara (min. 8 karakter): ")
    ).trim();

    if (fullName.length < 2) {
      throw new Error("Nama lengkap minimal 2 karakter.");
    }
    if (!email.includes("@")) {
      throw new Error("Format email tidak valid.");
    }
    if (password.length < 8) {
      throw new Error("Kata sandi minimal 8 karakter.");
    }

    const { data: createdAuth, error: authError } =
      await supabase.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
      });

    if (authError || !createdAuth.user) {
      throw new Error(
        authError?.message ?? "Gagal membuat akun di Supabase Auth."
      );
    }

    const { error: insertError } = await supabase.from("profiles").insert({
      id: createdAuth.user.id,
      full_name: fullName,
      email,
      role: "admin",
      is_active: true,
    });

    if (insertError) {
      await supabase.auth.admin.deleteUser(createdAuth.user.id);
      throw new Error(`Gagal menyimpan profil Admin: ${insertError.message}`);
    }

    console.log(
      `Berhasil! Akun Admin pertama (${email}) siap digunakan untuk login.`
    );
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error("Bootstrap gagal:", err.message);
  process.exit(1);
});
