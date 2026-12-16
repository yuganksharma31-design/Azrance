import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { resolve } from "node:path";

const tmpDir = resolve(process.cwd(), ".tmp-tests");
try {
  execSync(
    `npx tsc tests/commerce.test.ts --outDir "${tmpDir}" --module commonjs --moduleResolution node --target ES2020 --esModuleInterop --skipLibCheck`,
    { stdio: "inherit" }
  );
  execSync(`node --conditions=react-server --test "${resolve(tmpDir, "tests/commerce.test.js")}"`, {
    stdio: "inherit",
  });
} finally {
  rmSync(tmpDir, { recursive: true, force: true });
}
