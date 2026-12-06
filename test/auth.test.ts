// Auth tests (SPEC §9): JWT valid / invalid / expired.
// Generates real ES256 P-256 keys in-test with jose generateKeyPair and
// verifies against a local JWKS via createLocalJWKSet — no network.

import { describe, expect, it } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { AuthError, verifyWithKeySet } from "../src/server/auth";

const APP_ID = "app_test123";
const ISSUER = "urn:whopcom:exp-proxy";

async function makeKeySet() {
  const { publicKey, privateKey } = await generateKeyPair("ES256");
  const jwk = await exportJWK(publicKey);
  const keySet = createLocalJWKSet({
    keys: [{ ...jwk, kid: "test-key-1", alg: "ES256", use: "sig" }],
  });
  return { publicKey, privateKey, keySet };
}

type SignKey = Parameters<InstanceType<typeof SignJWT>["sign"]>[0];

async function signToken(
  privateKey: SignKey,
  opts: { audience?: string; issuer?: string; subject?: string; expiresInSeconds?: number; kid?: string } = {},
): Promise<string> {
  const jwt = new SignJWT({ role: "member" })
    .setProtectedHeader({ alg: "ES256", kid: opts.kid ?? "test-key-1" })
    .setIssuer(opts.issuer ?? ISSUER)
    .setAudience(opts.audience ?? APP_ID)
    .setSubject(opts.subject ?? "user_123")
    .setIssuedAt();
  if (opts.expiresInSeconds !== undefined) {
    jwt.setExpirationTime(Math.floor(Date.now() / 1000) + opts.expiresInSeconds);
  } else {
    jwt.setExpirationTime("1h");
  }
  return jwt.sign(privateKey);
}

describe("verifyWithKeySet", () => {
  it("accepts a valid ES256 token and returns the sub as userId", async () => {
    const { privateKey, keySet } = await makeKeySet();
    const token = await signToken(privateKey);
    const result = await verifyWithKeySet(token, keySet, APP_ID);
    expect(result.userId).toBe("user_123");
  });

  it("rejects a token issued for a different app (wrong audience)", async () => {
    const { privateKey, keySet } = await makeKeySet();
    const token = await signToken(privateKey, { audience: "app_other_app" });
    await expect(verifyWithKeySet(token, keySet, APP_ID)).rejects.toBeInstanceOf(AuthError);
  });

  it("rejects a token with the wrong issuer", async () => {
    const { privateKey, keySet } = await makeKeySet();
    const token = await signToken(privateKey, { issuer: "urn:whopcom:other" });
    await expect(verifyWithKeySet(token, keySet, APP_ID)).rejects.toBeInstanceOf(AuthError);
  });

  it("rejects an expired token with code token_expired", async () => {
    const { privateKey, keySet } = await makeKeySet();
    const token = await signToken(privateKey, { expiresInSeconds: -60 });
    const err = await verifyWithKeySet(token, keySet, APP_ID).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).code).toBe("token_expired");
  });

  it("rejects a tampered token", async () => {
    const { privateKey, keySet } = await makeKeySet();
    const token = await signToken(privateKey);
    const parts = token.split(".");
    const tampered = `${parts[0]}.${parts[1]}.AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`;
    await expect(verifyWithKeySet(tampered, keySet, APP_ID)).rejects.toBeInstanceOf(AuthError);
  });

  it("rejects a token signed by an unknown key", async () => {
    const { keySet } = await makeKeySet();
    const { privateKey: otherKey } = await generateKeyPair("ES256");
    const token = await signToken(otherKey);
    await expect(verifyWithKeySet(token, keySet, APP_ID)).rejects.toBeInstanceOf(AuthError);
  });

  it("rejects garbage input and empty tokens", async () => {
    const { keySet } = await makeKeySet();
    await expect(verifyWithKeySet("not-a-jwt", keySet, APP_ID)).rejects.toBeInstanceOf(AuthError);
    await expect(verifyWithKeySet("", keySet, APP_ID)).rejects.toBeInstanceOf(AuthError);
  });

  it("throws app_not_configured when WHOP_APP_ID is missing", async () => {
    const { privateKey, keySet } = await makeKeySet();
    const token = await signToken(privateKey);
    const err = await verifyWithKeySet(token, keySet, "").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(AuthError);
    expect((err as AuthError).code).toBe("app_not_configured");
  });
});
