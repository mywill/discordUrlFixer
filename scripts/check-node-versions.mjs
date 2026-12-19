import { appendFileSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export function resolveNodeVersion(dockerfile, packageJson) {
  const images = Array.from(
    dockerfile.matchAll(/^FROM\s+(node:[^\s]+)(?:\s+AS\s+\S+)?\s*$/gm),
    (match) => match[1],
  );

  if (images.length === 0) {
    throw new Error("No node images found in Dockerfile.");
  }

  const uniqueImages = new Set(images);
  if (uniqueImages.size !== 1) {
    throw new Error(`Docker stages must use the same Node image. Found: ${images.join(", ")}.`);
  }

  const image = images[0];
  const dockerMajor = image.match(/^node:(\d+)(?:\.|-|$)/)?.[1];
  if (!dockerMajor) {
    throw new Error(`Could not determine the Node major from Docker image "${image}".`);
  }

  const typesRange =
    packageJson.devDependencies?.["@types/node"] ?? packageJson.dependencies?.["@types/node"];
  if (!typesRange) {
    throw new Error("Could not find @types/node in package.json.");
  }

  const typesMajor = String(typesRange).match(/\d+/)?.[0];
  if (!typesMajor) {
    throw new Error(`Could not determine the Node major from @types/node range "${typesRange}".`);
  }

  if (dockerMajor !== typesMajor) {
    throw new Error(
      `Node major mismatch: Dockerfile uses ${dockerMajor}, but @types/node uses ${typesMajor} (${typesRange}).`,
    );
  }

  return { image, major: dockerMajor };
}

function main() {
  const dockerfile = readFileSync(new URL("../Dockerfile", import.meta.url), "utf8");
  const packageJson = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const { image, major } = resolveNodeVersion(dockerfile, packageJson);

  console.log(`Verified ${image} matches @types/node major ${major}.`);

  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `major=${major}\n`);
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main();
}
