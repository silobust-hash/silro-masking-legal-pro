/**
 * redaction-map AES-256-GCM 암호화/복호화.
 *
 * 파일 포맷(텍스트):
 *   SILRO-ENC-v1:<base64(salt)>:<base64(iv)>:<base64(tag)>:<base64(ciphertext)>
 *
 * 키 유도: scrypt(passphrase, salt, N=2^15, r=8, p=1, dkLen=32)
 * 알고리즘: AES-256-GCM (authenticated)
 *
 * Node.js 표준 crypto 모듈만 사용 — 외부 의존성 없음.
 */

import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'crypto';

const HEADER = 'SILRO-ENC-v1';
const SALT_LEN = 16;
const IV_LEN = 12; // GCM 권장
const TAG_LEN = 16;
const KEY_LEN = 32; // AES-256
const SCRYPT_N = 1 << 14; // 16384 — Node.js 기본 maxmem(32MB) 내 안정 동작
const SCRYPT_R = 8;
const SCRYPT_P = 1;
const SCRYPT_MAXMEM = 64 * 1024 * 1024; // 64MB

function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return scryptSync(passphrase, salt, KEY_LEN, {
    N: SCRYPT_N,
    r: SCRYPT_R,
    p: SCRYPT_P,
    maxmem: SCRYPT_MAXMEM
  });
}

export function encryptRedactionMap(
  redactionMap: Record<string, string>,
  passphrase: string
): string {
  if (!passphrase || passphrase.length < 4) {
    throw new Error('패스프레이즈는 최소 4자 이상이어야 합니다.');
  }
  const salt = randomBytes(SALT_LEN);
  const iv = randomBytes(IV_LEN);
  const key = deriveKey(passphrase, salt);

  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const plaintext = Buffer.from(JSON.stringify(redactionMap), 'utf-8');
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();

  return [
    HEADER,
    salt.toString('base64'),
    iv.toString('base64'),
    tag.toString('base64'),
    ciphertext.toString('base64')
  ].join(':');
}

export function decryptRedactionMap(
  encoded: string,
  passphrase: string
): Record<string, string> {
  if (!encoded.startsWith(HEADER + ':')) {
    throw new Error('실로마스킹 암호화 파일 형식이 아닙니다.');
  }
  const parts = encoded.split(':');
  if (parts.length !== 5) {
    throw new Error('암호화 파일이 손상되었습니다.');
  }
  const [, saltB64, ivB64, tagB64, ctB64] = parts;
  const salt = Buffer.from(saltB64, 'base64');
  const iv = Buffer.from(ivB64, 'base64');
  const tag = Buffer.from(tagB64, 'base64');
  const ciphertext = Buffer.from(ctB64, 'base64');

  if (salt.length !== SALT_LEN || iv.length !== IV_LEN || tag.length !== TAG_LEN) {
    throw new Error('암호화 메타데이터가 손상되었습니다.');
  }

  const key = deriveKey(passphrase, salt);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);

  let plaintext: Buffer;
  try {
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch (e) {
    throw new Error('패스프레이즈가 올바르지 않거나 파일이 위변조되었습니다.');
  }

  try {
    return JSON.parse(plaintext.toString('utf-8'));
  } catch {
    throw new Error('복호화된 데이터를 JSON으로 파싱할 수 없습니다.');
  }
}
