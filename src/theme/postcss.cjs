const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { themeUtilities } = require("./utility-colors.cjs");

const lightFile = join(__dirname, "light.json");
const darkFile = join(__dirname, "dark.json");

function selectValue(light, dark) {
  if (dark === undefined) return light;
  // Only the current scheme's variable is unset, so its fallback supplies the value.
  return `var(--appearance-light,${light}) var(--appearance-dark,${dark})`;
}

function addTokens(rule, tokens, prefix) {
  for (const [name, value] of Object.entries(tokens)) {
    rule.append({ prop: `${prefix}${name}`, value });
  }
}

function compileTheme(root, result, { AtRule, Rule }) {
  const marker = root.nodes.find((node) => node.type === "atrule" && node.name === "catdai-theme");
  if (!marker && !root.source.input.css.includes("var(--theme-")) return;

  for (const file of [lightFile, darkFile]) {
    result.messages.push({ type: "dependency", file, parent: result.opts.from });
  }
  const { tailwind, light: { component, ...light }, admin, fixed } = JSON.parse(readFileSync(lightFile, "utf8"));
  const dark = JSON.parse(readFileSync(darkFile, "utf8"));

  root.walkDecls((declaration) => {
    declaration.value = declaration.value.replace(/var\((--theme-[\w-]+)\)/g, (reference, name) => (
      component[name] === undefined ? reference : selectValue(component[name], dark.component[name])
    ));
  });
  if (!marker) return;

  if (marker.params === "admin") {
    const adminTheme = new Rule({ selector: ".admin-dark" });
    addTokens(adminTheme, admin, "--admin-");
    marker.replaceWith(adminTheme);
    return;
  }

  const baseTheme = new AtRule({ name: "theme", params: "default" });
  const legacyTheme = new AtRule({ name: "theme", params: "default inline reference" });
  const aliases = new AtRule({ name: "theme", params: "inline" });
  const themeLayer = new AtRule({ name: "layer", params: "theme" });
  const theme = new Rule({ selector: ":root, .admin-dark" });
  const fixedTheme = new Rule({ selector: ":root" });

  addTokens(baseTheme, tailwind.defaults, "--");
  addTokens(legacyTheme, tailwind.legacy, "--");
  addTokens(aliases, tailwind.aliases, "--");
  addTokens(fixedTheme, fixed.brand, "--brand-");
  for (const [group, tokens] of Object.entries(light)) {
    const prefix = group === "color" ? "--theme-" : `--theme-${group}-`;
    for (const [name, value] of Object.entries(tokens)) {
      theme.append({ prop: `${prefix}${name}`, value: selectValue(value, dark[group]?.[name]) });
    }
  }

  themeLayer.append(baseTheme);
  marker.replaceWith(themeLayer, legacyTheme, aliases, theme, fixedTheme);
  return dark.utilities;
}

module.exports = () => ({
  postcssPlugin: "catdai-theme",

  prepare(result) {
    let utilityPalette;
    return {
      Once(root, helpers) {
        utilityPalette = compileTheme(root, result, helpers);
      },

      OnceExit(root) {
        if (!utilityPalette) return;
        root.walkDecls("--theme-background", (declaration) => {
          themeUtilities(root, utilityPalette, declaration.parent, selectValue);
          return false;
        });
      },
    };
  },
});

module.exports.postcss = true;
