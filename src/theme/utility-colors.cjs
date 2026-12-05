const colorReference = /var\(--color-([\w-]+)\)/g;
const primaryReference = /var\(--theme-primary(-hover)?\)/g;
const gradientStop = /^--tw-gradient-(?:from|via|to)$/;

function colorRole(property) {
  if (property === "background-color" || gradientStop.test(property)) return "surface";
  if (["color", "fill", "stroke", "text-decoration-color", "caret-color"].includes(property)) return "text";
  if (/^(?:border(?:-[\w-]+)?-color|outline-color|--tw-ring(?:-offset)?-color)$/.test(property)) return "border";
  return null;
}

function themeUtilities(root, palette, theme, selectValue) {
  const utilities = root.nodes.find((node) => node.type === "atrule" && node.name === "layer" && node.params === "utilities");
  const used = new Set();

  // The same Tailwind shade may be a card fill, text or a border. Theme each
  // role independently so white labels and deep, intentional accent fills keep their contrast.
  utilities?.walkDecls((declaration) => {
    const role = colorRole(declaration.prop);
    if (!role) return;

    const opacity = declaration.value.match(/\s([\d.]+)%\s*,\s*(?:transparent|#0000)\)/);
    const translucent = opacity && Number(opacity[1]) <= 25;
    declaration.value = declaration.value.replace(colorReference, (original, shade) => {
      const dark = palette[role][shade];
      if (!dark || (role === "surface" && shade === "white" && translucent)) return original;

      const variable = `--theme-${role === "text" ? "ink" : role}-${shade}`;
      if (!used.has(variable)) {
        used.add(variable);
        theme.append({ prop: variable, value: selectValue(original, dark) });
      }
      return `var(${variable})`;
    });
    if (declaration.prop === "background-color" && !translucent) {
      declaration.value = declaration.value.replace(primaryReference, (_, hover = "") => `var(--theme-primary-action${hover})`);
    }
  });
}

module.exports = { themeUtilities };
