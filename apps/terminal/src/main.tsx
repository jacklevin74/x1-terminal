import { RouterProvider } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { restoreLocale } from "./lib/i18n";
import { getRouter } from "./router";
import "./styles.css";
import { clearLegacySession } from "./lib/storage/clear-legacy-session";
import { trackInputModality } from "./lib/ui/input-modality";

clearLegacySession();
trackInputModality();
void restoreLocale().then(() => {
	const router = getRouter();
	createRoot(document.getElementById("root")!).render(
		<StrictMode>
			<RouterProvider router={router} />
		</StrictMode>,
	);
});
