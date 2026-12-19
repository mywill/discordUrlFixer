import { describe, expect, it } from "vitest";
import { resolveNodeVersion } from "../../scripts/check-node-versions.mjs";

const matchingDockerfile = `FROM node:26.15.0-alpine3.24 AS build
RUN pnpm build
FROM node:26.15.0-alpine3.24
CMD ["node", "dist/index.js"]
`;

const matchingPackageJson = {
  devDependencies: {
    "@types/node": "^26.6.12",
  },
};

describe("resolveNodeVersion", () => {
  it("returns the shared Node major when Docker and @types/node match", () => {
    expect(resolveNodeVersion(matchingDockerfile, matchingPackageJson)).toEqual({
      image: "node:26.15.0-alpine3.24",
      major: "26",
    });
  });

  it("rejects different Node images in Docker stages", () => {
    const dockerfile = matchingDockerfile.replace(
      "FROM node:26.15.0-alpine3.24\nCMD",
      "FROM node:26.14.0-alpine3.24\nCMD",
    );

    expect(() => resolveNodeVersion(dockerfile, matchingPackageJson)).toThrow(
      "Docker stages must use the same Node image",
    );
  });

  it("rejects a mismatch between Docker and @types/node majors", () => {
    const packageJson = {
      devDependencies: {
        "@types/node": "^24.12.0",
      },
    };

    expect(() => resolveNodeVersion(matchingDockerfile, packageJson)).toThrow(
      "Node major mismatch: Dockerfile uses 26, but @types/node uses 24",
    );
  });
});
