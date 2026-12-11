const encoder = new TextEncoder();

export async function hashPin(pin: string, salt = crypto.randomUUID()) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: encoder.encode(salt), iterations: 120000, hash: "SHA-256" }, key, 256);
  return `${salt}:${Array.from(new Uint8Array(bits)).map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

export async function verifyPin(pin: string, stored: string) {
  const [salt, expected] = stored.split(":");
  if (!salt || !expected) return false;
  return (await hashPin(pin, salt)).split(":")[1] === expected;
}
