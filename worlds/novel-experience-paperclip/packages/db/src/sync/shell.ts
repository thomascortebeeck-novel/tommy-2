import { execFileSync } from "node:child_process";

/** Run a command, streaming stdio to the console. Throws on non-zero exit. */
export function run(cmd: string, args: string[]): void {
  console.log(`$ ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { stdio: "inherit" });
}
