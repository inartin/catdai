const { readFileSync } = require("node:fs");
const { dirname, join } = require("node:path");

module.exports = function loadRuntimeTheme() {
  const tokenFile = join(dirname(this.resourcePath), "light.json");
  this.addDependency(tokenFile);
  const { fixed } = JSON.parse(readFileSync(tokenFile, "utf8"));
  return Object.entries(fixed)
    .map(([name, tokens]) => `export const ${name} = ${JSON.stringify(tokens)};`)
    .join("\n");
};
