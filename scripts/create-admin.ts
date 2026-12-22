import "dotenv/config";
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";
import { prisma } from "@/lib/prisma";
import { emailString, passwordString, requiredString } from "@/lib/validation";
import { hashPassword } from "@/modules/auth/auth.crypto";
import { UserRole } from "@/generated/prisma/client";

async function ask(prompt: string): Promise<string> {
  const readline = createInterface({ input: stdin, output: stdout });
  try {
    return await readline.question(prompt);
  } finally {
    readline.close();
  }
}

function askSecret(prompt: string): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("Jalankan script ini langsung dari terminal interaktif.");
  }

  return new Promise((resolve, reject) => {
    let value = "";
    let settled = false;

    const cleanup = () => {
      stdin.off("data", onData);
      stdin.off("close", onClose);
      if (!stdin.destroyed) stdin.setRawMode(false);
      stdin.pause();
      stdout.write("\n");
    };

    const onClose = () => {
      if (!settled) {
        settled = true;
        cleanup();
        reject(new Error("Input terminal terputus."));
      }
    };

    const onData = (chunk: Buffer | string) => {
      for (const character of chunk.toString()) {
        if (character === "\u0003" || character === "\u0004") {
          settled = true;
          cleanup();
          reject(new Error("Input dibatalkan."));
          return;
        }
        if (character === "\r" || character === "\n") {
          settled = true;
          cleanup();
          resolve(value);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          value = Array.from(value).slice(0, -1).join("");
        } else if (character >= " ") {
          value += character;
        }
      }
    };

    stdout.write(prompt);
    stdin.on("data", onData);
    stdin.setRawMode(true);
    stdin.resume();
    stdin.once("close", onClose);
  });
}

async function main() {
  if (!stdin.isTTY || !stdout.isTTY) {
    throw new Error("Jalankan script ini langsung dari terminal interaktif.");
  }

  const nama = requiredString({ nama: await ask("Nama admin: ") }, "nama");
  if (nama.length > 191) {
    throw new Error("Nama admin maksimal 191 karakter.");
  }

  const email = emailString({ email: await ask("Email admin: ") });
  const password = passwordString(
    { password: await askSecret("Password admin (input tersembunyi): ") },
  );
  const confirmation = passwordString(
    { password: await askSecret("Ulangi password: ") },
  );
  if (password !== confirmation) {
    throw new Error("Password dan konfirmasi tidak sama.");
  }

  try {
    const existingUser = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existingUser) {
      throw new Error(
        "Email sudah terdaftar. Script tidak mengubah atau mereset akun yang ada.",
      );
    }

    await prisma.user.create({
      data: {
        nama,
        email,
        role: UserRole.ADMIN,
        passwordHash: await hashPassword(password),
      },
    });

    console.log(`Akun admin berhasil dibuat untuk ${email}.`);
  } finally {
    await prisma.$disconnect();
  }
}

main()
  .catch((error: unknown) => {
    console.error(
      "Gagal membuat akun admin:",
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  });
