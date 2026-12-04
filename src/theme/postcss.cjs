const { readFileSync } = require("node:fs");
const { join } = require("node:path");

const tokenFile = join(__dirname, "light.json");

module.exports = () => ({
  postcssPlugin: "catdai-theme",

  Once(root, { AtRule, Rule, result }) {
    const marker = root.nodes.find((node) => node.type === "atrule" && node.name === "catdai-theme");
    if (!marker && !root.source.input.css.includes("var(--theme-")) return;

    result.messages.push({ type: "dependency", file: tokenFile, parent: result.opts.from });
    const { tailwind, light: { component, ...light }, admin, fixed } = JSON.parse(readFileSync(tokenFile, "utf8"));
    root.walkDecls((declaration) => {
      declaration.value = declaration.value.replace(/var\((--theme-[\w-]+)\)/g, (reference, name) => (
        component[name] ?? reference
      ));
    });
    if (!marker) return;

    if (marker.params === "admin") {
      const adminTheme = new Rule({ selector: ".admin-dark" });
      for (const [name, value] of Object.entries(admin)) {
        adminTheme.append({ prop: `--admin-${name}`, value });
      }
      marker.replaceWith(adminTheme);
      return;
    }

    const baseTheme = new AtRule({ name: "theme", params: "default" });
    const legacyTheme = new AtRule({ name: "theme", params: "default inline reference" });
    const aliases = new AtRule({ name: "theme", params: "inline" });
    const themeLayer = new AtRule({ name: "layer", params: "theme" });
    const lightTheme = new Rule({ selector: ':root, [data-theme="light"]' });
    const fixedTheme = new Rule({ selector: ":root" });

    for (const [name, value] of Object.entries(tailwind.defaults)) {
      baseTheme.append({ prop: `--${name}`, value });
    }
    for (const [name, value] of Object.entries(tailwind.legacy)) {
      legacyTheme.append({ prop: `--${name}`, value });
    }
    for (const [name, value] of Object.entries(tailwind.aliases)) {
      aliases.append({ prop: `--${name}`, value });
    }
    for (const [group, tokens] of Object.entries(light)) {
      for (const [name, value] of Object.entries(tokens)) {
        const prefix = group === "color" ? "theme" : `theme-${group}`;
        lightTheme.append({ prop: `--${prefix}-${name}`, value });
      }
    }
    for (const [name, value] of Object.entries(fixed.brand)) {
      fixedTheme.append({ prop: `--brand-${name}`, value });
    }

    themeLayer.append(baseTheme);
    marker.replaceWith(themeLayer, legacyTheme, aliases, lightTheme, fixedTheme);
  },
});

module.exports.postcss = true;
