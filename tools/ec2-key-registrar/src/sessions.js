import { createHash, randomBytes } from "node:crypto";

export const SESSION_MS = 15 * 60_000;
const TOKEN = /^[a-f0-9]{64}$/;
const digest = (token) => createHash("sha256").update(token).digest("hex");

/**
 * Read-only sessions, opened by an owner signature. A session only unlocks the private status fields of its owner; it
 * never authorizes a change. Kept in memory, hashed: a restart closes every session and the owner signs again.
 */
export function createSessions({ now = Date.now, ttlMs = SESSION_MS, maxSessions = 5000 } = {}) {
	const sessions = new Map();
	return {
		/** Returns null when full, instead of growing without bound or closing another owner's session. */
		open(owner) {
			for (const [key, s] of sessions) if (s.expiresAt <= now()) sessions.delete(key);
			if (sessions.size >= maxSessions) return null;
			const token = randomBytes(32).toString("hex"),
				expiresAt = now() + ttlMs;
			sessions.set(digest(token), { owner, expiresAt });
			return { token, expiresAt };
		},
		allows(owner, token) {
			if (typeof token !== "string" || !TOKEN.test(token)) return false;
			const session = sessions.get(digest(token));
			return !!session && session.owner === owner && session.expiresAt > now();
		},
	};
}
