export function canNotify(): boolean {
	return typeof Notification !== "undefined" && Notification.permission === "granted";
}

export async function requestNotificationPermission(): Promise<boolean> {
	if (typeof Notification === "undefined") return false;
	if (Notification.permission !== "default") return Notification.permission === "granted";
	return (await Notification.requestPermission()) === "granted";
}

export function showNotification(title: string, body: string, tag: string) {
	if (!canNotify()) return;
	try {
		const notification = new Notification(title, { body, tag, icon: "/icon-192.png" });
		notification.onclick = () => {
			window.focus();
			notification.close();
		};
	} catch {
		return;
	}
}
