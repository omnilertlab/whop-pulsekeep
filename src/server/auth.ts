// Hand-rolled Whop `x-whop-user-token` verification with jose.
// verifyUserToken is ABSENT from the current TS @whop/sdk (docs-verified), so we
// verify ES256 against the Whop JWKS ourselves: issuer urn:whopcom:exp-proxy,
// audience = our app id (mandatory — without it any app's token would pass),
// sub = user id. Never trust a client-supplied user id.

import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from "jose";
import type { Env } from "./env";

export const WHOP_JWT_ISSUER = "urn:whopcom:exp-proxy";

export class AuthError extends Error {
  code: string;
  constructor(code: string, message?: string) {
    super(message ?? code);
    this.name = "AuthError";
    this.code = code;
  }
}

export interface VerifiedUser {
  userId: string;
  payload: JWTPayload;
}

/** Injectable key-set type (jose's own resolver type — local or remote JWKS). */
export type KeySet = JWTVerifyGetKey;

// Module-level cache of remote JWKS fetchers, one per JWKS URL. jose's
// createRemoteJWKSet already caches ~12h and refetches on kid miss
// (cooldown-guarded); we keep the fetcher itself stable across requests.
const remoteKeySets = new Map<string, KeySet>();

function getRemoteKeySet(jwksUrl: string): KeySet {
  let ks = remoteKeySets.get(jwksUrl);
  if (!ks) {
    ks = createRemoteJWKSet(new URL(jwksUrl), {
      cacheMaxAge: 12 * 60 * 60 * 1000, // 12h, per Whop SDK mirror behaviour
      cooldownDuration: 30_000, // 30s cooldown-guarded refetch on kid miss
    });
    remoteKeySets.set(jwksUrl, ks);
  }
  return ks;
}

/**
 * Pure, injectable verifier: verify a token against an explicit key set.
 * Tests pass a local JWKS built with jose createLocalJWKSet; production
 * passes the remote JWKS fetcher. Throws AuthError on any failure.
 */
export async function verifyWithKeySet(
  token: string,
  keySet: KeySet,
  appId: string,
): Promise<VerifiedUser> {
  if (!appId) throw new AuthError("app_not_configured", "WHOP_APP_ID is not configured");
  if (!token) throw new AuthError("unauthorized", "Missing user token");
  let payload: JWTPayload;
  try {
    ({ payload } = await jwtVerify(token, keySet, {
      issuer: WHOP_JWT_ISSUER,
      audience: appId,
    }));
  } catch (err) {
    const name = err instanceof Error ? err.name : "";
    if (name === "JWTExpired") throw new AuthError("token_expired", "User token has expired");
    throw new AuthError("unauthorized", "Invalid user token");
  }
  const sub = typeof payload.sub === "string" ? payload.sub : "";
  if (!sub) throw new AuthError("unauthorized", "Token has no subject");
  return { userId: sub, payload };
}

/**
 * Production verifier: JWKS fetched from env.WHOP_JWKS_URL.
 * `keySetOverride` exists only for tests / local dev injection.
 */
export async function verifyUserToken(
  token: string,
  env: Env,
  keySetOverride?: KeySet,
): Promise<VerifiedUser> {
  if (!env.WHOP_APP_ID) {
    throw new AuthError("app_not_configured", "WHOP_APP_ID is not configured");
  }
  const keySet = keySetOverride ?? getRemoteKeySet(env.WHOP_JWKS_URL);
  return verifyWithKeySet(token, keySet, env.WHOP_APP_ID);
}
