const DELAYS_MS = [600, 1500, 3500];

function wait(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withRetry<T>(job: () => Promise<T>, delays: readonly number[] = DELAYS_MS): Promise<T> {
	let lastError: unknown;
	for (let attempt = 0; attempt <= delays.length; attempt++) {
		try {
			return await job();
		} catch (error) {
			lastError = error;
			if (attempt < delays.length) await wait(delays[attempt]);
		}
	}
	throw lastError;
}

const PERSISTENT_BASE_MS = 3000;
const PERSISTENT_MAX_MS = 30_000;
const PERSISTENT_WINDOW_MS = 15 * 60_000;

export async function withPersistentRetry<T>(job: () => Promise<T>, windowMs = PERSISTENT_WINDOW_MS): Promise<T> {
	const deadline = Date.now() + windowMs;
	let delay = PERSISTENT_BASE_MS;
	for (;;) {
		try {
			return await withRetry(job);
		} catch (error) {
			if (Date.now() >= deadline) throw error;
			await wait(delay);
			delay = Math.min(delay * 2, PERSISTENT_MAX_MS);
		}
	}
}
