import { randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const deriveKey = promisify(scrypt);

function randomString(alphabet: string, length: number): string {
  return Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join("");
}

export function roomCode(): string {
  return randomString("23456789ABCDEFGHJKLMNPQRSTUVWXYZ", 6);
}

export function roomPassword(): string {
  return randomString("23456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjklmnpqrstuvwxyz", 10);
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const key = await deriveKey(password, salt, 32) as Buffer;
  return salt + ":" + key.toString("hex");
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  const [salt, key] = hash.split(":");
  const actual = await deriveKey(password, salt, 32) as Buffer;
  return timingSafeEqual(actual, Buffer.from(key, "hex"));
}
