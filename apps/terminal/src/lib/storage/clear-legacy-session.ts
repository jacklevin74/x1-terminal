const LEGACY_SESSION_KEYS = ["x1-terminal:derived-key:v1", "x1-terminal:session-owner:v1"];

export function clearLegacySession() {
	if (typeof window === "undefined") return;
	for (const key of LEGACY_SESSION_KEYS) {
		try {
			window.sessionStorage.removeItem(key);
		} catch {}
	}
}
