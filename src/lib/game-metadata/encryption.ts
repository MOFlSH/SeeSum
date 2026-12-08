/**
 * 本地密钥加密工具（PRD 6.14.4）
 *
 * 使用 AES-256-GCM 对称加密，密钥来源优先级：
 *   1. process.env.SEESUM_SECRET_KEY
 *   2. 本地文件 data/seesum-secret.key（首次访问自动生成）
 *
 * 密文格式：base64(iv || ciphertext || authTag)
 * 日志中永远不输出明文 key 或密文。
 */

import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const KEY_FILE = path.resolve(process.cwd(), "data", "seesum-secret.key");
const ALGO = "aes-256-gcm";
const IV_LEN = 12; // GCM 推荐 12 字节 IV
const SALT = "seesum-local-v1"; // 固定盐值，本地单机场景可接受

let cachedKey: Buffer | null = null;

function getMasterKey(): Buffer {
  if (cachedKey) return cachedKey;

  // 1. 环境变量优先
  const envKey = process.env.SEESUM_SECRET_KEY?.trim();
  if (envKey) {
    cachedKey = scryptSync(envKey, SALT, 32);
    return cachedKey;
  }

  // 2. 本地 key 文件
  const dir = path.dirname(KEY_FILE);
  if (!existsSync(dir)) {
    try {
      mkdirSync(dir, { recursive: true });
    } catch {
      // 目录创建失败时回落到内存随机 key（重启后失效，但避免崩溃）
      cachedKey = randomBytes(32);
      return cachedKey;
    }
  }

  if (existsSync(KEY_FILE)) {
    try {
      const raw = readFileSync(KEY_FILE, "utf8").trim();
      if (raw) {
        cachedKey = Buffer.from(raw, "base64");
        if (cachedKey.length === 32) return cachedKey;
      }
    } catch {
      // 读取失败，继续生成新 key
    }
  }

  // 3. 生成新 key 并写入文件
  const newKey = randomBytes(32);
  try {
    writeFileSync(KEY_FILE, newKey.toString("base64"), { mode: 0o600 });
  } catch {
    // 写入失败时仍使用内存 key（重启后失效）
  }
  cachedKey = newKey;
  return cachedKey;
}

/**
 * 加密明文，返回 base64 字符串
 */
export function encryptValue(plain: string): string {
  if (!plain) return "";
  const key = getMasterKey();
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv(ALGO, key, iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, enc, tag]).toString("base64");
}

/**
 * 解密 base64 密文，返回明文
 * 解密失败返回空字符串（避免抛错导致流程中断）
 */
export function decryptValue(payload: string): string {
  if (!payload) return "";
  try {
    const key = getMasterKey();
    const buf = Buffer.from(payload, "base64");
    if (buf.length < IV_LEN + 16) return ""; // iv + authTag 至少 28 字节
    const iv = buf.subarray(0, IV_LEN);
    const tag = buf.subarray(buf.length - 16);
    const enc = buf.subarray(IV_LEN, buf.length - 16);
    const decipher = createDecipheriv(ALGO, key, iv);
    decipher.setAuthTag(tag);
    const dec = Buffer.concat([decipher.update(enc), decipher.final()]);
    return dec.toString("utf8");
  } catch {
    return "";
  }
}

/**
 * 生成掩码预览，例如 "abcd...wxyz"
 * 短值（<=8 字符）只显示首尾各 1 字符，长值显示首尾各 4 字符
 */
export function maskValue(value: string): string {
  if (!value) return "";
  const len = value.length;
  if (len <= 4) return "••••";
  if (len <= 8) return `${value[0]}••••${value[len - 1]}`;
  const head = value.slice(0, 4);
  const tail = value.slice(-4);
  return `${head}••••${tail}`;
}
