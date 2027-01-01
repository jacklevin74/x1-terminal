import type { Side } from "@/lib/trade/types";

const TONES: Record<Side, readonly [number, number]> = { buy: [660, 880], sell: [660, 495] };
const NOTE_SECONDS = 0.09;
const PEAK_GAIN = 0.08;
const MIN_GAP_MS = 400;

let context: AudioContext | null = null;
let lastPlayedAt = 0;

export async function playFillSound(side: Side) {
	if (typeof AudioContext === "undefined") return;
	const now = Date.now();
	if (now - lastPlayedAt < MIN_GAP_MS) return;
	lastPlayedAt = now;
	context ??= new AudioContext();
	const audio = context;
	if (audio.state === "suspended") await audio.resume();
	TONES[side].forEach((frequency, index) => {
		const start = audio.currentTime + index * NOTE_SECONDS;
		const oscillator = audio.createOscillator();
		const gain = audio.createGain();
		oscillator.frequency.value = frequency;
		gain.gain.setValueAtTime(PEAK_GAIN, start);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + NOTE_SECONDS * 2);
		oscillator.connect(gain).connect(audio.destination);
		oscillator.start(start);
		oscillator.stop(start + NOTE_SECONDS * 2);
	});
}
