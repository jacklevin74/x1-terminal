import { useEffect, useState } from "react";
import { formatClockDuration } from "@/lib/format";

const HOUR_MS = 3_600_000;

function getRemaining() {
	return HOUR_MS - (Date.now() % HOUR_MS);
}

export function FundingCountdown() {
	const [remaining, setRemaining] = useState(getRemaining);

	useEffect(() => {
		const id = setInterval(() => setRemaining(getRemaining()), 1000);
		return () => clearInterval(id);
	}, []);

	return (
		<span className="tabular-nums text-fg" suppressHydrationWarning>
			{formatClockDuration(remaining)}
		</span>
	);
}
