/// <reference types="node" />
// Same scan without the browser, for scripts and agents. Prints JSON:
//   node toys/gap-scanner/cli.ts focus us > scan.json
import { CATEGORIES } from "./categories.ts";
import { runScan } from "./scan.ts";

const [id, country = "us"] = process.argv.slice(2);
const category = CATEGORIES.find((c) => c.id === id);

if (!category || !/^[a-z]{2}$/.test(country)) {
  console.error("Usage: node toys/gap-scanner/cli.ts <category> [country]");
  console.error(`Categories: ${CATEGORIES.map((c) => c.id).join(", ")}`);
  process.exitCode = 1;
} else {
  const scan = await runScan(category, country, {
    onProgress: (p) => p.term && console.error(`${p.done + 1}/${p.total} ${p.term}`),
  });
  console.log(JSON.stringify(scan, null, 2));
  if (scan.gaps.length === 0) process.exitCode = 1;
}
