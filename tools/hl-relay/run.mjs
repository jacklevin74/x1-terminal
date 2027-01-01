// Start the exact same relay locally or on an SSH host without installing files.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";

const host = process.argv[2];
if (!host || host.startsWith("-")) throw Error("Usage: node run.mjs local|user@host [rounds]");
const token = randomBytes(32).toString("hex");
const env = { ...process.env, RELAY_TOKEN: token };
const source = `${readFileSync(new URL("./relay.mjs", import.meta.url), "utf8")}\nawait serve();`;
const port = "127.0.0.1:18782";
const remoteCommand = `read -r RELAY_TOKEN; export RELAY_TOKEN; exec node --input-type=module -e '${source.replaceAll("'", "'\\''")}'`;
const child =
	host === "local"
		? spawn(process.execPath, ["relay.mjs"], { env })
		: spawn("ssh", [
				"-T",
				"-o",
				"BatchMode=yes",
				"-o",
				"StrictHostKeyChecking=yes",
				"-o",
				"ExitOnForwardFailure=yes",
				"-L",
				`${port}:${port}`,
				host,
				remoteCommand,
			]);
child.stderr.pipe(process.stderr);
if (host !== "local") child.stdin.write(`${token}\n`);
try {
	const ready = await Promise.race([once(child.stdout, "data"), once(child, "exit").then(() => [])]);
	if (ready[0]?.toString().trim() !== "ready") throw Error("Relay did not start");
	const bench = spawn(process.execPath, ["benchmark.mjs", process.argv[3] ?? "60"], { env, stdio: "inherit" });
	const [code] = await once(bench, "exit");
	process.exitCode = code ?? 1;
} finally {
	child.stdin.end();
}
