const DELAYS_MS = [600, 1500, 3500];

function wait(ms: number) {
	return new Promise((resolve) => setTimeout(resolve, ms));
}

// The shared info transport already retried these after its cooldown.
export function isRateLimited(error: unknown) {
	return (error as { response?: { status?: number } } | null)?.response?.status === 429;
}

export async function withRetry<T>(job: () => Promise<T>, delays: readonly number[] = DELAYS_MS): Promise<T> {
	let lastError: unknown;
	for (let attempt = 0; attempt <= delays.length; attempt++) {
		try {
			return await job();
		} catch (error) {
			if (isRateLimited(error)) throw error;
			lastError = error;
			if (attempt < delays.length) await wait(delays[attempt]);
		}
	}
	throw lastError;
}
